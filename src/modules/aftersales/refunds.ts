import { recordAudit } from "@/core/audit/audit-log";
import { getDb } from "@/core/db/client";
import { readConstraintViolation } from "@/core/db/constraint-violation";
import { type DbTransaction, withTransaction } from "@/core/db/transaction";
import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from "@/core/errors/app-error";
import { enqueueEvent } from "@/core/events/outbox";
import { parseDecimalAmount } from "@/core/money/money";
import { generatePublicReference } from "@/core/references/public-reference";
import type { Prisma, RefundStatus } from "@/generated/prisma/client";
import { isSalePaidOut, recordRefundShare } from "@/modules/finance";
import { type Principal, assertAdministrator } from "@/modules/identity";
import { type Errors, TEXT_MAX, type Upload, checkUpload, discard, fileRow, requiredText, storeUpload, throwIfAny, validReference } from "./files";

/**
 * Refunds (lot 19, decision BD-06 of 6 December 2026).
 *
 * - A refund is not a cancellation: cancelling an order moves no money, and a
 *   refund does not cancel anything. The team requests a refund on an order
 *   it was paid for, after a cancellation or a claim.
 * - Four distinct steps (SAV-03): requested, in review, approved, executed;
 *   until its execution a refund may be refused or withdrawn. "Refunded" is
 *   shown only once executed (SAV-06).
 * - A refund comes out of the confirmed payment of the order, in its currency,
 *   partial or total; the refunds of a payment never exceed it (SAV-04). The
 *   database settles two requests at the same moment.
 * - The money goes back by mobile money outside the site (BD-03): execution
 *   records the reference of the transfer, the amount sent, which must be the
 *   amount approved, and its proof (SAV-05). The amount is what the customer
 *   receives; operator fees stay outside the software (BD-06).
 * - A transfer that failed is recorded; the refund stays approved for another
 *   attempt or is withdrawn. A transfer whose outcome is unknown is not
 *   recorded until it is known. Recording the same execution again changes
 *   nothing; another transfer for an executed refund is refused (SAV-07).
 * - Execution writes the seller's share, prorata (finance). If the sale was
 *   already paid to the seller, that share is deducted from the next payouts
 *   and the team is alerted; nothing is taken from the seller automatically.
 */

export const REFUND_EVENTS = {
  executed: "aftersales.refund.executed",
} as const;

export const NOTIFICATION_REFUND_AFTER_PAYOUT = "aftersales.refund.after_payout";

const IN_PROGRESS: RefundStatus[] = ["REQUESTED", "IN_REVIEW", "APPROVED"];
const REFERENCE_TEXT = /^[A-Za-z0-9][A-Za-z0-9._/-]{2,79}$/;
const STALE = "Ce remboursement a changé entre-temps. Rechargez la page.";

function parseAmount(text: string, currency: { code: string; minorUnitDigits: number }, errors: Errors): bigint {
  try {
    const { amountMinor } = parseDecimalAmount(text, currency);
    if (amountMinor <= 0n) errors.amount = ["Indiquez un montant positif."];
    return amountMinor;
  } catch (error) {
    errors.amount = [error instanceof ValidationError ? error.message : "Montant invalide."];
    return 0n;
  }
}

/** What remains refundable of a payment: received, minus every refund not refused. */
function refundableOf(payment: { amountMinor: bigint; refunds: { status: RefundStatus; amountMinor: bigint }[] }): bigint {
  return payment.amountMinor - payment.refunds.filter((refund) => refund.status !== "REJECTED").reduce((sum, refund) => sum + refund.amountMinor, 0n);
}

async function lockRefund(tx: DbTransaction, reference: string) {
  validReference(reference);
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM refunds WHERE reference = ${reference} FOR UPDATE`;
  const id = rows[0]?.id;
  if (!id) throw new NotFoundError();
  return tx.refund.findUniqueOrThrow({
    where: { id },
    select: { id: true, reference: true, status: true, orderId: true, amountMinor: true, executionReference: true },
  });
}

type LockedRefund = Awaited<ReturnType<typeof lockRefund>>;

async function moveRefund(
  tx: DbTransaction,
  refund: LockedRefund,
  from: RefundStatus[],
  to: RefundStatus,
  data: Prisma.RefundUncheckedUpdateManyInput,
  actorId: string,
  reason: string | null,
): Promise<void> {
  if (!from.includes(refund.status)) throw new ConflictError(STALE);
  const moved = await tx.refund.updateMany({ where: { id: refund.id, status: refund.status }, data: { ...data, status: to } });
  if (moved.count !== 1) throw new ConflictError(STALE);
  await tx.statusTransition.create({ data: { entityType: "REFUND", entityId: refund.id, fromStatus: refund.status, toStatus: to, actorId, reason } });
  await recordAudit(tx, { actorId, action: `aftersales.refund.${to.toLowerCase()}`, entityType: "refund", entityId: refund.id, reason: reason ?? undefined });
}

// ─── Writing ─────────────────────────────────────────────────

export type RefundRequestInput = { amount: string; reason: string; claimReference?: string; idempotencyKey?: string };

/**
 * The team requests a refund on an order it was paid for. Sending the same
 * form twice (same key) gives back the first request.
 */
export async function requestRefund(principal: Principal, orderReference: string, input: RefundRequestInput): Promise<{ reference: string }> {
  assertAdministrator(principal);
  validReference(orderReference);
  const idempotencyKey = input.idempotencyKey?.trim() || null;
  if (idempotencyKey) {
    const replay = await getDb().refund.findUnique({ where: { idempotencyKey }, select: { reference: true } });
    if (replay) return replay;
  }
  const order = await getDb().order.findUnique({
    where: { reference: orderReference },
    select: { id: true, currency: { select: { code: true, minorUnitDigits: true } } },
  });
  if (!order) throw new NotFoundError();
  const errors: Errors = {};
  const amountMinor = parseAmount(input.amount, order.currency, errors);
  const reason = requiredText(input.reason, TEXT_MAX, "reason", "Indiquez le motif du remboursement.", errors);
  throwIfAny(errors);

  const reference = generatePublicReference("refund");
  try {
    await withTransaction(async (tx) => {
      // The lock of the order: a cancellation and a request do not cross.
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${order.id}::uuid FOR UPDATE`;
      const payment = await tx.payment.findFirst({
        where: { orderId: order.id, status: "CONFIRMED" },
        select: { id: true, amountMinor: true, currencyCode: true, refunds: { select: { status: true, amountMinor: true } } },
      });
      if (!payment) throw new BusinessRuleError("Aucun paiement confirmé sur cette commande : il n’y a rien à rembourser.", "NOTHING_RECEIVED");
      const refundable = refundableOf(payment);
      if (amountMinor > refundable) {
        throw new ValidationError(undefined, { amount: [refundable > 0n ? "Ce montant dépasse ce qui reste remboursable sur ce paiement." : "Ce paiement est déjà entièrement remboursé ou en cours de remboursement."] });
      }
      let claimId: string | null = null;
      const claimReference = input.claimReference?.trim();
      if (claimReference) {
        const claim = await tx.claim.findFirst({ where: { reference: claimReference, orderId: order.id }, select: { id: true } });
        if (!claim) throw new ValidationError(undefined, { claimReference: ["Cette réclamation ne porte pas sur cette commande."] });
        claimId = claim.id;
      }
      const refund = await tx.refund.create({
        data: { reference, paymentId: payment.id, orderId: order.id, currencyCode: payment.currencyCode, amountMinor, reason, claimId, idempotencyKey, requestedById: principal.userId },
        select: { id: true },
      });
      await tx.statusTransition.create({ data: { entityType: "REFUND", entityId: refund.id, fromStatus: null, toStatus: "REQUESTED", actorId: principal.userId, reason } });
      await recordAudit(tx, { actorId: principal.userId, action: "aftersales.refund.requested", entityType: "refund", entityId: refund.id, metadata: { amountMinor: amountMinor.toString() } });
    });
  } catch (error) {
    const constraint = readConstraintViolation(error)?.constraint;
    if (constraint === "refunds_within_payment") throw new ValidationError(undefined, { amount: ["Ce montant dépasse ce qui reste remboursable sur ce paiement."] });
    if (constraint === "refunds_idempotency_key_key" && idempotencyKey) {
      const replay = await getDb().refund.findUnique({ where: { idempotencyKey }, select: { reference: true } });
      if (replay) return replay;
    }
    throw error;
  }
  return { reference };
}

/** The team takes a request into review. */
export async function reviewRefund(principal: Principal, reference: string): Promise<void> {
  assertAdministrator(principal);
  await withTransaction(async (tx) => {
    const refund = await lockRefund(tx, reference);
    await moveRefund(tx, refund, ["REQUESTED"], "IN_REVIEW", {}, principal.userId, null);
  });
}

/** An administrator approves the refund: who and when are kept. Approving is not paying. */
export async function approveRefund(principal: Principal, reference: string, now: Date = new Date()): Promise<void> {
  assertAdministrator(principal);
  await withTransaction(async (tx) => {
    const refund = await lockRefund(tx, reference);
    await moveRefund(tx, refund, ["IN_REVIEW"], "APPROVED", { approvedAt: now, approvedById: principal.userId }, principal.userId, null);
  });
}

/** Refuses a request, or withdraws an approved refund that was not executed; its amount is refundable again. */
export async function rejectRefund(principal: Principal, reference: string, input: { reason: string }): Promise<void> {
  assertAdministrator(principal);
  const errors: Errors = {};
  const reason = requiredText(input.reason, TEXT_MAX, "reason", "Indiquez le motif du refus.", errors);
  throwIfAny(errors);
  await withTransaction(async (tx) => {
    const refund = await lockRefund(tx, reference);
    await moveRefund(tx, refund, ["REQUESTED", "IN_REVIEW", "APPROVED"], "REJECTED", {}, principal.userId, reason);
  });
}

/** A transfer that failed: recorded with its reason; the refund stays approved for another attempt. */
export async function recordRefundFailure(principal: Principal, reference: string, input: { reason: string }): Promise<void> {
  assertAdministrator(principal);
  const errors: Errors = {};
  const reason = requiredText(input.reason, TEXT_MAX, "reason", "Indiquez ce qui a échoué.", errors);
  throwIfAny(errors);
  await withTransaction(async (tx) => {
    const refund = await lockRefund(tx, reference);
    if (refund.status !== "APPROVED") throw new ConflictError(STALE);
    await recordAudit(tx, { actorId: principal.userId, action: "aftersales.refund.execution_failed", entityType: "refund", entityId: refund.id, reason });
  });
}

export type RefundExecutionInput = { executionReference: string; amount: string; proof: Upload };

/**
 * Records the transfer that returned the money: its reference, the amount
 * sent (the amount approved) and its proof. The refund becomes executed and
 * the seller's share is written. Recording the same transfer again changes
 * nothing; another transfer for the same refund is refused.
 */
export async function executeRefund(principal: Principal, reference: string, input: RefundExecutionInput, now: Date = new Date()): Promise<void> {
  assertAdministrator(principal);
  validReference(reference);
  const actorId = principal.userId;
  const found = await getDb().refund.findUnique({
    where: { reference },
    select: { status: true, executionReference: true, payment: { select: { order: { select: { currency: { select: { code: true, minorUnitDigits: true } } } } } } },
  });
  if (!found) throw new NotFoundError();
  const executionReference = input.executionReference.trim();
  // Sending the recorded execution again: nothing to do (SAV-07).
  if (found.status === "EXECUTED" && found.executionReference === executionReference) return;
  const errors: Errors = {};
  if (!REFERENCE_TEXT.test(executionReference)) errors.executionReference = ["Indiquez la référence du transfert (3 à 80 lettres, chiffres, point, tiret ou barre oblique)."];
  const amountMinor = parseAmount(input.amount, found.payment.order.currency, errors);
  const format = checkUpload(input.proof, "proof", errors);
  if (!format && !errors.proof) errors.proof = ["Joignez la preuve du transfert."];
  throwIfAny(errors);

  const stored = await storeUpload("refund-proofs", reference, input.proof, format);
  try {
    await withTransaction(async (tx) => {
      const refund = await lockRefund(tx, reference);
      if (refund.status === "EXECUTED") throw new ConflictError("Ce remboursement est déjà exécuté, avec un autre transfert.");
      if (refund.status !== "APPROVED") throw new ConflictError("Seul un remboursement approuvé s’exécute.");
      if (amountMinor !== refund.amountMinor) {
        throw new ValidationError(undefined, { amount: ["Le montant envoyé doit être égal au montant approuvé. Sinon, enregistrez un échec, retirez ce remboursement et demandez-en un nouveau."] });
      }
      const proofFileId = await fileRow(tx, stored, actorId);
      await moveRefund(tx, refund, ["APPROVED"], "EXECUTED", { executedAt: now, executedById: actorId, executionReference, proofFileId }, actorId, null);
      const share = await recordRefundShare(tx, refund.id, now);
      const sellerPaidOut = await isSalePaidOut(tx, refund.orderId);
      await enqueueEvent(tx, {
        type: REFUND_EVENTS.executed,
        aggregateType: "refund",
        aggregateId: refund.id,
        payload: { refundId: refund.id, sellerPaidOut, sellerShareMinor: share ? share.amountMinor.toString() : "0" },
        dedupeKey: `${REFUND_EVENTS.executed}:${refund.id}`,
      });
    });
  } catch (error) {
    await discard(stored);
    if (readConstraintViolation(error)?.constraint === "refunds_execution_reference_key") {
      throw new ValidationError(undefined, { executionReference: ["Cette référence de transfert est déjà enregistrée pour un autre remboursement."] });
    }
    throw error;
  }
}

// ─── Reading ─────────────────────────────────────────────────

const LIST_SELECT = {
  reference: true,
  status: true,
  amountMinor: true,
  currencyCode: true,
  createdAt: true,
  executedAt: true,
  payment: { select: { order: { select: { reference: true, status: true, customerSnapshot: true, currency: { select: { minorUnitDigits: true } } } } } },
  claim: { select: { reference: true } },
} satisfies Prisma.RefundSelect;

export async function listRefunds(principal: Principal, filters: { status?: RefundStatus } = {}) {
  assertAdministrator(principal);
  return getDb().refund.findMany({ where: { status: filters.status }, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], take: 200, select: LIST_SELECT });
}

export async function countRefundsInProgress(principal: Principal): Promise<number> {
  assertAdministrator(principal);
  return getDb().refund.count({ where: { status: { in: IN_PROGRESS } } });
}

/** One refund for the team: its steps, its payment, its execution and the seller's share. */
export async function getRefund(principal: Principal, reference: string) {
  assertAdministrator(principal);
  validReference(reference);
  const db = getDb();
  const refund = await db.refund.findUnique({
    where: { reference },
    select: {
      id: true,
      reference: true,
      status: true,
      amountMinor: true,
      currencyCode: true,
      reason: true,
      createdAt: true,
      approvedAt: true,
      executedAt: true,
      executionReference: true,
      proofFileId: true,
      requestedBy: { select: { fullName: true } },
      approvedBy: { select: { fullName: true } },
      executedBy: { select: { fullName: true } },
      claim: { select: { reference: true } },
      payment: {
        select: {
          reference: true,
          amountMinor: true,
          externalReference: true,
          refunds: { select: { status: true, amountMinor: true } },
          order: { select: { id: true, reference: true, status: true, sellerCompanyId: true, customerSnapshot: true, sellerSnapshot: true, currency: { select: { minorUnitDigits: true } } } },
        },
      },
      ledgerEntries: { select: { amountMinor: true, createdAt: true } },
    },
  });
  if (!refund) throw new NotFoundError();
  const [history, failures, sellerPaidOut] = await Promise.all([
    db.statusTransition.findMany({
      where: { entityType: "REFUND", entityId: refund.id },
      orderBy: { createdAt: "asc" },
      select: { fromStatus: true, toStatus: true, reason: true, createdAt: true, actor: { select: { fullName: true } } },
    }),
    db.auditLog.findMany({
      where: { entityType: "refund", entityId: refund.id, action: "aftersales.refund.execution_failed" },
      orderBy: { createdAt: "asc" },
      select: { reason: true, createdAt: true, actor: { select: { fullName: true } } },
    }),
    isSalePaidOut(db, refund.payment.order.id),
  ]);
  const { payment, ...rest } = refund;
  return {
    ...rest,
    order: payment.order,
    payment: { reference: payment.reference, amountMinor: payment.amountMinor, externalReference: payment.externalReference, refundableMinor: refundableOf(payment) },
    history,
    failures,
    sellerPaidOut,
  };
}
