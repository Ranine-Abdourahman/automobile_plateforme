import { recordAudit } from "@/core/audit/audit-log";
import { getDb } from "@/core/db/client";
import { readConstraintViolation } from "@/core/db/constraint-violation";
import { type DbTransaction, withTransaction } from "@/core/db/transaction";
import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from "@/core/errors/app-error";
import { enqueueEvent } from "@/core/events/outbox";
import { isOrderReference } from "@/core/references/order-number";
import type { OrderStatus, Prisma } from "@/generated/prisma/client";
import { findPublicVehicle } from "@/modules/catalog";
import { assertCustomer, assertVerifiedCustomer, isQuoteExpired, quoteTotals } from "@/modules/customers";
import { type Principal, assertAdministrator, assertCan } from "@/modules/identity";
import { ORDER_EVENTS } from "./events";
import { nextOrderNumber } from "./order-numbers";
import { lockWaitingOrder } from "./payments";
import { requireOrderHoldHours } from "./sales-settings";

/**
 * Orders (lot 14, decision BD-05 of 2 December 2026).
 *
 * - Accepting a sent quote version creates the order, "awaiting payment",
 *   and holds the vehicle for the configured time (72 hours), without a
 *   deposit. Accepting is not a payment (lot 15).
 * - Everything is checked again in the transaction (COM-09): the version is
 *   still valid, every fee is known, the seller is active, the listing is
 *   public and the vehicle available. The order freezes the vehicle, the
 *   seller, the customer, the price, the currency, the fees and the terms
 *   (COM-02): a later change of the catalogue or of a profile does not reach it.
 * - At most one live sale per unit is guaranteed by the database (partial
 *   unique indexes and the attribution trigger of lot 03), not by a button.
 * - When the hold ends with no payment declared, the order is cancelled and
 *   the vehicle released; an order with a payment in progress is never
 *   released by the task (COM-06). A payment that arrives after the
 *   cancellation is handled apart (refund, lot 19), never by a second sale.
 */

const HOUR = 3_600_000;
const UNIT_TAKEN_RULES = new Set([
  "orders_active_vehicle_key",
  "reservations_active_vehicle_key",
  "reservations_vehicle_not_ordered",
  "orders_vehicle_not_reserved_by_other",
]);
const UNAVAILABLE = "Ce véhicule n’est plus disponible : il vient d’être réservé ou retiré du catalogue. Notre équipe peut vous proposer une autre offre.";
/** Payments that keep an order: one declared and waiting for its check, or one confirmed. */
const PAYMENT_IN_PROGRESS = ["PENDING", "CONFIRMED"] as const;

function validReference(reference: string): void {
  if (!isOrderReference(reference)) throw new NotFoundError();
}

/** The live order of a quote version, if it was already accepted (a double click, a repeated request). */
async function orderOfVersion(versionId: string): Promise<string | null> {
  const order = await getDb().order.findUnique({ where: { quoteVersionId: versionId }, select: { reference: true } });
  return order?.reference ?? null;
}

/**
 * The customer accepts a sent version of the quote of one of their requests.
 * Answers with the reference of the order. Accepting the same version again
 * answers with the same order: nothing is created twice.
 */
export async function acceptQuote(
  principal: Principal,
  input: { requestReference: string; versionId: string },
  now: Date = new Date(),
): Promise<{ orderReference: string }> {
  const customer = await assertVerifiedCustomer(principal);
  validReference(input.requestReference);
  if (!/^[0-9a-f-]{36}$/i.test(input.versionId)) throw new NotFoundError();
  const holdHours = await requireOrderHoldHours();

  const version = await getDb().quoteVersion.findFirst({
    where: { id: input.versionId, quote: { request: { reference: input.requestReference, customerId: customer.userId } } },
    select: { id: true, status: true, validUntil: true },
  });
  if (!version) throw new NotFoundError();
  if (version.status === "ACCEPTED") {
    const existing = await orderOfVersion(version.id);
    if (existing) return { orderReference: existing };
  }
  if (version.status === "SENT" && isQuoteExpired(version, now)) {
    // Recorded once; the customer then sees the version as expired.
    await withTransaction(async (tx) => {
      const expired = await tx.quoteVersion.updateMany({ where: { id: version.id, status: "SENT" }, data: { status: "EXPIRED" } });
      if (expired.count === 1) await tx.statusTransition.create({ data: { entityType: "QUOTE_VERSION", entityId: version.id, fromStatus: "SENT", toStatus: "EXPIRED" } });
    });
    throw new BusinessRuleError("Ce devis a expiré. Demandez une nouvelle proposition à notre équipe.", "QUOTE_EXPIRED");
  }
  if (version.status !== "SENT") throw new ConflictError("Cette version du devis n’attend plus de réponse. Rechargez la page.");

  try {
    return await withTransaction(async (tx) => placeOrder(tx, customer.userId, version.id, holdHours, now));
  } catch (error) {
    const rule = readConstraintViolation(error)?.constraint;
    if (rule && UNIT_TAKEN_RULES.has(rule)) throw new BusinessRuleError(UNAVAILABLE, "VEHICLE_UNAVAILABLE");
    if (rule === "quote_versions_accepted_quote_key" || rule === "orders_quote_version_id_key") {
      const existing = await orderOfVersion(version.id);
      if (existing) return { orderReference: existing };
    }
    throw error;
  }
}

async function placeOrder(tx: DbTransaction, customerId: string, versionId: string, holdHours: number, now: Date): Promise<{ orderReference: string }> {
  const version = await tx.quoteVersion.findUniqueOrThrow({
    where: { id: versionId },
    select: {
      id: true,
      status: true,
      validUntil: true,
      currencyCode: true,
      vehiclePriceAmountMinor: true,
      discountAmountMinor: true,
      paymentTerms: true,
      deliveryTerms: true,
      versionNumber: true,
      fees: { orderBy: { position: "asc" }, select: { label: true, amountMinor: true, position: true } },
      quote: { select: { id: true, reference: true, requestId: true, vehicle: { select: { reference: true } } } },
    },
  });
  if (version.status !== "SENT" || isQuoteExpired(version, now)) throw new ConflictError("Cette version du devis n’attend plus de réponse. Rechargez la page.");
  const totals = quoteTotals(version);
  if (totals.totalMinor === null) {
    throw new BusinessRuleError(
      "Ce devis comporte des frais encore à confirmer : il ne peut pas être accepté tant que notre équipe ne les a pas fixés.",
      "QUOTE_INCOMPLETE",
    );
  }

  // COM-09, read in this transaction: active seller, public listing, available unit.
  const vehicle = await findPublicVehicle(version.quote.vehicle.reference, tx);
  if (!vehicle || vehicle.commercialStatus !== "AVAILABLE") throw new BusinessRuleError(UNAVAILABLE, "VEHICLE_UNAVAILABLE");

  const accepted = await tx.quoteVersion.updateMany({ where: { id: version.id, status: "SENT" }, data: { status: "ACCEPTED", acceptedAt: now } });
  if (accepted.count !== 1) throw new ConflictError("Cette version du devis n’attend plus de réponse. Rechargez la page.");

  const [revision, seller, person] = await Promise.all([
    tx.listingRevision.findUniqueOrThrow({
      where: { id: vehicle.currentRevisionId },
      select: {
        id: true,
        brand: true,
        modelName: true,
        modelYear: true,
        condition: true,
        locationCity: true,
        locationCountryCode: true,
        priceAmountMinor: true,
        currencyCode: true,
        vehicle: { select: { reference: true, identifier: true, identifierType: true, category: { select: { code: true, labels: true } } } },
        attributeValues: {
          select: { valueText: true, valueInteger: true, valueDecimal: true, valueBoolean: true, option: { select: { code: true, labels: true } }, definition: { select: { code: true, labels: true, unit: true } } },
        },
      },
    }),
    tx.sellerCompany.findUniqueOrThrow({
      where: { id: vehicle.sellerCompanyId },
      select: { id: true, legalName: true, tradeName: true, countryCode: true, city: true, address: true, contactEmail: true, phone: true },
    }),
    tx.user.findUniqueOrThrow({
      where: { id: customerId },
      select: {
        fullName: true,
        email: true,
        phone: true,
        customerProfile: {
          select: { billingName: true, billingAddress: true, billingCity: true, billingCountryCode: true, deliveryAddress: true, deliveryCity: true, deliveryCountryCode: true },
        },
      },
    }),
  ]);

  const expiresAt = new Date(now.getTime() + holdHours * HOUR);
  const reservation = await tx.reservation.create({ data: { vehicleId: vehicle.id, customerId, expiresAt, createdAt: now }, select: { id: true } });
  const order = await tx.order.create({
    data: {
      reference: await nextOrderNumber(tx, { countryCode: revision.locationCountryCode, brand: revision.brand }),
      customerId,
      vehicleId: vehicle.id,
      sellerCompanyId: vehicle.sellerCompanyId,
      listingRevisionId: revision.id,
      reservationId: reservation.id,
      quoteId: version.quote.id,
      quoteVersionId: version.id,
      status: "AWAITING_PAYMENT",
      currencyCode: version.currencyCode,
      vehiclePriceAmountMinor: version.vehiclePriceAmountMinor,
      discountAmountMinor: version.discountAmountMinor,
      vehicleSnapshot: {
        reference: revision.vehicle.reference,
        identifierType: revision.vehicle.identifierType,
        identifier: revision.vehicle.identifier,
        category: revision.vehicle.category,
        brand: revision.brand,
        modelName: revision.modelName,
        modelYear: revision.modelYear,
        condition: revision.condition,
        locationCity: revision.locationCity,
        locationCountryCode: revision.locationCountryCode,
        listedPrice: revision.priceAmountMinor === null ? null : { amountMinor: revision.priceAmountMinor.toString(), currencyCode: revision.currencyCode },
        attributes: revision.attributeValues.map((value) => ({
          code: value.definition.code,
          labels: value.definition.labels,
          unit: value.definition.unit,
          text: value.valueText,
          integer: value.valueInteger?.toString() ?? null,
          decimal: value.valueDecimal?.toString() ?? null,
          boolean: value.valueBoolean,
          option: value.option,
        })),
      } as Prisma.InputJsonObject,
      sellerSnapshot: { ...seller },
      customerSnapshot: { fullName: person.fullName, email: person.email, phone: person.phone, ...(person.customerProfile ?? {}) },
      termsSnapshot: {
        quoteReference: version.quote.reference,
        versionNumber: version.versionNumber,
        validUntil: version.validUntil?.toISOString() ?? null,
        paymentTerms: version.paymentTerms,
        deliveryTerms: version.deliveryTerms,
        holdHours,
        holdUntil: expiresAt.toISOString(),
        totalMinor: totals.totalMinor.toString(),
      },
      termsAcceptedAt: now,
      idempotencyKey: `quote-version:${version.id}`,
      createdAt: now,
      fees: { create: version.fees.map((fee) => ({ label: fee.label, amountMinor: fee.amountMinor!, position: fee.position })) },
    },
    select: { id: true, reference: true },
  });

  const held = await tx.vehicle.updateMany({ where: { id: vehicle.id, commercialStatus: "AVAILABLE" }, data: { commercialStatus: "RESERVED" } });
  if (held.count !== 1) throw new BusinessRuleError(UNAVAILABLE, "VEHICLE_UNAVAILABLE");

  await tx.statusTransition.createMany({
    data: [
      { entityType: "QUOTE_VERSION", entityId: version.id, fromStatus: "SENT", toStatus: "ACCEPTED", actorId: customerId },
      { entityType: "RESERVATION", entityId: reservation.id, toStatus: "ACTIVE", actorId: customerId },
      { entityType: "ORDER", entityId: order.id, toStatus: "AWAITING_PAYMENT", actorId: customerId },
      { entityType: "VEHICLE_COMMERCIAL", entityId: vehicle.id, fromStatus: "AVAILABLE", toStatus: "RESERVED", actorId: customerId },
    ],
  });
  await recordAudit(tx, {
    actorId: customerId,
    action: "sales.order.created",
    entityType: "order",
    entityId: order.id,
    metadata: { quoteVersionId: version.id, vehicleId: vehicle.id, holdUntil: expiresAt.toISOString() },
  });
  await enqueueEvent(tx, {
    type: ORDER_EVENTS.created,
    aggregateType: "order",
    aggregateId: order.id,
    payload: { orderId: order.id },
    dedupeKey: `${ORDER_EVENTS.created}:${order.id}`,
  });
  return { orderReference: order.reference };
}

/** Ends an order that holds its unit and gives the unit back, inside the caller's transaction. */
async function releaseOrder(
  tx: DbTransaction,
  order: { id: string; vehicleId: string; reservationId: string | null; status: OrderStatus },
  ending: { reservationStatus: "EXPIRED" | "CANCELLED"; actorId: string | null; reason: string | null },
): Promise<string> {
  const transition = await tx.statusTransition.create({
    data: { entityType: "ORDER", entityId: order.id, fromStatus: order.status, toStatus: "CANCELLED", actorId: ending.actorId, reason: ending.reason },
    select: { id: true },
  });
  if (order.reservationId) {
    const ended = await tx.reservation.updateMany({ where: { id: order.reservationId, status: "ACTIVE" }, data: { status: ending.reservationStatus } });
    if (ended.count === 1) {
      await tx.statusTransition.create({
        data: { entityType: "RESERVATION", entityId: order.reservationId, fromStatus: "ACTIVE", toStatus: ending.reservationStatus, actorId: ending.actorId },
      });
    }
  }
  const released = await tx.vehicle.updateMany({ where: { id: order.vehicleId, commercialStatus: "RESERVED" }, data: { commercialStatus: "AVAILABLE" } });
  if (released.count === 1) {
    await tx.statusTransition.create({
      data: { entityType: "VEHICLE_COMMERCIAL", entityId: order.vehicleId, fromStatus: "RESERVED", toStatus: "AVAILABLE", actorId: ending.actorId },
    });
  }
  return transition.id;
}

/**
 * The task of the end of holds (COM-06). Idempotent: a second run finds
 * nothing to do. An order with a payment in progress is left to the team,
 * however late; it is reported so that someone looks at it.
 */
export async function expireOrderHolds(now: Date = new Date()): Promise<{ expired: number; keptForPayment: number }> {
  const due = await getDb().reservation.findMany({
    where: { status: "ACTIVE", expiresAt: { lte: now } },
    select: { id: true },
    take: 500,
  });
  let expired = 0;
  let keptForPayment = 0;
  for (const { id } of due) {
    const outcome = await withTransaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: { reservationId: id, status: { not: "CANCELLED" } },
        select: { id: true, vehicleId: true, reservationId: true, status: true },
      });
      if (!order) {
        // A hold without an order: it simply ends.
        const ended = await tx.reservation.updateMany({ where: { id, status: "ACTIVE", expiresAt: { lte: now } }, data: { status: "EXPIRED" } });
        if (ended.count === 1) await tx.statusTransition.create({ data: { entityType: "RESERVATION", entityId: id, fromStatus: "ACTIVE", toStatus: "EXPIRED" } });
        return ended.count === 1 ? ("expired" as const) : ("none" as const);
      }
      // The lock of the order first, as a declaration of payment takes it: the
      // payments read after it are all those committed before (lot 15).
      if (!(await lockWaitingOrder(tx, order.id, now))) return "kept" as const;
      const inProgress = await tx.payment.count({ where: { orderId: order.id, status: { in: [...PAYMENT_IN_PROGRESS] } } });
      if (inProgress > 0) return "kept" as const;
      await tx.order.update({ where: { id: order.id }, data: { status: "CANCELLED" } });
      const transitionId = await releaseOrder(tx, order, { reservationStatus: "EXPIRED", actorId: null, reason: "Fin du blocage sans paiement déclaré." });
      await recordAudit(tx, { actorId: null, action: "sales.order.expired", entityType: "order", entityId: order.id });
      await enqueueEvent(tx, {
        type: ORDER_EVENTS.expired,
        aggregateType: "order",
        aggregateId: order.id,
        payload: { orderId: order.id, transitionId },
        dedupeKey: `${ORDER_EVENTS.expired}:${order.id}`,
      });
      return "expired" as const;
    });
    if (outcome === "expired") expired += 1;
    if (outcome === "kept") keptForPayment += 1;
  }
  return { expired, keptForPayment };
}

/** A paid order the team may still cancel: the unit is not handed over yet (BD-06). */
const PAID_CANCELLABLE: OrderStatus[] = ["CONFIRMED", "PREPARING", "IN_DELIVERY"];

/**
 * The team cancels an order, with a reason told to the customer.
 *
 * Before its payment, the unit is released at once (lot 14). After it, and
 * until the hand-over (decision BD-06 of 6 December 2026), the order ends but
 * nothing else moves: the money is returned by a refund, a separate operation
 * (lot 19), and the unit stays sold until the team has checked it and puts it
 * back on sale (`releaseVehicleAfterCheck`). A delivered order is not
 * cancelled: a problem after the hand-over is a claim.
 */
export async function cancelOrder(principal: Principal, reference: string, input: { reason: string }, now: Date = new Date()): Promise<void> {
  assertAdministrator(principal);
  validReference(reference);
  const reason = input.reason.trim();
  if (!reason) throw new ValidationError(undefined, { reason: ["Indiquez le motif de l’annulation."] });
  if (reason.length > 2000) throw new ValidationError(undefined, { reason: ["Le texte ne peut pas dépasser 2000 caractères."] });

  await withTransaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { reference }, select: { id: true, vehicleId: true, reservationId: true, status: true } });
    if (!order) throw new NotFoundError();
    const waiting = order.status === "AWAITING_CONFIRMATION" || order.status === "AWAITING_PAYMENT";
    if (!waiting && !PAID_CANCELLABLE.includes(order.status)) {
      throw new BusinessRuleError(
        order.status === "DELIVERED"
          ? "Une commande livrée ne s’annule plus : un problème après la remise se traite par une réclamation."
          : "Cette commande est déjà annulée.",
        "ORDER_NOT_CANCELLABLE",
      );
    }
    // The lock of the order first, as a declaration of payment takes it (lot 15).
    const locked = await tx.order.updateMany({ where: { id: order.id, status: order.status }, data: { updatedAt: now } });
    if (locked.count !== 1) throw new ConflictError("Cette commande vient de changer. Rechargez la page.");
    let transitionId: string;
    if (waiting) {
      if (await tx.payment.count({ where: { orderId: order.id, status: { in: [...PAYMENT_IN_PROGRESS] } } })) {
        throw new BusinessRuleError("Un paiement est en cours sur cette commande : traitez-le avant de l’annuler.", "PAYMENT_IN_PROGRESS");
      }
      await tx.order.update({ where: { id: order.id }, data: { status: "CANCELLED" } });
      transitionId = await releaseOrder(tx, order, { reservationStatus: "CANCELLED", actorId: principal.userId, reason });
    } else {
      // Paid: the unit stays sold until it is checked (SAV-10); the money goes back by a refund.
      await tx.order.update({ where: { id: order.id }, data: { status: "CANCELLED" } });
      const transition = await tx.statusTransition.create({
        data: { entityType: "ORDER", entityId: order.id, fromStatus: order.status, toStatus: "CANCELLED", actorId: principal.userId, reason },
        select: { id: true },
      });
      transitionId = transition.id;
    }
    await recordAudit(tx, { actorId: principal.userId, action: "sales.order.cancelled", entityType: "order", entityId: order.id, reason, metadata: { paid: !waiting } });
    await enqueueEvent(tx, {
      type: ORDER_EVENTS.cancelled,
      aggregateType: "order",
      aggregateId: order.id,
      payload: { orderId: order.id, transitionId },
      dedupeKey: `${ORDER_EVENTS.cancelled}:${order.id}`,
    });
  });
}

/**
 * The team puts back on sale the unit of a cancelled paid order, once it has
 * checked it (SAV-10): its state, its papers, its return to the seller. The
 * cancellation never does it by itself. The check is written as the reason.
 */
export async function releaseVehicleAfterCheck(principal: Principal, orderReference: string, input: { note: string }): Promise<void> {
  assertAdministrator(principal);
  validReference(orderReference);
  const note = input.note.trim();
  if (!note) throw new ValidationError(undefined, { note: ["Indiquez ce qui a été contrôlé."] });
  if (note.length > 2000) throw new ValidationError(undefined, { note: ["Le texte ne peut pas dépasser 2000 caractères."] });

  await withTransaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { reference: orderReference }, select: { id: true, status: true, vehicleId: true } });
    if (!order) throw new NotFoundError();
    if (order.status !== "CANCELLED") throw new BusinessRuleError("Seul le véhicule d’une commande annulée se remet en vente ici.", "ORDER_NOT_CANCELLED");
    if (await tx.order.count({ where: { vehicleId: order.vehicleId, status: { not: "CANCELLED" } } })) {
      throw new BusinessRuleError("Ce véhicule fait l’objet d’une autre commande.", "VEHICLE_IN_ORDER");
    }
    const released = await tx.vehicle.updateMany({ where: { id: order.vehicleId, commercialStatus: "SOLD" }, data: { commercialStatus: "AVAILABLE" } });
    if (released.count !== 1) throw new ConflictError("Ce véhicule n’est plus marqué vendu. Rechargez la page.");
    await tx.statusTransition.create({
      data: { entityType: "VEHICLE_COMMERCIAL", entityId: order.vehicleId, fromStatus: "SOLD", toStatus: "AVAILABLE", actorId: principal.userId, reason: note },
    });
    await recordAudit(tx, { actorId: principal.userId, action: "sales.vehicle.released_after_check", entityType: "vehicle", entityId: order.vehicleId, reason: note, metadata: { orderId: order.id } });
  });
}

// ───────────────────────────── Reading

const orderSelect = {
  id: true,
  reference: true,
  sellerCompanyId: true,
  status: true,
  currencyCode: true,
  vehiclePriceAmountMinor: true,
  discountAmountMinor: true,
  vehicleSnapshot: true,
  sellerSnapshot: true,
  customerSnapshot: true,
  termsSnapshot: true,
  termsAcceptedAt: true,
  createdAt: true,
  currency: { select: { minorUnitDigits: true } },
  fees: { orderBy: { position: "asc" }, select: { label: true, amountMinor: true } },
  reservation: { select: { status: true, expiresAt: true } },
  quote: { select: { reference: true, request: { select: { reference: true } } } },
  delivery: { select: { status: true, estimatedDeliveryAt: true, scheduledDeliveryAt: true, deliveredAt: true } },
  vehicle: { select: { commercialStatus: true } },
  payments: {
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      reference: true,
      status: true,
      amountMinor: true,
      externalReference: true,
      proofFileId: true,
      createdAt: true,
      confirmedAt: true,
      paymentMethod: { select: { labels: true } },
      refunds: { orderBy: { createdAt: "asc" }, select: { reference: true, amountMinor: true, status: true, createdAt: true, executedAt: true, proofFileId: true } },
    },
  },
} satisfies Prisma.OrderSelect;

type OrderRow = Prisma.OrderGetPayload<{ select: typeof orderSelect }>;

/**
 * An order as its pages read it, with its money kept apart (lot 15): what was
 * ordered, what was received (confirmed payments only, never a declaration),
 * what was refunded (executed refunds) and what is still to pay.
 */
function presentOrder(order: OrderRow) {
  const totals = quoteTotals({ vehiclePriceAmountMinor: order.vehiclePriceAmountMinor, discountAmountMinor: order.discountAmountMinor, fees: order.fees });
  const totalMinor = totals.totalMinor ?? 0n;
  const receivedMinor = order.payments.filter((payment) => payment.status === "CONFIRMED").reduce((sum, payment) => sum + payment.amountMinor, 0n);
  const refundedMinor = order.payments
    .flatMap((payment) => payment.refunds)
    .filter((refund) => refund.status === "EXECUTED").reduce((sum, refund) => sum + refund.amountMinor, 0n);
  const dueMinor = order.status === "CANCELLED" || receivedMinor >= totalMinor ? 0n : totalMinor - receivedMinor;
  return {
    ...order,
    totalMinor,
    receivedMinor,
    refundedMinor,
    dueMinor,
    /** The payment being checked or confirmed, if any: one per order (BD-03). */
    livePayment: order.payments.find((payment) => payment.status === "PENDING" || payment.status === "CONFIRMED") ?? null,
    holdUntil: order.reservation?.status === "ACTIVE" ? order.reservation.expiresAt : null,
  };
}

export type OrderDetail = ReturnType<typeof presentOrder>;

export async function listOwnOrders(principal: Principal): Promise<OrderDetail[]> {
  assertCustomer(principal);
  const rows = await getDb().order.findMany({ where: { customerId: principal.userId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 200, select: orderSelect });
  return rows.map(presentOrder);
}

/** Why each rejected payment of an order was rejected, and when, from the history. */
async function rejectionsOf(order: OrderRow): Promise<Record<string, { reason: string | null; createdAt: Date }>> {
  const ids = order.payments.filter((payment) => payment.status === "REJECTED").map((payment) => payment.id);
  if (ids.length === 0) return {};
  const rows = await getDb().statusTransition.findMany({
    where: { entityType: "PAYMENT", entityId: { in: ids }, toStatus: "REJECTED" },
    select: { entityId: true, reason: true, createdAt: true },
  });
  return Object.fromEntries(rows.map((row) => [row.entityId, { reason: row.reason, createdAt: row.createdAt }]));
}

export async function getOwnOrder(principal: Principal, reference: string) {
  assertCustomer(principal);
  validReference(reference);
  const order = await getDb().order.findFirst({ where: { reference, customerId: principal.userId }, select: orderSelect });
  if (!order) throw new NotFoundError();
  return { ...presentOrder(order), rejections: await rejectionsOf(order) };
}

export async function listOrders(principal: Principal, filters: { status?: OrderStatus } = {}): Promise<OrderDetail[]> {
  assertAdministrator(principal);
  const rows = await getDb().order.findMany({ where: { status: filters.status }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 200, select: orderSelect });
  return rows.map(presentOrder);
}

export async function getOrderForAdmin(principal: Principal, reference: string) {
  assertAdministrator(principal);
  validReference(reference);
  const order = await getDb().order.findUnique({ where: { reference }, select: orderSelect });
  if (!order) throw new NotFoundError();
  const history = await getDb().statusTransition.findMany({
    where: { entityType: "ORDER", entityId: order.id },
    orderBy: { createdAt: "asc" },
    select: { fromStatus: true, toStatus: true, reason: true, createdAt: true, actor: { select: { fullName: true } } },
  });
  return { ...presentOrder(order), history, rejections: await rejectionsOf(order) };
}

/** What waits for the customer, for the dashboard (CLI-12): quotes to answer, orders to pay, requests in progress. */
export async function getCustomerDashboard(principal: Principal, now: Date = new Date()) {
  assertCustomer(principal);
  const db = getDb();
  const [quotes, orders, openRequests, openClaims, unpaid] = await Promise.all([
    db.quoteVersion.findMany({
      where: { status: "SENT", quote: { customerId: principal.userId }, OR: [{ validUntil: null }, { validUntil: { gt: now } }] },
      orderBy: { validUntil: "asc" },
      select: { versionNumber: true, validUntil: true, quote: { select: { request: { select: { reference: true } }, vehicle: { select: { currentRevision: { select: { brand: true, modelName: true } } } } } } },
    }),
    db.order.findMany({
      where: { customerId: principal.userId, status: { not: "CANCELLED" } },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: orderSelect,
    }),
    db.customerRequest.count({ where: { customerId: principal.userId, status: { in: ["OPEN", "ANSWERED"] } } }),
    db.claim.count({ where: { customerId: principal.userId, status: { in: ["OPEN", "IN_REVIEW", "AWAITING_REPLY"] } } }),
    // Every order still to pay, not only the latest ones listed.
    db.order.findMany({ where: { customerId: principal.userId, status: { not: "CANCELLED" }, payments: { none: { status: "CONFIRMED" } } }, select: orderSelect }),
  ]);
  // What remains to pay, by currency (RAP-03): amounts in two currencies are never added.
  const due = new Map<string, { currencyCode: string; minorUnitDigits: number; amountMinor: bigint; orders: number }>();
  for (const order of unpaid.map(presentOrder)) {
    if (order.dueMinor <= 0n) continue;
    const entry = due.get(order.currencyCode) ?? { currencyCode: order.currencyCode, minorUnitDigits: order.currency.minorUnitDigits, amountMinor: 0n, orders: 0 };
    entry.amountMinor += order.dueMinor;
    entry.orders += 1;
    due.set(order.currencyCode, entry);
  }
  return {
    quotesToAnswer: quotes,
    activeOrders: orders.map(presentOrder),
    openRequests,
    openClaims,
    amountDue: [...due.values()].sort((left, right) => left.currencyCode.localeCompare(right.currencyCode)),
  };
}

/**
 * The sales of a seller (lot 15: "only the state the seller needs"): the
 * vehicle, the agreed vehicle price, the state of the order and whether its
 * payment was received. Nothing about the customer, the fees or the proofs;
 * the seller confirms nothing.
 */
export async function listSellerSales(principal: Principal) {
  if (principal.kind !== "seller") throw new NotFoundError();
  assertCan("viewSellerResource", principal, principal.sellerCompanyId);
  const rows = await getDb().order.findMany({
    where: { sellerCompanyId: principal.sellerCompanyId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 200,
    select: {
      id: true,
      reference: true,
      status: true,
      createdAt: true,
      currencyCode: true,
      vehiclePriceAmountMinor: true,
      discountAmountMinor: true,
      currency: { select: { minorUnitDigits: true } },
      vehicle: { select: { reference: true } },
      vehicleSnapshot: true,
      payments: { where: { status: "CONFIRMED" }, select: { confirmedAt: true } },
      delivery: { select: { status: true, sellerReadyAt: true } },
    },
  });
  return rows.map(({ payments, ...row }) => ({ ...row, paidAt: payments[0]?.confirmedAt ?? null }));
}
