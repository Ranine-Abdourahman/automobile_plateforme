import { recordAudit } from "@/core/audit/audit-log";
import { getDb } from "@/core/db/client";
import { readConstraintViolation } from "@/core/db/constraint-violation";
import { type DbTransaction, withTransaction } from "@/core/db/transaction";
import { BusinessRuleError, ConflictError, NotFoundError } from "@/core/errors/app-error";
import { enqueueEvent } from "@/core/events/outbox";
import { generatePublicReference } from "@/core/references/public-reference";
import type { ClaimChannel, ClaimStatus, Prisma } from "@/generated/prisma/client";
import { assertVerifiedCustomer } from "@/modules/customers";
import { type Principal, assertActiveSeller, assertAdministrator } from "@/modules/identity";
import {
  type Errors,
  TEXT_MAX,
  type Upload,
  checkUpload,
  discard,
  fileRow,
  optionalText,
  requiredText,
  storeUpload,
  throwIfAny,
  validReference,
} from "./files";

/**
 * Claims (lot 19, SAV-01 and SAV-02).
 *
 * - The customer opens a claim on an order they paid: a reason, a description
 *   and, if they wish, a file. One claim is in progress per order at a time;
 *   a new problem is added to it as a message.
 * - Each message has a channel: the customer and the team, the seller and the
 *   team, or the team alone (internal note). The customer never reads the
 *   seller's channel nor the notes, the seller never reads the customer's
 *   channel nor the notes; the database checks who writes where.
 * - The team examines the claim, asks the customer or the seller for an answer
 *   (their answer brings the claim back to review), proposes a resolution and
 *   closes it with a reason. A resolution the customer disputes goes back to
 *   review. A closed claim stays closed.
 * - While a claim is open, in review or awaiting an answer, the sums of its
 *   sale are not paid to the seller (lot 17). A refund is a separate operation
 *   that may cite the claim (refunds.ts).
 */

export const CLAIM_REASONS = ["DELAY", "NON_CONFORMING", "DAMAGE", "PAYMENT", "CANCELLATION", "OTHER"] as const;
export type ClaimReason = (typeof CLAIM_REASONS)[number];

export const CLAIM_EVENTS = {
  opened: "aftersales.claim.opened",
  message: "aftersales.claim.message",
  updated: "aftersales.claim.updated",
} as const;

export const NOTIFICATION_CLAIM_OPENED = "aftersales.claim.opened";
export const NOTIFICATION_CLAIM_ANSWERED = "aftersales.claim.answered";

const IN_PROGRESS: ClaimStatus[] = ["OPEN", "IN_REVIEW", "AWAITING_REPLY"];
const STALE = "Cette réclamation a changé entre-temps. Rechargez la page.";
const ONE_OPEN = "Une réclamation est déjà en cours sur cette commande : ajoutez-y votre message.";

function isReason(value: string): value is ClaimReason {
  return (CLAIM_REASONS as readonly string[]).includes(value);
}

/** Text and file of a message: at least one of them. */
function messageContent(input: { body?: string; attachment?: Upload }, errors: Errors) {
  const body = optionalText(input.body, TEXT_MAX, "body", errors);
  const format = checkUpload(input.attachment ?? null, "attachment", errors);
  if (!body && !format && !errors.body && !errors.attachment) errors.body = ["Écrivez un message ou joignez un fichier."];
  return { body, format };
}

/** Locks a claim row and answers what its changes need. */
async function lockClaim(tx: DbTransaction, reference: string) {
  validReference(reference);
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM claims WHERE reference = ${reference} FOR UPDATE`;
  const id = rows[0]?.id;
  if (!id) throw new NotFoundError();
  return tx.claim.findUniqueOrThrow({
    where: { id },
    select: { id: true, reference: true, status: true, awaitingParty: true, customerId: true, order: { select: { id: true, sellerCompanyId: true } } },
  });
}

type LockedClaim = Awaited<ReturnType<typeof lockClaim>>;

/** Moves a claim with its transition, its audit line and its event. */
async function moveClaim(
  tx: DbTransaction,
  claim: LockedClaim,
  to: ClaimStatus,
  data: Prisma.ClaimUncheckedUpdateManyInput,
  actorId: string,
  reason: string | null,
): Promise<void> {
  const moved = await tx.claim.updateMany({ where: { id: claim.id, status: claim.status }, data: { ...data, status: to } });
  if (moved.count !== 1) throw new ConflictError(STALE);
  const transition = await tx.statusTransition.create({
    data: { entityType: "CLAIM", entityId: claim.id, fromStatus: claim.status, toStatus: to, actorId, reason },
    select: { id: true },
  });
  await recordAudit(tx, { actorId, action: `aftersales.claim.${to.toLowerCase()}`, entityType: "claim", entityId: claim.id, reason: reason ?? undefined });
  await enqueueEvent(tx, {
    type: CLAIM_EVENTS.updated,
    aggregateType: "claim",
    aggregateId: claim.id,
    payload: { claimId: claim.id, transitionId: transition.id },
    dedupeKey: `${CLAIM_EVENTS.updated}:${transition.id}`,
  });
}

// ─── Writing ─────────────────────────────────────────────────

export type OpenClaimInput = { reason: string; description: string; attachment: Upload };

/** The customer opens a claim on an order they paid (SAV-01). */
export async function openClaim(principal: Principal, orderReference: string, input: OpenClaimInput, now: Date = new Date()): Promise<{ reference: string }> {
  const customer = await assertVerifiedCustomer(principal);
  validReference(orderReference);
  const errors: Errors = {};
  if (!isReason(input.reason)) errors.reason = ["Choisissez le motif de la réclamation."];
  const description = requiredText(input.description, TEXT_MAX, "description", "Décrivez le problème.", errors);
  const format = checkUpload(input.attachment, "attachment", errors);
  throwIfAny(errors);

  const reference = generatePublicReference("claim");
  const stored = await storeUpload("claim-files", orderReference, input.attachment, format);
  try {
    await withTransaction(async (tx) => {
      const order = await tx.order.findFirst({ where: { reference: orderReference, customerId: customer.userId }, select: { id: true } });
      if (!order) throw new NotFoundError();
      if (!(await tx.payment.count({ where: { orderId: order.id, status: "CONFIRMED" } }))) {
        throw new BusinessRuleError("Une réclamation porte sur une commande payée. Pour une question avant le paiement, écrivez à notre équipe.", "ORDER_NOT_PAID");
      }
      const claim = await tx.claim.create({
        data: { reference, orderId: order.id, customerId: customer.userId, reason: input.reason, description, createdAt: now },
        select: { id: true },
      });
      await tx.statusTransition.create({ data: { entityType: "CLAIM", entityId: claim.id, fromStatus: null, toStatus: "OPEN", actorId: customer.userId } });
      const attachmentFileId = await fileRow(tx, stored, customer.userId);
      if (attachmentFileId) {
        await tx.claimMessage.create({ data: { claimId: claim.id, channel: "CUSTOMER", authorId: customer.userId, attachmentFileId, createdAt: now } });
      }
      await recordAudit(tx, { actorId: customer.userId, action: "aftersales.claim.opened", entityType: "claim", entityId: claim.id });
      await enqueueEvent(tx, {
        type: CLAIM_EVENTS.opened,
        aggregateType: "claim",
        aggregateId: claim.id,
        payload: { claimId: claim.id },
        dedupeKey: `${CLAIM_EVENTS.opened}:${claim.id}`,
      });
    });
  } catch (error) {
    await discard(stored);
    if (readConstraintViolation(error)?.constraint === "claims_one_open_per_order") throw new ConflictError(ONE_OPEN);
    throw error;
  }
  return { reference };
}

export type ClaimMessageInput = { channel?: ClaimChannel; body?: string; attachment?: Upload };

/**
 * A message on a claim. The customer writes to the team, the seller writes to
 * the team, the team writes to either or leaves an internal note. An answer
 * awaited from its author brings the claim back to review.
 */
export async function addClaimMessage(principal: Principal, claimReference: string, input: ClaimMessageInput, now: Date = new Date()): Promise<void> {
  let channel: ClaimChannel;
  if (principal.kind === "customer") {
    await assertVerifiedCustomer(principal);
    channel = "CUSTOMER";
  } else if (principal.kind === "seller") {
    assertActiveSeller(principal);
    channel = "SELLER";
  } else {
    assertAdministrator(principal);
    channel = input.channel ?? "INTERNAL";
  }
  const actorId = principal.userId;
  const errors: Errors = {};
  if (!["CUSTOMER", "SELLER", "INTERNAL"].includes(channel)) errors.channel = ["Choisissez à qui s’adresse le message."];
  const { body, format } = messageContent(input, errors);
  throwIfAny(errors);

  const stored = await storeUpload("claim-files", claimReference, input.attachment ?? null, format);
  try {
    await withTransaction(async (tx) => {
      const claim = await lockClaim(tx, claimReference);
      if (principal.kind === "customer" && claim.customerId !== actorId) throw new NotFoundError();
      if (principal.kind === "seller" && claim.order.sellerCompanyId !== principal.sellerCompanyId) throw new NotFoundError();
      if (claim.status === "CLOSED") throw new BusinessRuleError("Cette réclamation est close : elle ne reçoit plus de message.", "CLAIM_CLOSED");
      const attachmentFileId = await fileRow(tx, stored, actorId);
      const message = await tx.claimMessage.create({ data: { claimId: claim.id, channel, authorId: actorId, body, attachmentFileId, createdAt: now }, select: { id: true } });
      if (principal.kind !== "admin" && claim.status === "AWAITING_REPLY" && claim.awaitingParty === channel) {
        await moveClaim(tx, claim, "IN_REVIEW", { awaitingParty: null }, actorId, null);
      }
      await recordAudit(tx, { actorId, action: "aftersales.claim.message", entityType: "claim", entityId: claim.id, metadata: { channel } });
      if (channel !== "INTERNAL") {
        await enqueueEvent(tx, {
          type: CLAIM_EVENTS.message,
          aggregateType: "claim",
          aggregateId: claim.id,
          payload: { claimId: claim.id, messageId: message.id },
          dedupeKey: `${CLAIM_EVENTS.message}:${message.id}`,
        });
      }
    });
  } catch (error) {
    await discard(stored);
    throw error;
  }
}

/** The team takes a claim into review, or back into review. */
export async function startClaimReview(principal: Principal, claimReference: string): Promise<void> {
  assertAdministrator(principal);
  await withTransaction(async (tx) => {
    const claim = await lockClaim(tx, claimReference);
    if (claim.status === "IN_REVIEW") return;
    if (claim.status === "CLOSED") throw new ConflictError("Cette réclamation est close.");
    await moveClaim(tx, claim, "IN_REVIEW", { awaitingParty: null }, principal.userId, null);
  });
}

/** The team asks the customer or the seller a question; their answer brings the claim back to review. */
export async function askClaimReply(
  principal: Principal,
  claimReference: string,
  input: { party: string; body: string },
  now: Date = new Date(),
): Promise<void> {
  assertAdministrator(principal);
  const errors: Errors = {};
  const party = input.party === "CUSTOMER" || input.party === "SELLER" ? input.party : null;
  if (!party) errors.party = ["Choisissez à qui poser la question."];
  const body = requiredText(input.body, TEXT_MAX, "body", "Écrivez la question.", errors);
  throwIfAny(errors);

  await withTransaction(async (tx) => {
    const claim = await lockClaim(tx, claimReference);
    if (claim.status !== "OPEN" && claim.status !== "IN_REVIEW") throw new ConflictError(STALE);
    const message = await tx.claimMessage.create({ data: { claimId: claim.id, channel: party!, authorId: principal.userId, body, createdAt: now }, select: { id: true } });
    await moveClaim(tx, claim, "AWAITING_REPLY", { awaitingParty: party }, principal.userId, null);
    await enqueueEvent(tx, {
      type: CLAIM_EVENTS.message,
      aggregateType: "claim",
      aggregateId: claim.id,
      payload: { claimId: claim.id, messageId: message.id },
      dedupeKey: `${CLAIM_EVENTS.message}:${message.id}`,
    });
  });
}

/** The team proposes a resolution, told to the customer and the seller. */
export async function resolveClaim(principal: Principal, claimReference: string, input: { resolution: string }): Promise<void> {
  assertAdministrator(principal);
  const errors: Errors = {};
  const resolution = requiredText(input.resolution, TEXT_MAX, "resolution", "Décrivez la résolution proposée.", errors);
  throwIfAny(errors);
  await withTransaction(async (tx) => {
    const claim = await lockClaim(tx, claimReference);
    if (!IN_PROGRESS.includes(claim.status)) throw new ConflictError(STALE);
    await moveClaim(tx, claim, "RESOLVED", { resolution, awaitingParty: null }, principal.userId, null);
  });
}

/** The team closes a claim with a reason. A closed claim stays closed. */
export async function closeClaim(principal: Principal, claimReference: string, input: { reason: string }, now: Date = new Date()): Promise<void> {
  assertAdministrator(principal);
  const errors: Errors = {};
  const reason = requiredText(input.reason, TEXT_MAX, "reason", "Indiquez le motif de la clôture.", errors);
  throwIfAny(errors);
  await withTransaction(async (tx) => {
    const claim = await lockClaim(tx, claimReference);
    if (claim.status === "CLOSED") throw new ConflictError("Cette réclamation est déjà close.");
    await moveClaim(tx, claim, "CLOSED", { closureReason: reason, closedAt: now, closedById: principal.userId, awaitingParty: null }, principal.userId, reason);
  });
}

// ─── Reading ─────────────────────────────────────────────────

const LIST_SELECT = {
  reference: true,
  status: true,
  awaitingParty: true,
  reason: true,
  createdAt: true,
  updatedAt: true,
  order: { select: { reference: true, vehicleSnapshot: true, sellerSnapshot: true, customerSnapshot: true } },
} satisfies Prisma.ClaimSelect;

const MESSAGE_SELECT = {
  id: true,
  channel: true,
  body: true,
  attachmentFileId: true,
  createdAt: true,
  author: { select: { fullName: true, role: true } },
} satisfies Prisma.ClaimMessageSelect;

const DETAIL_SELECT = {
  id: true,
  reference: true,
  status: true,
  awaitingParty: true,
  reason: true,
  description: true,
  resolution: true,
  closureReason: true,
  closedAt: true,
  createdAt: true,
  order: {
    select: {
      id: true,
      reference: true,
      status: true,
      currencyCode: true,
      vehicleSnapshot: true,
      currency: { select: { minorUnitDigits: true } },
    },
  },
  refunds: { orderBy: { createdAt: "asc" }, select: { reference: true, amountMinor: true, status: true, executedAt: true, proofFileId: true } },
} satisfies Prisma.ClaimSelect;

/** What a party reads of a message: the team is named "the team", never by a person's name. */
function forParty(message: Prisma.ClaimMessageGetPayload<{ select: typeof MESSAGE_SELECT }>) {
  return { id: message.id, body: message.body, attachmentFileId: message.attachmentFileId, createdAt: message.createdAt, fromTeam: message.author.role === "ADMIN" };
}

export async function listOwnClaims(principal: Principal) {
  if (principal.kind !== "customer") throw new NotFoundError();
  return getDb().claim.findMany({ where: { customerId: principal.userId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 200, select: LIST_SELECT });
}

/** A claim as its customer reads it: their channel only, no internal note, nothing of the seller's exchanges. */
export async function getOwnClaim(principal: Principal, claimReference: string) {
  if (principal.kind !== "customer") throw new NotFoundError();
  validReference(claimReference);
  const claim = await getDb().claim.findFirst({
    where: { reference: claimReference, customerId: principal.userId },
    select: { ...DETAIL_SELECT, messages: { where: { channel: "CUSTOMER" }, orderBy: { createdAt: "asc" }, select: MESSAGE_SELECT } },
  });
  if (!claim) throw new NotFoundError();
  const { messages, ...rest } = claim;
  return { ...rest, awaitingYou: claim.status === "AWAITING_REPLY" && claim.awaitingParty === "CUSTOMER", messages: messages.map(forParty) };
}

export async function listSellerClaims(principal: Principal) {
  if (principal.kind !== "seller") throw new NotFoundError();
  return getDb().claim.findMany({
    where: { order: { sellerCompanyId: principal.sellerCompanyId } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 200,
    select: { reference: true, status: true, awaitingParty: true, reason: true, createdAt: true, updatedAt: true, order: { select: { reference: true, vehicleSnapshot: true } } },
  });
}

/**
 * A claim as the seller of the sale reads it (SAV-01): the reason, the
 * description, the state and the resolution, and their channel with the team.
 * Nothing of the customer's exchanges with the team, no internal note, no
 * refund, no contact of the customer.
 */
export async function getSellerClaim(principal: Principal, claimReference: string) {
  if (principal.kind !== "seller") throw new NotFoundError();
  validReference(claimReference);
  const claim = await getDb().claim.findFirst({
    where: { reference: claimReference, order: { sellerCompanyId: principal.sellerCompanyId } },
    select: {
      reference: true,
      status: true,
      awaitingParty: true,
      reason: true,
      description: true,
      resolution: true,
      closureReason: true,
      closedAt: true,
      createdAt: true,
      order: { select: { reference: true, vehicleSnapshot: true } },
      messages: { where: { channel: "SELLER" }, orderBy: { createdAt: "asc" }, select: MESSAGE_SELECT },
    },
  });
  if (!claim) throw new NotFoundError();
  const { messages, ...rest } = claim;
  return { ...rest, awaitingYou: claim.status === "AWAITING_REPLY" && claim.awaitingParty === "SELLER", messages: messages.map(forParty) };
}

export async function listClaims(principal: Principal, filters: { status?: ClaimStatus } = {}) {
  assertAdministrator(principal);
  return getDb().claim.findMany({ where: { status: filters.status }, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], take: 200, select: LIST_SELECT });
}

export async function countOpenClaims(principal: Principal): Promise<number> {
  assertAdministrator(principal);
  return getDb().claim.count({ where: { status: { in: IN_PROGRESS } } });
}

/** A claim for the team: every channel, the history, the order and its refunds. */
export async function getClaimForAdmin(principal: Principal, claimReference: string) {
  assertAdministrator(principal);
  validReference(claimReference);
  const claim = await getDb().claim.findUnique({
    where: { reference: claimReference },
    select: {
      ...DETAIL_SELECT,
      order: {
        select: {
          ...DETAIL_SELECT.order.select,
          sellerCompanyId: true,
          sellerSnapshot: true,
          customerSnapshot: true,
          payments: {
            where: { status: "CONFIRMED" },
            select: { reference: true, amountMinor: true, refunds: { orderBy: { createdAt: "asc" }, select: { reference: true, amountMinor: true, status: true } } },
          },
        },
      },
      closedBy: { select: { fullName: true } },
      messages: { orderBy: { createdAt: "asc" }, select: MESSAGE_SELECT },
    },
  });
  if (!claim) throw new NotFoundError();
  const history = await getDb().statusTransition.findMany({
    where: { entityType: "CLAIM", entityId: claim.id },
    orderBy: { createdAt: "asc" },
    select: { fromStatus: true, toStatus: true, reason: true, createdAt: true, actor: { select: { fullName: true } } },
  });
  return { ...claim, history };
}
