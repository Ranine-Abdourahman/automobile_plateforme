import { randomUUID } from "node:crypto";
import { recordAudit } from "@/core/audit/audit-log";
import { getEnv } from "@/core/config/env";
import { getDb } from "@/core/db/client";
import { type DbTransaction, withTransaction } from "@/core/db/transaction";
import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from "@/core/errors/app-error";
import { enqueueEvent } from "@/core/events/outbox";
import { PUBLIC_REFERENCE_PATTERN } from "@/core/references/public-reference";
import { createObjectStorage } from "@/core/storage";
import { type ProofFormat, checkProofFile, cleanOriginalName } from "@/core/storage/proof-file";
import type { DeliveryIncidentType, DeliveryStatus, OrderStatus, Prisma } from "@/generated/prisma/client";
import { normalizePhone } from "@/modules/admissions";
import { type Principal, assertAdministrator } from "@/modules/identity";
import { orderTotalMinor } from "./payments";

/**
 * Pickup, transport and delivery (lot 18, decision BD-04 of 5 December 2026).
 *
 * - The team records every step; there is no carrier role. The seller only
 *   confirms that the unit is available and ready, with where and whom to
 *   collect it from. The seller never records a step, let alone the hand-over.
 * - A delivery opens only for an order whose payment is confirmed and whole;
 *   BD-04 allows no exception at launch, and the database refuses a hand-over
 *   without a confirmed payment.
 * - Steps go forward: to collect, collected, in transit, arrived, delivery
 *   scheduled, delivered; a step may be skipped. An incident (absence, delay,
 *   damage, refusal…) can come at any time before the hand-over; the next step
 *   recorded resumes the delivery, a new appointment for instance.
 * - An estimate stays an estimate: every change is a line of the history and
 *   the customer is told. The appointment is set by "delivery scheduled".
 * - The hand-over keeps the date, the recipient, the reserves and a proof file
 *   or a written justification. Delivered is final; a later problem is a claim.
 * - No import steps (BD-04): every unit is in Djibouti at launch.
 * - Nothing here moves a payment. Payouts read the delivered state (lot 17).
 */

export const DELIVERY_EVENTS = {
  opened: "sales.delivery.opened",
  updated: "sales.delivery.updated",
  delivered: "sales.delivery.delivered",
} as const;

export const DELIVERY_STEPS = ["COLLECTED", "IN_TRANSIT", "ARRIVED", "DELIVERY_SCHEDULED"] as const satisfies readonly DeliveryStatus[];
export type DeliveryStep = (typeof DELIVERY_STEPS)[number];

export const INCIDENT_TYPES = [
  "CUSTOMER_ABSENT",
  "DELAY",
  "TRANSPORT_INTERRUPTED",
  "DAMAGE",
  "NON_CONFORMING_VEHICLE",
  "DELIVERY_REFUSED",
] as const satisfies readonly DeliveryIncidentType[];

/** The forward order of the steps; an incident sits outside it. */
const RANK: Record<DeliveryStatus, number> = {
  TO_COLLECT: 0,
  COLLECTED: 1,
  IN_TRANSIT: 2,
  ARRIVED: 3,
  DELIVERY_SCHEDULED: 4,
  DELIVERED: 5,
  INCIDENT: -1,
};

const TEXT_MAX = 2000;
const SHORT_MAX = 200;
/** A step dated a little ahead of the server clock is a clock difference, not the future. */
const CLOCK_TOLERANCE_MS = 5 * 60_000;
const STALE = "Cette livraison a changé entre-temps. Rechargez la page.";

type Upload = { originalName: string; data: Buffer } | null;

function validReference(reference: string): void {
  if (!PUBLIC_REFERENCE_PATTERN.test(reference)) throw new NotFoundError();
}

function optionalText(value: string | undefined, max: number, field: string, errors: Record<string, string[]>): string | null {
  const text = (value ?? "").trim();
  if (text.length > max) errors[field] = [`Le texte ne peut pas dépasser ${max} caractères.`];
  return text || null;
}

function checkUpload(upload: Upload, field: string, errors: Record<string, string[]>): ProofFormat | null {
  if (!upload || upload.data.length === 0) return null;
  const checked = checkProofFile(upload.data);
  if ("error" in checked) {
    errors[field] = [checked.error];
    return null;
  }
  return checked.format;
}

function checkPast(instant: Date | null, field: string, now: Date, errors: Record<string, string[]>): void {
  if (!instant || Number.isNaN(instant.getTime())) errors[field] = ["Indiquez une date et une heure valides."];
  else if (instant.getTime() > now.getTime() + CLOCK_TOLERANCE_MS) errors[field] = ["Cette date est dans le futur : indiquez quand c’est arrivé."];
}

function checkFuture(instant: Date | null | undefined, field: string, now: Date, errors: Record<string, string[]>): void {
  if (instant === undefined || instant === null) return;
  if (Number.isNaN(instant.getTime())) errors[field] = ["Indiquez une date et une heure valides."];
  else if (instant.getTime() < now.getTime() - CLOCK_TOLERANCE_MS) errors[field] = ["Choisissez une date à venir."];
}

function throwIfAny(errors: Record<string, string[]>): void {
  if (Object.keys(errors).length > 0) throw new ValidationError(undefined, errors);
}

/** Stores an uploaded file before the transaction; the caller deletes it if the transaction fails. */
async function storeUpload(prefix: string, ownerId: string, upload: Upload, format: ProofFormat | null) {
  if (!upload || !format) return null;
  const storage = createObjectStorage(getEnv());
  const storageKey = `${prefix}/${ownerId}/${randomUUID()}.${format.extension}`;
  await storage.put(storageKey, upload.data);
  return { storage, storageKey, format, upload };
}

type Stored = Awaited<ReturnType<typeof storeUpload>>;

async function fileRow(tx: DbTransaction, stored: Stored, uploadedById: string): Promise<string | null> {
  if (!stored) return null;
  const file = await tx.storedFile.create({
    data: {
      storageKey: stored.storageKey,
      contentType: stored.format.contentType,
      byteSize: BigInt(stored.upload.data.length),
      originalName: cleanOriginalName(stored.upload.originalName),
      uploadedById,
    },
    select: { id: true },
  });
  return file.id;
}

/** Locks the order and its delivery, in this order, and answers what the steps need. */
async function lockDelivery(tx: DbTransaction, orderReference: string) {
  validReference(orderReference);
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM orders WHERE reference = ${orderReference} FOR UPDATE`;
  const orderId = rows[0]?.id;
  if (!orderId) throw new NotFoundError();
  await tx.$queryRaw`SELECT id FROM deliveries WHERE order_id = ${orderId}::uuid FOR UPDATE`;
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      id: true,
      reference: true,
      status: true,
      sellerCompanyId: true,
      delivery: { select: { id: true, status: true, estimatedDeliveryAt: true, scheduledDeliveryAt: true, sellerReadyAt: true, createdAt: true } },
    },
  });
  // A cancelled order (lot 19) stops its delivery: nothing more is recorded on it.
  if (order.status === "CANCELLED") throw new BusinessRuleError("Cette commande est annulée : sa livraison est arrêtée.", "ORDER_CANCELLED");
  return order;
}

/** A step, an incident or a hand-over happens after the delivery was opened. */
function checkAfterOpening(instant: Date, delivery: { createdAt: Date }, field: string): void {
  if (instant.getTime() < delivery.createdAt.getTime() - CLOCK_TOLERANCE_MS) {
    throw new ValidationError(undefined, { [field]: ["Cette date est antérieure à l’ouverture de la livraison."] });
  }
}

/** Moves the order along with its delivery: preparing, in delivery, delivered. */
async function followOrder(tx: DbTransaction, order: { id: string; status: OrderStatus }, target: "IN_DELIVERY" | "DELIVERED", actorId: string) {
  if (order.status === target || order.status === "DELIVERED") return;
  const path: OrderStatus[] = target === "IN_DELIVERY" ? ["IN_DELIVERY"] : order.status === "PREPARING" ? ["IN_DELIVERY", "DELIVERED"] : ["DELIVERED"];
  let from: OrderStatus = order.status;
  for (const to of path) {
    await tx.order.update({ where: { id: order.id }, data: { status: to } });
    await tx.statusTransition.create({ data: { entityType: "ORDER", entityId: order.id, fromStatus: from, toStatus: to, actorId } });
    from = to;
  }
}

/** Whether the order is paid in whole by confirmed payments (LIV-08). */
async function isPaid(tx: DbTransaction, orderId: string): Promise<boolean> {
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      vehiclePriceAmountMinor: true,
      discountAmountMinor: true,
      fees: { select: { amountMinor: true } },
      payments: { where: { status: "CONFIRMED" }, select: { amountMinor: true } },
    },
  });
  const received = order.payments.reduce((sum, payment) => sum + payment.amountMinor, 0n);
  return order.payments.length > 0 && received >= orderTotalMinor(order);
}

const UNPAID = "Cette commande n’est pas entièrement payée : une livraison ne s’ouvre et une remise ne se fait qu’après la confirmation du paiement.";

/**
 * The team opens the delivery of a paid order: the order becomes "preparing",
 * the destination is taken from the customer's details frozen with the order,
 * and the seller is asked to confirm the unit is available.
 */
export async function openDelivery(principal: Principal, orderReference: string): Promise<void> {
  assertAdministrator(principal);
  const actorId = principal.userId;
  await withTransaction(async (tx) => {
    const order = await lockDelivery(tx, orderReference);
    if (order.delivery) throw new ConflictError("La livraison de cette commande est déjà ouverte. Rechargez la page.");
    if (order.status !== "CONFIRMED") throw new ConflictError("Seule une commande confirmée peut être livrée.");
    if (!(await isPaid(tx, order.id))) throw new BusinessRuleError(UNPAID, "ORDER_UNPAID");
    const frozen = await tx.order.findUniqueOrThrow({ where: { id: order.id }, select: { customerSnapshot: true } });
    const customer = (frozen.customerSnapshot ?? {}) as Record<string, unknown>;
    const text = (key: string) => (typeof customer[key] === "string" && (customer[key] as string).trim() ? (customer[key] as string).trim() : null);
    const destination = [text("deliveryAddress"), text("deliveryCity"), text("deliveryCountryCode")].filter(Boolean).join(", ") || null;
    const delivery = await tx.delivery.create({ data: { orderId: order.id, destinationAddress: destination }, select: { id: true } });
    await tx.deliveryEvent.create({ data: { deliveryId: delivery.id, status: "TO_COLLECT", occurredAt: new Date(), recordedById: actorId } });
    await tx.order.update({ where: { id: order.id }, data: { status: "PREPARING" } });
    await tx.statusTransition.create({ data: { entityType: "ORDER", entityId: order.id, fromStatus: "CONFIRMED", toStatus: "PREPARING", actorId } });
    await recordAudit(tx, { actorId, action: "sales.delivery.opened", entityType: "delivery", entityId: delivery.id });
    await enqueueEvent(tx, { type: DELIVERY_EVENTS.opened, aggregateType: "delivery", aggregateId: delivery.id, payload: { deliveryId: delivery.id }, dedupeKey: `${DELIVERY_EVENTS.opened}:${delivery.id}` });
  });
}

export type PlanInput = {
  pickupAddress: string;
  pickupContactName: string;
  pickupContactPhone: string;
  pickupScheduledAt: Date | null;
  pickupConditions: string;
  destinationAddress: string;
  estimatedDeliveryAt: Date | null;
};

/**
 * The team plans the pickup and the destination, and announces an estimate.
 * A new estimate is a line of the history, and the customer is told.
 */
export async function planDelivery(principal: Principal, orderReference: string, input: PlanInput, now: Date = new Date()): Promise<void> {
  assertAdministrator(principal);
  const actorId = principal.userId;
  const errors: Record<string, string[]> = {};
  const pickupAddress = optionalText(input.pickupAddress, SHORT_MAX, "pickupAddress", errors);
  const pickupContactName = optionalText(input.pickupContactName, SHORT_MAX, "pickupContactName", errors);
  let pickupContactPhone: string | null = null;
  if (input.pickupContactPhone.trim()) {
    pickupContactPhone = normalizePhone(input.pickupContactPhone);
    if (!pickupContactPhone) errors.pickupContactPhone = ["Indiquez le numéro avec son indicatif, par exemple +25377000000."];
  }
  const pickupConditions = optionalText(input.pickupConditions, TEXT_MAX, "pickupConditions", errors);
  const destinationAddress = optionalText(input.destinationAddress, SHORT_MAX, "destinationAddress", errors);
  if (input.pickupScheduledAt && Number.isNaN(input.pickupScheduledAt.getTime())) errors.pickupScheduledAt = ["Indiquez une date et une heure valides."];
  if (input.estimatedDeliveryAt && Number.isNaN(input.estimatedDeliveryAt.getTime())) errors.estimatedDeliveryAt = ["Indiquez une date et une heure valides."];
  throwIfAny(errors);

  await withTransaction(async (tx) => {
    const order = await lockDelivery(tx, orderReference);
    const delivery = order.delivery;
    if (!delivery) throw new NotFoundError();
    if (delivery.status === "DELIVERED") throw new ConflictError("Cette livraison est terminée : elle ne se modifie plus.");
    await tx.delivery.update({
      where: { id: delivery.id },
      data: { pickupAddress, pickupContactName, pickupContactPhone, pickupScheduledAt: input.pickupScheduledAt, pickupConditions, destinationAddress },
    });
    // An empty estimate keeps the current one; only a new one is checked and announced.
    const estimateChanged = (input.estimatedDeliveryAt?.getTime() ?? null) !== (delivery.estimatedDeliveryAt?.getTime() ?? null);
    if (estimateChanged && input.estimatedDeliveryAt) {
      const late: Record<string, string[]> = {};
      checkFuture(input.estimatedDeliveryAt, "estimatedDeliveryAt", now, late);
      throwIfAny(late);
      await tx.delivery.update({ where: { id: delivery.id }, data: { estimatedDeliveryAt: input.estimatedDeliveryAt } });
      const event = await tx.deliveryEvent.create({
        data: { deliveryId: delivery.id, status: delivery.status, occurredAt: now, estimatedDeliveryAt: input.estimatedDeliveryAt, recordedById: actorId },
        select: { id: true },
      });
      await enqueueEvent(tx, { type: DELIVERY_EVENTS.updated, aggregateType: "delivery", aggregateId: delivery.id, payload: { deliveryEventId: event.id }, dedupeKey: `${DELIVERY_EVENTS.updated}:${event.id}` });
    }
    await recordAudit(tx, { actorId, action: "sales.delivery.planned", entityType: "delivery", entityId: delivery.id });
  });
}

export type StepInput = {
  status: DeliveryStep;
  occurredAt: Date | null;
  note: string;
  /** A new estimate announced with the step, if any. */
  estimatedDeliveryAt?: Date | null;
  /** The appointment, required for "delivery scheduled". */
  scheduledDeliveryAt?: Date | null;
  attachment: Upload;
};

/**
 * The team records a step. Collection needs the state of the unit at departure
 * (and may carry a photo or a report); a scheduled delivery needs its
 * appointment. Steps go forward; after an incident any step may resume.
 */
export async function recordDeliveryStep(principal: Principal, orderReference: string, input: StepInput, now: Date = new Date()): Promise<void> {
  assertAdministrator(principal);
  const actorId = principal.userId;
  const errors: Record<string, string[]> = {};
  if (!DELIVERY_STEPS.includes(input.status)) errors.status = ["Choisissez une étape de la liste."];
  checkPast(input.occurredAt, "occurredAt", now, errors);
  const note = optionalText(input.note, TEXT_MAX, "note", errors);
  if (input.status === "COLLECTED" && !note && !errors.note) errors.note = ["Décrivez l’état du véhicule au départ (et les réserves éventuelles)."];
  checkFuture(input.estimatedDeliveryAt, "estimatedDeliveryAt", now, errors);
  if (input.status === "DELIVERY_SCHEDULED") {
    if (!input.scheduledDeliveryAt) errors.scheduledDeliveryAt = ["Indiquez la date du rendez-vous de livraison."];
    else checkFuture(input.scheduledDeliveryAt, "scheduledDeliveryAt", now, errors);
  }
  const format = checkUpload(input.attachment, "attachment", errors);
  throwIfAny(errors);

  const stored = await storeUpload("delivery-files", orderReference.toLowerCase(), input.attachment, format);
  try {
    await withTransaction(async (tx) => {
      const order = await lockDelivery(tx, orderReference);
      const delivery = order.delivery;
      if (!delivery) throw new NotFoundError();
      if (delivery.status === "DELIVERED") throw new ConflictError("Cette livraison est terminée : elle ne se modifie plus.");
      checkAfterOpening(input.occurredAt!, delivery, "occurredAt");
      if (delivery.status !== "INCIDENT" && RANK[input.status] <= RANK[delivery.status]) {
        throw new ValidationError(undefined, { status: ["Cette étape est déjà passée : choisissez une étape suivante, ou signalez un incident."] });
      }
      const attachmentFileId = await fileRow(tx, stored, actorId);
      const scheduled = input.status === "DELIVERY_SCHEDULED" ? input.scheduledDeliveryAt! : undefined;
      const estimate = input.estimatedDeliveryAt ?? null;
      await tx.delivery.update({
        where: { id: delivery.id },
        data: { status: input.status, ...(scheduled ? { scheduledDeliveryAt: scheduled } : {}), ...(estimate ? { estimatedDeliveryAt: estimate } : {}) },
      });
      const event = await tx.deliveryEvent.create({
        data: { deliveryId: delivery.id, status: input.status, occurredAt: input.occurredAt!, estimatedDeliveryAt: estimate ?? scheduled ?? null, note, attachmentFileId, recordedById: actorId },
        select: { id: true },
      });
      await followOrder(tx, order, "IN_DELIVERY", actorId);
      await recordAudit(tx, { actorId, action: "sales.delivery.step", entityType: "delivery", entityId: delivery.id, metadata: { status: input.status } });
      await enqueueEvent(tx, { type: DELIVERY_EVENTS.updated, aggregateType: "delivery", aggregateId: delivery.id, payload: { deliveryEventId: event.id }, dedupeKey: `${DELIVERY_EVENTS.updated}:${event.id}` });
    });
  } catch (error) {
    if (stored) await stored.storage.delete(stored.storageKey).catch(() => undefined);
    throw error;
  }
}

export type IncidentInput = {
  incidentType: DeliveryIncidentType;
  occurredAt: Date | null;
  note: string;
  estimatedDeliveryAt?: Date | null;
  attachment: Upload;
};

/** The team reports an incident before the hand-over: what happened, and a new estimate if there is one. */
export async function reportDeliveryIncident(principal: Principal, orderReference: string, input: IncidentInput, now: Date = new Date()): Promise<void> {
  assertAdministrator(principal);
  const actorId = principal.userId;
  const errors: Record<string, string[]> = {};
  if (!INCIDENT_TYPES.includes(input.incidentType as (typeof INCIDENT_TYPES)[number])) errors.incidentType = ["Choisissez un type d’incident de la liste."];
  checkPast(input.occurredAt, "occurredAt", now, errors);
  const note = optionalText(input.note, TEXT_MAX, "note", errors);
  if (!note && !errors.note) errors.note = ["Décrivez l’incident."];
  checkFuture(input.estimatedDeliveryAt, "estimatedDeliveryAt", now, errors);
  const format = checkUpload(input.attachment, "attachment", errors);
  throwIfAny(errors);

  const stored = await storeUpload("delivery-files", orderReference.toLowerCase(), input.attachment, format);
  try {
    await withTransaction(async (tx) => {
      const order = await lockDelivery(tx, orderReference);
      const delivery = order.delivery;
      if (!delivery) throw new NotFoundError();
      if (delivery.status === "DELIVERED") throw new ConflictError("Cette livraison est terminée : un problème après la remise est une réclamation.");
      checkAfterOpening(input.occurredAt!, delivery, "occurredAt");
      const attachmentFileId = await fileRow(tx, stored, actorId);
      const estimate = input.estimatedDeliveryAt ?? null;
      await tx.delivery.update({ where: { id: delivery.id }, data: { status: "INCIDENT", ...(estimate ? { estimatedDeliveryAt: estimate } : {}) } });
      const event = await tx.deliveryEvent.create({
        data: { deliveryId: delivery.id, status: "INCIDENT", incidentType: input.incidentType, occurredAt: input.occurredAt!, estimatedDeliveryAt: estimate, note, attachmentFileId, recordedById: actorId },
        select: { id: true },
      });
      await recordAudit(tx, { actorId, action: "sales.delivery.incident", entityType: "delivery", entityId: delivery.id, metadata: { incidentType: input.incidentType } });
      await enqueueEvent(tx, { type: DELIVERY_EVENTS.updated, aggregateType: "delivery", aggregateId: delivery.id, payload: { deliveryEventId: event.id }, dedupeKey: `${DELIVERY_EVENTS.updated}:${event.id}` });
    });
  } catch (error) {
    if (stored) await stored.storage.delete(stored.storageKey).catch(() => undefined);
    throw error;
  }
}

export type HandOverInput = {
  deliveredAt: Date | null;
  recipientName: string;
  reserves: string;
  proof: Upload;
  justification: string;
};

/**
 * The team confirms the hand-over (LIV-07, LIV-09): when, to whom, the
 * reserves, and a proof file or a written justification. The order must be
 * paid in whole (LIV-08). Delivered is final.
 */
export async function confirmDelivery(principal: Principal, orderReference: string, input: HandOverInput, now: Date = new Date()): Promise<void> {
  assertAdministrator(principal);
  const actorId = principal.userId;
  const errors: Record<string, string[]> = {};
  checkPast(input.deliveredAt, "deliveredAt", now, errors);
  const recipientName = optionalText(input.recipientName, SHORT_MAX, "recipientName", errors);
  if (!recipientName && !errors.recipientName) errors.recipientName = ["Indiquez le nom de la personne qui a reçu le véhicule."];
  const reserves = optionalText(input.reserves, TEXT_MAX, "reserves", errors);
  const justification = optionalText(input.justification, TEXT_MAX, "justification", errors);
  const format = checkUpload(input.proof, "proof", errors);
  if (!format && !justification && !errors.proof && !errors.justification) {
    errors.proof = ["Joignez le bon de livraison signé, ou expliquez ci-dessous pourquoi il n’y en a pas."];
  }
  throwIfAny(errors);

  const stored = await storeUpload("delivery-proofs", orderReference.toLowerCase(), input.proof, format);
  try {
    await withTransaction(async (tx) => {
      const order = await lockDelivery(tx, orderReference);
      const delivery = order.delivery;
      if (!delivery) throw new NotFoundError();
      if (delivery.status === "DELIVERED") throw new ConflictError("Cette livraison est déjà confirmée.");
      if (delivery.status === "TO_COLLECT") throw new ConflictError("Le véhicule n’est pas encore pris en charge : enregistrez d’abord l’enlèvement.");
      checkAfterOpening(input.deliveredAt!, delivery, "deliveredAt");
      if (!(await isPaid(tx, order.id))) throw new BusinessRuleError(UNPAID, "ORDER_UNPAID");
      const proofFileId = await fileRow(tx, stored, actorId);
      const moved = await tx.delivery.updateMany({
        where: { id: delivery.id, status: delivery.status },
        data: {
          status: "DELIVERED",
          deliveredAt: input.deliveredAt!,
          recipientName,
          deliveryReserves: reserves,
          proofFileId,
          proofJustification: proofFileId ? null : justification,
          deliveryConfirmedById: actorId,
        },
      });
      if (moved.count !== 1) throw new ConflictError(STALE);
      await tx.deliveryEvent.create({ data: { deliveryId: delivery.id, status: "DELIVERED", occurredAt: input.deliveredAt!, note: reserves, recordedById: actorId } });
      await followOrder(tx, order, "DELIVERED", actorId);
      await recordAudit(tx, { actorId, action: "sales.delivery.delivered", entityType: "delivery", entityId: delivery.id, metadata: { withProof: Boolean(proofFileId), reserves: Boolean(reserves) } });
      await enqueueEvent(tx, { type: DELIVERY_EVENTS.delivered, aggregateType: "delivery", aggregateId: delivery.id, payload: { deliveryId: delivery.id }, dedupeKey: `${DELIVERY_EVENTS.delivered}:${delivery.id}` });
    });
  } catch (error) {
    if (stored) await stored.storage.delete(stored.storageKey).catch(() => undefined);
    throw error;
  }
}

export type ReadyInput = { pickupAddress: string; pickupContactName: string; pickupContactPhone: string; pickupConditions: string };

/**
 * The seller confirms the unit is available and ready (LIV-02), with where and
 * whom to collect it from. Once, before the collection; the team may still
 * adjust the pickup details afterwards.
 */
export async function confirmUnitReady(principal: Principal, orderReference: string, input: ReadyInput, now: Date = new Date()): Promise<void> {
  if (principal.kind !== "seller" || principal.companyStatus !== "ACTIVE") throw new NotFoundError();
  const errors: Record<string, string[]> = {};
  const pickupAddress = optionalText(input.pickupAddress, SHORT_MAX, "pickupAddress", errors);
  if (!pickupAddress && !errors.pickupAddress) errors.pickupAddress = ["Indiquez où le véhicule peut être enlevé."];
  const pickupContactName = optionalText(input.pickupContactName, SHORT_MAX, "pickupContactName", errors);
  if (!pickupContactName && !errors.pickupContactName) errors.pickupContactName = ["Indiquez la personne à contacter sur place."];
  const pickupContactPhone = normalizePhone(input.pickupContactPhone);
  if (!pickupContactPhone) errors.pickupContactPhone = ["Indiquez le numéro avec son indicatif, par exemple +25377000000."];
  const pickupConditions = optionalText(input.pickupConditions, TEXT_MAX, "pickupConditions", errors);
  throwIfAny(errors);

  await withTransaction(async (tx) => {
    const order = await lockDelivery(tx, orderReference);
    if (order.sellerCompanyId !== principal.sellerCompanyId || !order.delivery) throw new NotFoundError();
    if (order.delivery.sellerReadyAt) throw new ConflictError("Vous avez déjà confirmé la disponibilité de ce véhicule.");
    if (order.delivery.status !== "TO_COLLECT") throw new ConflictError("Le véhicule est déjà pris en charge par notre équipe.");
    await tx.delivery.update({
      where: { id: order.delivery.id },
      data: { sellerReadyAt: now, sellerReadyById: principal.userId, pickupAddress, pickupContactName, pickupContactPhone, pickupConditions },
    });
    await recordAudit(tx, { actorId: principal.userId, action: "sales.delivery.seller_ready", entityType: "delivery", entityId: order.delivery.id });
  });
}

// ─── Reading ─────────────────────────────────────────────────

const EVENT_SELECT = {
  id: true,
  status: true,
  incidentType: true,
  occurredAt: true,
  estimatedDeliveryAt: true,
  note: true,
  attachmentFileId: true,
  createdAt: true,
  recordedBy: { select: { fullName: true } },
} satisfies Prisma.DeliveryEventSelect;

const DELIVERY_SELECT = {
  id: true,
  status: true,
  pickupAddress: true,
  pickupContactName: true,
  pickupContactPhone: true,
  pickupScheduledAt: true,
  pickupConditions: true,
  destinationAddress: true,
  estimatedDeliveryAt: true,
  scheduledDeliveryAt: true,
  deliveredAt: true,
  recipientName: true,
  deliveryReserves: true,
  proofFileId: true,
  proofJustification: true,
  sellerReadyAt: true,
  sellerReadyBy: { select: { fullName: true } },
  confirmedBy: { select: { fullName: true } },
  updatedAt: true,
  events: { orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }], select: EVENT_SELECT },
} satisfies Prisma.DeliverySelect;

const ORDER_SELECT = {
  id: true,
  reference: true,
  status: true,
  sellerCompanyId: true,
  customerId: true,
  vehicleSnapshot: true,
  sellerSnapshot: true,
  customerSnapshot: true,
  termsSnapshot: true,
  delivery: { select: DELIVERY_SELECT },
} satisfies Prisma.OrderSelect;

/** The team's queue: paid orders whose delivery is not open yet, then the deliveries. */
export async function listDeliveries(principal: Principal, filters: { status?: DeliveryStatus } = {}) {
  assertAdministrator(principal);
  const db = getDb();
  const [toOpen, deliveries] = await Promise.all([
    db.order.findMany({
      where: { status: "CONFIRMED", delivery: null },
      orderBy: { createdAt: "asc" },
      take: 200,
      select: { reference: true, vehicleSnapshot: true, sellerSnapshot: true, customerSnapshot: true, createdAt: true },
    }),
    db.delivery.findMany({
      where: { status: filters.status },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: 200,
      select: {
        status: true,
        estimatedDeliveryAt: true,
        scheduledDeliveryAt: true,
        deliveredAt: true,
        sellerReadyAt: true,
        updatedAt: true,
        order: { select: { reference: true, vehicleSnapshot: true, sellerSnapshot: true, customerSnapshot: true } },
      },
    }),
  ]);
  return { toOpen, deliveries };
}

/** One order and its delivery, for the team. `delivery` is null until it is opened. */
export async function getDeliveryForAdmin(principal: Principal, orderReference: string) {
  assertAdministrator(principal);
  validReference(orderReference);
  const order = await getDb().order.findUnique({ where: { reference: orderReference }, select: ORDER_SELECT });
  if (!order) throw new NotFoundError();
  return { ...order, paid: await isPaid(getDb(), order.id) };
}

/**
 * The delivery of an order as its customer sees it: steps with their dates,
 * notes and files, the estimate (labelled as such), the appointment and the
 * hand-over. Null while the delivery is not open.
 */
export async function getCustomerDelivery(principal: Principal, orderReference: string) {
  if (principal.kind !== "customer") throw new NotFoundError();
  validReference(orderReference);
  const order = await getDb().order.findFirst({ where: { reference: orderReference, customerId: principal.userId }, select: { delivery: { select: DELIVERY_SELECT } } });
  if (!order) throw new NotFoundError();
  const delivery = order.delivery;
  if (!delivery) return null;
  // Nothing of the pickup nor of who recorded what: that is the team's and the seller's business.
  return {
    status: delivery.status,
    destinationAddress: delivery.destinationAddress,
    estimatedDeliveryAt: delivery.estimatedDeliveryAt,
    scheduledDeliveryAt: delivery.scheduledDeliveryAt,
    deliveredAt: delivery.deliveredAt,
    recipientName: delivery.recipientName,
    deliveryReserves: delivery.deliveryReserves,
    proofFileId: delivery.proofFileId,
    proofJustification: delivery.proofJustification,
    events: delivery.events.map((event) => ({
      id: event.id,
      status: event.status,
      incidentType: event.incidentType,
      occurredAt: event.occurredAt,
      estimatedDeliveryAt: event.estimatedDeliveryAt,
      note: event.note,
      attachmentFileId: event.attachmentFileId,
    })),
  };
}

/**
 * The delivery of a sale as its seller sees it: the steps and their dates, the
 * pickup details and their own confirmation. Nothing of the customer: no
 * destination, no recipient, no note, no proof of hand-over.
 */
export async function getSellerDelivery(principal: Principal, orderReference: string) {
  if (principal.kind !== "seller") throw new NotFoundError();
  validReference(orderReference);
  const order = await getDb().order.findFirst({
    where: { reference: orderReference, sellerCompanyId: principal.sellerCompanyId },
    select: { delivery: { select: DELIVERY_SELECT } },
  });
  if (!order) throw new NotFoundError();
  const delivery = order.delivery;
  if (!delivery) return null;
  return {
    status: delivery.status,
    pickupAddress: delivery.pickupAddress,
    pickupContactName: delivery.pickupContactName,
    pickupContactPhone: delivery.pickupContactPhone,
    pickupScheduledAt: delivery.pickupScheduledAt,
    pickupConditions: delivery.pickupConditions,
    sellerReadyAt: delivery.sellerReadyAt,
    sellerReadyBy: delivery.sellerReadyBy,
    deliveredAt: delivery.deliveredAt,
    events: delivery.events.map((event) => ({
      id: event.id,
      status: event.status,
      incidentType: event.incidentType,
      occurredAt: event.occurredAt,
      // The state of the unit at departure is the seller's business too.
      note: event.status === "COLLECTED" ? event.note : null,
      attachmentFileId: event.status === "COLLECTED" ? event.attachmentFileId : null,
    })),
  };
}
