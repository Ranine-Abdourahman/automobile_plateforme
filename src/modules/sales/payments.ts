import { randomUUID } from "node:crypto";
import { recordAudit } from "@/core/audit/audit-log";
import { getEnv } from "@/core/config/env";
import { getDb } from "@/core/db/client";
import { readConstraintViolation } from "@/core/db/constraint-violation";
import { type DbTransaction, withTransaction } from "@/core/db/transaction";
import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from "@/core/errors/app-error";
import { enqueueEvent } from "@/core/events/outbox";
import { PUBLIC_REFERENCE_PATTERN, generatePublicReference } from "@/core/references/public-reference";
import { type RateLimitRule, takeAttempt } from "@/core/security/rate-limit";
import { createObjectStorage } from "@/core/storage";
import type { PaymentStatus } from "@/generated/prisma/client";
import { assertVerifiedCustomer, quoteTotals } from "@/modules/customers";
import { freezeSaleCommission } from "@/modules/finance";
import { type Principal, assertAdministrator } from "@/modules/identity";
import { PAYMENT_EVENTS } from "./payment-events";

/**
 * Payments received by the platform (lot 15, decision BD-03 of 3 December
 * 2026): the manual way. The customer pays outside the site with the mobile
 * money method, then declares the payment with the operator's transaction
 * reference and, if they wish, a proof. A declaration is NOT a receipt of
 * funds (FIN-02): only an administrator confirms it, after checking the
 * operator's statement (PR-05). A confirmed payment never changes; an error
 * is corrected by a refund (PR-13).
 *
 * One payment per order, equal to its total (same decision). Declarations of
 * one order are serialised by a lock on the order row, so that a double click,
 * a replayed request or the end-of-hold task cannot overlap: there is at most
 * one live payment per order. The seller never confirms anything.
 */

const MAX_PROOF_BYTES = 10 * 1024 * 1024;
const REFERENCE_TEXT = /^[A-Za-z0-9][A-Za-z0-9._/-]{2,79}$/;
const LIVE: PaymentStatus[] = ["PENDING", "CONFIRMED"];
const DUPLICATE_REFERENCE_RULE = "payments_method_external_reference_key";
const PROOF_SIGNATURES = [
  { contentType: "image/jpeg", extension: "jpg", matches: (d: Buffer) => d[0] === 0xff && d[1] === 0xd8 && d[2] === 0xff },
  { contentType: "image/png", extension: "png", matches: (d: Buffer) => d.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { contentType: "application/pdf", extension: "pdf", matches: (d: Buffer) => d.subarray(0, 5).toString("latin1") === "%PDF-" },
];

/** Technical limit against flooding; not a business rule. */
const DECLARATIONS_PER_CUSTOMER: RateLimitRule = { limit: 20, windowSeconds: 60 * 60 };

function validReference(reference: string): void {
  if (!PUBLIC_REFERENCE_PATTERN.test(reference)) throw new NotFoundError();
}

/** What an order costs, from what it froze: vehicle price, minus the discount, plus the fees. */
export function orderTotalMinor(order: { vehiclePriceAmountMinor: bigint; discountAmountMinor: bigint; fees: { amountMinor: bigint }[] }): bigint {
  return quoteTotals({ vehiclePriceAmountMinor: order.vehiclePriceAmountMinor, discountAmountMinor: order.discountAmountMinor, fees: order.fees.map((fee) => ({ label: "", amountMinor: fee.amountMinor })) }).totalMinor ?? 0n;
}

/**
 * Takes the lock of an order in the caller's transaction, and answers whether
 * it is still waiting for its payment. Everything that may add a payment to an
 * order or end it goes through this lock first.
 */
export async function lockWaitingOrder(tx: DbTransaction, orderId: string, now: Date): Promise<boolean> {
  const locked = await tx.order.updateMany({ where: { id: orderId, status: "AWAITING_PAYMENT" }, data: { updatedAt: now } });
  return locked.count === 1;
}

/** The active payment methods, with what the customer must do for each. */
export async function listActivePaymentMethods() {
  return getDb().paymentMethod.findMany({ where: { isActive: true }, orderBy: { code: "asc" }, select: { code: true, labels: true, instructions: true } });
}

/**
 * Records a payment method from the server (`pnpm payments:method`). The
 * method and its instructions are data the operator gives: none is written in
 * the code.
 */
export async function setPaymentMethod(input: { code: string; labels: Record<string, string>; instructions: Record<string, string> | null; isActive: boolean }): Promise<void> {
  if (!/^[a-z][a-z0-9_]*$/.test(input.code)) throw new ValidationError(undefined, { code: ["Code en minuscules, chiffres et _ attendu."] });
  await withTransaction(async (tx) => {
    await tx.paymentMethod.upsert({
      where: { code: input.code },
      create: { code: input.code, labels: input.labels, instructions: input.instructions ?? undefined, isActive: input.isActive },
      update: { labels: input.labels, instructions: input.instructions ?? undefined, isActive: input.isActive },
    });
    await recordAudit(tx, { actorId: null, action: "sales.payment_method.set", entityType: "payment_method", entityId: input.code, metadata: { isActive: input.isActive } });
  });
}

/**
 * The customer declares the payment of one of their orders waiting for it.
 * The amount is the total of the order: it is not typed. The order waits for
 * the team's check; the hold of the vehicle is kept while it is in progress.
 */
export async function declarePayment(
  principal: Principal,
  orderReference: string,
  input: { methodCode: string; externalReference: string; proof: { originalName: string; data: Buffer } | null },
  now: Date = new Date(),
): Promise<{ paymentReference: string }> {
  const customer = await assertVerifiedCustomer(principal);
  validReference(orderReference);
  const externalReference = input.externalReference.trim();
  const fieldErrors: Record<string, string[]> = {};
  if (!REFERENCE_TEXT.test(externalReference)) {
    fieldErrors.externalReference = ["Indiquez la référence de la transaction donnée par l’opérateur (3 à 80 lettres, chiffres, point, tiret ou barre oblique)."];
  }
  const method = await getDb().paymentMethod.findFirst({ where: { code: input.methodCode, isActive: true }, select: { id: true } });
  if (!method) fieldErrors.methodCode = ["Choisissez un moyen de paiement de la liste."];
  let proofFormat: (typeof PROOF_SIGNATURES)[number] | undefined;
  if (input.proof && input.proof.data.length > 0) {
    if (input.proof.data.length > MAX_PROOF_BYTES) fieldErrors.proof = ["Le fichier dépasse 10 Mo."];
    else {
      proofFormat = PROOF_SIGNATURES.find((signature) => signature.matches(input.proof!.data));
      if (!proofFormat) fieldErrors.proof = ["Formats acceptés : PDF, JPEG ou PNG."];
    }
  }
  if (Object.keys(fieldErrors).length > 0) throw new ValidationError(undefined, fieldErrors);

  const order = await getDb().order.findFirst({
    where: { reference: orderReference, customerId: customer.userId },
    select: { id: true, status: true },
  });
  if (!order) throw new NotFoundError();
  if (order.status === "CANCELLED") {
    throw new BusinessRuleError(
      "Cette commande est annulée : elle n’attend plus de paiement. Si vous avez déjà payé, contactez notre équipe : la somme vous sera remboursée.",
      "ORDER_CANCELLED",
    );
  }
  if (order.status !== "AWAITING_PAYMENT") throw new ConflictError("Cette commande n’attend plus de paiement.");
  await takeAttempt(`payment-declaration:${customer.userId}`, DECLARATIONS_PER_CUSTOMER, now);

  const storage = proofFormat ? createObjectStorage(getEnv()) : null;
  const storageKey = proofFormat ? `payment-proofs/${order.id}/${randomUUID()}.${proofFormat.extension}` : null;
  if (storage && storageKey) await storage.put(storageKey, input.proof!.data);
  try {
    return await withTransaction(async (tx) => {
      if (!(await lockWaitingOrder(tx, order.id, now))) throw new ConflictError("Cette commande n’attend plus de paiement. Rechargez la page.");
      const payments = await tx.payment.findMany({ where: { orderId: order.id }, select: { status: true } });
      if (payments.some((payment) => LIVE.includes(payment.status))) {
        throw new ConflictError("Un paiement est déjà déclaré pour cette commande : notre équipe le vérifie.");
      }
      const frozen = await tx.order.findUniqueOrThrow({
        where: { id: order.id },
        select: { currencyCode: true, vehiclePriceAmountMinor: true, discountAmountMinor: true, fees: { select: { amountMinor: true } } },
      });
      const proof =
        proofFormat && storageKey
          ? await tx.storedFile.create({
              data: {
                storageKey,
                contentType: proofFormat.contentType,
                byteSize: BigInt(input.proof!.data.length),
                originalName: input.proof!.originalName.replace(/[\\/\u0000-\u001f]/g, "").slice(-120) || null,
                uploadedById: customer.userId,
              },
              select: { id: true },
            })
          : null;
      const payment = await tx.payment.create({
        data: {
          reference: generatePublicReference("payment"),
          orderId: order.id,
          currencyCode: frozen.currencyCode,
          amountMinor: orderTotalMinor(frozen),
          paymentMethodId: method!.id,
          externalReference,
          idempotencyKey: `declaration:${order.id}:${payments.length + 1}`,
          proofFileId: proof?.id ?? null,
          recordedById: customer.userId,
          createdAt: now,
        },
        select: { id: true, reference: true },
      });
      await tx.statusTransition.create({ data: { entityType: "PAYMENT", entityId: payment.id, toStatus: "PENDING", actorId: customer.userId } });
      await recordAudit(tx, { actorId: customer.userId, action: "sales.payment.declared", entityType: "payment", entityId: payment.id, metadata: { orderId: order.id } });
      await enqueueEvent(tx, {
        type: PAYMENT_EVENTS.declared,
        aggregateType: "payment",
        aggregateId: payment.id,
        payload: { paymentId: payment.id },
        dedupeKey: `${PAYMENT_EVENTS.declared}:${payment.id}`,
      });
      return { paymentReference: payment.reference };
    });
  } catch (error) {
    if (storage && storageKey) await storage.delete(storageKey).catch(() => undefined);
    if (readConstraintViolation(error)?.constraint === DUPLICATE_REFERENCE_RULE) {
      throw new ValidationError(undefined, { externalReference: ["Cette référence de transaction est déjà enregistrée. Vérifiez-la, ou contactez notre équipe."] });
    }
    throw error;
  }
}

async function paymentForTeam(tx: DbTransaction, reference: string) {
  validReference(reference);
  const payment = await tx.payment.findUnique({
    where: { reference },
    select: {
      id: true,
      status: true,
      amountMinor: true,
      externalReference: true,
      order: {
        select: { id: true, status: true, vehicleId: true, reservationId: true, vehiclePriceAmountMinor: true, discountAmountMinor: true, fees: { select: { amountMinor: true } } },
      },
    },
  });
  if (!payment) throw new NotFoundError();
  return payment;
}

/**
 * The team confirms a payment after finding it on the operator's statement.
 * The payment becomes a receipt of funds and the order is confirmed: the hold
 * becomes the sale, the vehicle is sold, and the commission of the sale is
 * frozen into the seller's account (lot 16). Confirming twice changes nothing.
 */
export async function confirmPayment(principal: Principal, paymentReference: string, now: Date = new Date()): Promise<void> {
  assertAdministrator(principal);
  await withTransaction(async (tx) => {
    const payment = await paymentForTeam(tx, paymentReference);
    if (payment.status === "CONFIRMED") return;
    if (payment.status !== "PENDING") throw new ConflictError("Ce paiement a déjà été traité. Rechargez la page.");
    if (!(await lockWaitingOrder(tx, payment.order.id, now))) {
      throw new BusinessRuleError("La commande de ce paiement n’attend plus de paiement : refusez-le et traitez le remboursement si la somme a été reçue.", "ORDER_NOT_WAITING");
    }
    if (payment.amountMinor !== orderTotalMinor(payment.order)) {
      throw new BusinessRuleError("Le montant de ce paiement ne correspond pas au total de la commande : refusez-le.", "AMOUNT_MISMATCH");
    }
    const confirmed = await tx.payment.updateMany({
      where: { id: payment.id, status: "PENDING" },
      data: { status: "CONFIRMED", confirmedAt: now, confirmedById: principal.userId },
    });
    if (confirmed.count !== 1) throw new ConflictError("Ce paiement a déjà été traité. Rechargez la page.");
    await tx.order.update({ where: { id: payment.order.id }, data: { status: "CONFIRMED" } });
    // The commission is frozen now, with the rule in force (decision BD-01): no rate, no confirmation.
    await freezeSaleCommission(tx, payment.order.id, now);
    const transitions: { entityType: "PAYMENT" | "ORDER" | "RESERVATION" | "VEHICLE_COMMERCIAL"; entityId: string; fromStatus: string; toStatus: string; actorId: string }[] = [
      { entityType: "PAYMENT", entityId: payment.id, fromStatus: "PENDING", toStatus: "CONFIRMED", actorId: principal.userId },
      { entityType: "ORDER", entityId: payment.order.id, fromStatus: "AWAITING_PAYMENT", toStatus: "CONFIRMED", actorId: principal.userId },
    ];
    if (payment.order.reservationId) {
      const converted = await tx.reservation.updateMany({ where: { id: payment.order.reservationId, status: "ACTIVE" }, data: { status: "CONVERTED" } });
      if (converted.count === 1) transitions.push({ entityType: "RESERVATION", entityId: payment.order.reservationId, fromStatus: "ACTIVE", toStatus: "CONVERTED", actorId: principal.userId });
    }
    const sold = await tx.vehicle.updateMany({ where: { id: payment.order.vehicleId, commercialStatus: "RESERVED" }, data: { commercialStatus: "SOLD" } });
    if (sold.count === 1) transitions.push({ entityType: "VEHICLE_COMMERCIAL", entityId: payment.order.vehicleId, fromStatus: "RESERVED", toStatus: "SOLD", actorId: principal.userId });
    await tx.statusTransition.createMany({ data: transitions });
    await recordAudit(tx, {
      actorId: principal.userId,
      action: "sales.payment.confirmed",
      entityType: "payment",
      entityId: payment.id,
      metadata: { orderId: payment.order.id, externalReference: payment.externalReference, amountMinor: payment.amountMinor.toString() },
    });
    await enqueueEvent(tx, {
      type: PAYMENT_EVENTS.confirmed,
      aggregateType: "payment",
      aggregateId: payment.id,
      payload: { paymentId: payment.id },
      dedupeKey: `${PAYMENT_EVENTS.confirmed}:${payment.id}`,
    });
  });
}

/**
 * The team rejects a declared payment it cannot find, with the reason told
 * to the customer, who may declare again. The order keeps waiting; if its
 * hold has ended meanwhile, the next run of the end-of-hold task cancels it.
 */
export async function rejectPayment(principal: Principal, paymentReference: string, input: { reason: string }, now: Date = new Date()): Promise<void> {
  assertAdministrator(principal);
  const reason = input.reason.trim();
  if (!reason) throw new ValidationError(undefined, { reason: ["Indiquez le motif du refus."] });
  if (reason.length > 2000) throw new ValidationError(undefined, { reason: ["Le texte ne peut pas dépasser 2000 caractères."] });
  await withTransaction(async (tx) => {
    const payment = await paymentForTeam(tx, paymentReference);
    if (payment.status !== "PENDING") throw new ConflictError("Ce paiement a déjà été traité. Rechargez la page.");
    // The same lock as the declaration and the end of the hold.
    await tx.order.updateMany({ where: { id: payment.order.id }, data: { updatedAt: now } });
    const rejected = await tx.payment.updateMany({ where: { id: payment.id, status: "PENDING" }, data: { status: "REJECTED" } });
    if (rejected.count !== 1) throw new ConflictError("Ce paiement a déjà été traité. Rechargez la page.");
    const transition = await tx.statusTransition.create({
      data: { entityType: "PAYMENT", entityId: payment.id, fromStatus: "PENDING", toStatus: "REJECTED", actorId: principal.userId, reason },
      select: { id: true },
    });
    await recordAudit(tx, { actorId: principal.userId, action: "sales.payment.rejected", entityType: "payment", entityId: payment.id, reason });
    await enqueueEvent(tx, {
      type: PAYMENT_EVENTS.rejected,
      aggregateType: "payment",
      aggregateId: payment.id,
      payload: { paymentId: payment.id, transitionId: transition.id },
      dedupeKey: `${PAYMENT_EVENTS.rejected}:${payment.id}`,
    });
  });
}

/** The payments waiting for their reconciliation, oldest first, then the others most recent first. */
export async function listPayments(principal: Principal, filters: { status?: PaymentStatus } = {}) {
  assertAdministrator(principal);
  const rows = await getDb().payment.findMany({
    where: { status: filters.status },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 200,
    select: {
      reference: true,
      status: true,
      amountMinor: true,
      currencyCode: true,
      externalReference: true,
      createdAt: true,
      confirmedAt: true,
      paymentMethod: { select: { labels: true } },
      order: { select: { reference: true, customerSnapshot: true, currency: { select: { minorUnitDigits: true } } } },
    },
  });
  const waiting = rows.filter((row) => row.status === "PENDING").reverse();
  return [...waiting, ...rows.filter((row) => row.status !== "PENDING")];
}

export async function countPendingPayments(principal: Principal): Promise<number> {
  assertAdministrator(principal);
  return getDb().payment.count({ where: { status: "PENDING" } });
}
