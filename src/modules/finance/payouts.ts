import { randomUUID } from "node:crypto";
import { recordAudit } from "@/core/audit/audit-log";
import { getEnv } from "@/core/config/env";
import { getDb } from "@/core/db/client";
import { readConstraintViolation } from "@/core/db/constraint-violation";
import { type DbTransaction, withTransaction } from "@/core/db/transaction";
import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from "@/core/errors/app-error";
import { enqueueEvent } from "@/core/events/outbox";
import { parseDecimalAmount } from "@/core/money/money";
import { PUBLIC_REFERENCE_PATTERN, generatePublicReference } from "@/core/references/public-reference";
import { createObjectStorage } from "@/core/storage";
import { type ProofFormat, checkProofFile } from "@/core/storage/proof-file";
import type { ClaimStatus, PayoutStatus, RefundStatus } from "@/generated/prisma/client";
import { type Principal, assertAdministrator, assertCan } from "@/modules/identity";

/**
 * Payouts to sellers (lot 17, decision BD-02 of 5 December 2026).
 *
 * When a sum is payable: the lines of a sale (the sale, its commission and
 * the seller's share of its refunds) become eligible together once its
 * delivery is delivered (lot 18), no claim of that order is still open (any
 * claim not resolved nor closed blocks) and no refund of it is in progress
 * (lot 19). A cancelled sale is settled once every sum received is refunded:
 * its lines then cancel each other out. Other sums owed BY the seller and
 * lines about no order are deducted at once: a refund executed after a payout
 * lowers the next payouts (BD-06), nothing is taken from the seller
 * automatically.
 *
 * The cycle of a payout, for one seller and one currency: prepared (ELIGIBLE),
 * held for review, approved, in progress, executed or failed; a payout not yet
 * approved may be withdrawn (NOT_ELIGIBLE). One administrator may do every
 * step; each step is traced with its author. Approval fixes the lines and
 * needs validated payout details; execution needs the transfer reference,
 * the amount read on the proof and the proof. A failed payout releases its
 * lines for a new payout. The lock on the seller row and the unique live
 * allocation of a line keep two payouts from taking the same sums.
 */

const OPEN_CLAIMS: ClaimStatus[] = ["OPEN", "IN_REVIEW", "AWAITING_REPLY"];
const REFUNDS_IN_PROGRESS: RefundStatus[] = ["REQUESTED", "IN_REVIEW", "APPROVED"];
const REFERENCE_TEXT = /^[A-Za-z0-9][A-Za-z0-9._/-]{2,79}$/;

export const PAYOUT_EVENTS = {
  executed: "finance.payout.executed",
  failed: "finance.payout.failed",
} as const;

export type LineState = "eligible" | "awaiting_delivery" | "open_claim" | "refund_in_progress" | "cancelled";

const OPEN_LINE_SELECT = {
  id: true,
  entryType: true,
  amountMinor: true,
  currencyCode: true,
  description: true,
  createdAt: true,
  order: {
    select: {
      reference: true,
      status: true,
      delivery: { select: { status: true, deliveredAt: true } },
      claims: { where: { status: { in: OPEN_CLAIMS } }, select: { id: true } },
      payments: { where: { status: "CONFIRMED" }, select: { amountMinor: true, refunds: { select: { status: true, amountMinor: true } } } },
    },
  },
} as const;

type OpenLine = {
  entryType: string;
  amountMinor: bigint;
  order: {
    status: string;
    delivery: { status: string } | null;
    claims: { id: string }[];
    payments: { amountMinor: bigint; refunds: { status: string; amountMinor: bigint }[] }[];
  } | null;
};

/**
 * Whether a line not yet in a payout may be paid now, and if not, why. A sale,
 * its commission and its refunds wait together for the delivery, the end of
 * the claims and of the refunds in progress; any other sum the seller owes is
 * deducted at once (BD-02).
 */
export function lineState(line: OpenLine): LineState {
  const followsSale = line.entryType === "SALE" || line.entryType === "COMMISSION" || line.entryType === "REFUND";
  if (!line.order || (!followsSale && line.amountMinor < 0n)) return "eligible";
  const refunds = line.order.payments.flatMap((payment) => payment.refunds);
  if (refunds.some((refund) => REFUNDS_IN_PROGRESS.includes(refund.status as RefundStatus))) return "refund_in_progress";
  if (line.order.claims.length > 0) return "open_claim";
  if (line.order.status === "CANCELLED") {
    const received = line.order.payments.reduce((sum, payment) => sum + payment.amountMinor, 0n);
    const refunded = refunds.filter((refund) => refund.status === "EXECUTED").reduce((sum, refund) => sum + refund.amountMinor, 0n);
    return refunded >= received ? "eligible" : "cancelled";
  }
  return line.order.delivery?.status === "DELIVERED" ? "eligible" : "awaiting_delivery";
}

/** The lines of a seller in one currency (or all) that no live payout holds. */
async function openLines(tx: DbTransaction, sellerCompanyId: string, currencyCode?: string) {
  return tx.sellerLedgerEntry.findMany({
    where: { sellerCompanyId, currencyCode, allocations: { none: { releasedAt: null } } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: OPEN_LINE_SELECT,
  });
}

function validReference(reference: string): void {
  if (!PUBLIC_REFERENCE_PATTERN.test(reference)) throw new NotFoundError();
}

async function lockSeller(tx: DbTransaction, sellerCompanyId: string): Promise<void> {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM seller_companies WHERE id = ${sellerCompanyId}::uuid FOR UPDATE`;
  if (rows.length === 0) throw new NotFoundError();
}

async function currencyDigits(): Promise<Map<string, number>> {
  const rows = await getDb().currency.findMany({ select: { code: true, minorUnitDigits: true } });
  return new Map(rows.map((row) => [row.code, row.minorUnitDigits]));
}

type Statement = {
  currencyCode: string;
  minorUnitDigits: number;
  /** Positive lines waiting for their delivery or the end of a claim. */
  notEligibleMinor: bigint;
  /** Lines payable now, net of what the seller owes, not yet in a payout. */
  eligibleMinor: bigint;
  /** Lines taken by a payout not yet executed. */
  inPayoutMinor: bigint;
  /** Lines paid by an executed payout. */
  paidMinor: bigint;
};

export type SellerStatement = Statement & { sellerCompanyId: string };

/** Where each sum stands, by seller and currency: one seller, or every seller with lines. */
async function statementsOf(sellerCompanyId?: string): Promise<SellerStatement[]> {
  const db = getDb();
  const [open, allocated, digits] = await Promise.all([
    db.sellerLedgerEntry.findMany({
      where: { sellerCompanyId, allocations: { none: { releasedAt: null } } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { ...OPEN_LINE_SELECT, sellerCompanyId: true },
    }),
    db.payoutAllocation.findMany({
      where: { sellerCompanyId, releasedAt: null },
      select: { sellerCompanyId: true, currencyCode: true, payout: { select: { status: true } }, ledgerEntry: { select: { amountMinor: true } } },
    }),
    currencyDigits(),
  ]);
  const rows = new Map<string, SellerStatement>();
  const entry = (seller: string, currencyCode: string) => {
    const key = `${seller}|${currencyCode}`;
    const found = rows.get(key) ?? {
      sellerCompanyId: seller,
      currencyCode,
      minorUnitDigits: digits.get(currencyCode) ?? 0,
      notEligibleMinor: 0n,
      eligibleMinor: 0n,
      inPayoutMinor: 0n,
      paidMinor: 0n,
    };
    rows.set(key, found);
    return found;
  };
  for (const line of open) {
    const row = entry(line.sellerCompanyId, line.currencyCode);
    if (lineState(line) === "eligible") row.eligibleMinor += line.amountMinor;
    else row.notEligibleMinor += line.amountMinor;
  }
  for (const allocation of allocated) {
    const row = entry(allocation.sellerCompanyId, allocation.currencyCode);
    if (allocation.payout.status === "EXECUTED") row.paidMinor += allocation.ledgerEntry.amountMinor;
    else row.inPayoutMinor += allocation.ledgerEntry.amountMinor;
  }
  return [...rows.values()].sort((left, right) => left.sellerCompanyId.localeCompare(right.sellerCompanyId) || left.currencyCode.localeCompare(right.currencyCode));
}

/** Where each sum of a seller stands, by currency. */
async function statementOf(sellerCompanyId: string): Promise<Statement[]> {
  return (await statementsOf(sellerCompanyId)).map((row): Statement => ({
    currencyCode: row.currencyCode,
    minorUnitDigits: row.minorUnitDigits,
    notEligibleMinor: row.notEligibleMinor,
    eligibleMinor: row.eligibleMinor,
    inPayoutMinor: row.inPayoutMinor,
    paidMinor: row.paidMinor,
  }));
}

/**
 * Where the sums stand now, by seller and currency (lot 22): not yet payable,
 * payable now net of what the seller owes (negative: the seller owes the
 * platform), in a payout not yet executed, paid. The team reads every seller,
 * or one; a seller, only their own, whatever is asked.
 */
export async function getSellerStatements(principal: Principal, sellerCompanyId?: string): Promise<SellerStatement[]> {
  if (principal.kind === "seller") {
    assertCan("viewSellerResource", principal, principal.sellerCompanyId);
    return statementsOf(principal.sellerCompanyId);
  }
  assertAdministrator(principal);
  return statementsOf(sellerCompanyId);
}

const PAYOUT_LIST_SELECT = {
  reference: true,
  status: true,
  currencyCode: true,
  createdAt: true,
  approvedAt: true,
  executedAt: true,
  executedAmountMinor: true,
  sellerCompany: { select: { id: true, legalName: true, tradeName: true } },
  currency: { select: { minorUnitDigits: true } },
  allocations: { where: { releasedAt: null }, select: { ledgerEntry: { select: { amountMinor: true } } } },
} as const;

function presentListed<T extends { allocations: { ledgerEntry: { amountMinor: bigint } }[] }>(payout: T) {
  const { allocations, ...rest } = payout;
  return { ...rest, amountMinor: allocations.reduce((sum, allocation) => sum + allocation.ledgerEntry.amountMinor, 0n), lineCount: allocations.length };
}

/** The team's view: what each seller may be paid now, by currency, and the payouts. */
export async function getPayoutsOverview(principal: Principal, filters: { status?: PayoutStatus } = {}) {
  assertAdministrator(principal);
  const db = getDb();
  const sellerIds = await db.sellerLedgerEntry.findMany({ distinct: ["sellerCompanyId"], select: { sellerCompanyId: true } });
  const [companies, payouts] = await Promise.all([
    db.sellerCompany.findMany({
      where: { id: { in: sellerIds.map((row) => row.sellerCompanyId) } },
      select: { id: true, legalName: true, tradeName: true, payoutDetails: { where: { status: "VALIDATED" }, select: { id: true } } },
    }),
    db.payout.findMany({ where: { status: filters.status }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 200, select: PAYOUT_LIST_SELECT }),
  ]);
  const sellers = [];
  for (const company of companies) {
    for (const row of await statementOf(company.id)) {
      sellers.push({ sellerCompanyId: company.id, name: company.tradeName || company.legalName, hasValidatedDetails: company.payoutDetails.length > 0, ...row });
    }
  }
  sellers.sort((left, right) => left.name.localeCompare(right.name) || left.currencyCode.localeCompare(right.currencyCode));
  return { sellers, payouts: payouts.map(presentListed) };
}

/** The seller's statement: sums by state and currency, the lines not yet paid, and their payouts. */
export async function getSellerPayouts(principal: Principal) {
  if (principal.kind !== "seller") throw new NotFoundError();
  assertCan("viewSellerResource", principal, principal.sellerCompanyId);
  const db = getDb();
  const [statement, open, payouts, digits] = await Promise.all([
    statementOf(principal.sellerCompanyId),
    openLines(db, principal.sellerCompanyId),
    db.payout.findMany({
      where: { sellerCompanyId: principal.sellerCompanyId, status: { not: "NOT_ELIGIBLE" } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 200,
      select: PAYOUT_LIST_SELECT,
    }),
    currencyDigits(),
  ]);
  return {
    statement,
    openLines: open.map((line) => ({
      id: line.id,
      entryType: line.entryType,
      amountMinor: line.amountMinor,
      currencyCode: line.currencyCode,
      description: line.description,
      createdAt: line.createdAt,
      orderReference: line.order?.reference ?? null,
      state: lineState(line),
    })),
    payouts: payouts.map(presentListed),
    minorUnitDigits: Object.fromEntries(digits) as Record<string, number>,
  };
}

const PAYOUT_DETAIL_SELECT = {
  id: true,
  reference: true,
  status: true,
  sellerCompanyId: true,
  currencyCode: true,
  createdAt: true,
  approvedAt: true,
  executedAt: true,
  executionReference: true,
  executedAmountMinor: true,
  proofFileId: true,
  currency: { select: { minorUnitDigits: true } },
  sellerCompany: { select: { id: true, legalName: true, tradeName: true, payoutDetails: { where: { status: "VALIDATED" }, select: { id: true } } } },
  payoutDetails: { select: { accountHolderName: true, institutionName: true, accountIdentifier: true } },
  approvedBy: { select: { fullName: true } },
  executedBy: { select: { fullName: true } },
  allocations: {
    orderBy: { createdAt: "asc" },
    select: {
      releasedAt: true,
      releaseReason: true,
      ledgerEntry: { select: { id: true, entryType: true, amountMinor: true, description: true, createdAt: true, order: { select: { reference: true } } } },
    },
  },
} as const;

/** One payout: its lines, total, beneficiary, proof and history. The team reads any; a seller, their own. */
export async function getPayout(principal: Principal, reference: string) {
  validReference(reference);
  const payout = await getDb().payout.findUnique({ where: { reference }, select: PAYOUT_DETAIL_SELECT });
  if (!payout) throw new NotFoundError();
  assertCan("viewSellerResource", principal, payout.sellerCompanyId);
  const history = await getDb().statusTransition.findMany({
    where: { entityType: "PAYOUT", entityId: payout.id },
    orderBy: { createdAt: "asc" },
    select: { toStatus: true, reason: true, createdAt: true, actor: { select: { fullName: true } } },
  });
  const live = payout.allocations.filter((allocation) => !allocation.releasedAt);
  const lines = (live.length > 0 || payout.status === "EXECUTED" ? live : payout.allocations).map((allocation) => ({
    id: allocation.ledgerEntry.id,
    entryType: allocation.ledgerEntry.entryType,
    amountMinor: allocation.ledgerEntry.amountMinor,
    currencyCode: payout.currencyCode,
    description: allocation.ledgerEntry.description,
    createdAt: allocation.ledgerEntry.createdAt,
    orderReference: allocation.ledgerEntry.order?.reference ?? null,
    releaseReason: allocation.releaseReason,
  }));
  const { allocations, sellerCompany: { payoutDetails: validated, ...sellerCompany }, ...rest } = payout;
  void allocations;
  return { ...rest, sellerCompany, hasValidatedDetails: validated.length > 0, amountMinor: lines.reduce((sum, line) => sum + line.amountMinor, 0n), lines, history };
}

async function transition(tx: DbTransaction, payoutId: string, fromStatus: PayoutStatus, toStatus: PayoutStatus, actorId: string, reason?: string) {
  await tx.statusTransition.create({ data: { entityType: "PAYOUT", entityId: payoutId, fromStatus, toStatus, actorId, reason } });
}

/** Moves a payout from one of the expected states, or fails if someone else moved it first. */
async function move(tx: DbTransaction, reference: string, from: PayoutStatus[], data: Record<string, unknown> & { status: PayoutStatus }) {
  validReference(reference);
  const payout = await tx.payout.findUnique({ where: { reference }, select: { id: true, status: true, sellerCompanyId: true, currencyCode: true } });
  if (!payout) throw new NotFoundError();
  if (!from.includes(payout.status)) throw new ConflictError("Ce reversement a déjà changé d’état. Rechargez la page.");
  const moved = await tx.payout.updateMany({ where: { id: payout.id, status: payout.status }, data });
  if (moved.count !== 1) throw new ConflictError("Ce reversement a déjà changé d’état. Rechargez la page.");
  return payout;
}

function requiredReason(text: string): string {
  const reason = text.trim();
  if (!reason) throw new ValidationError(undefined, { reason: ["Indiquez le motif."] });
  if (reason.length > 2000) throw new ValidationError(undefined, { reason: ["Le texte ne peut pas dépasser 2000 caractères."] });
  return reason;
}

/**
 * The team prepares a payout for a seller in one currency: every line payable
 * now and held by no other payout. Refused when nothing positive is payable.
 */
export async function preparePayout(principal: Principal, sellerCompanyId: string, currencyCode: string, now: Date = new Date()): Promise<{ reference: string }> {
  assertAdministrator(principal);
  const actorId = principal.userId;
  return withTransaction(async (tx) => {
    // Serialises the payouts of a seller: two preparations never take the same lines.
    await lockSeller(tx, sellerCompanyId);
    const lines = (await openLines(tx, sellerCompanyId, currencyCode)).filter((line) => lineState(line) === "eligible");
    const total = lines.reduce((sum, line) => sum + line.amountMinor, 0n);
    if (lines.length === 0 || total <= 0n) {
      throw new BusinessRuleError("Rien n’est à reverser à ce vendeur dans cette devise : aucune somme éligible, ou ce qu’il doit dépasse ce qui lui revient.", "NOTHING_TO_PAY");
    }
    const payout = await tx.payout.create({
      data: { reference: generatePublicReference("payout"), sellerCompanyId, currencyCode, status: "ELIGIBLE", createdAt: now },
      select: { id: true, reference: true },
    });
    await tx.payoutAllocation.createMany({ data: lines.map((line) => ({ payoutId: payout.id, ledgerEntryId: line.id, sellerCompanyId, currencyCode })) });
    await tx.statusTransition.create({ data: { entityType: "PAYOUT", entityId: payout.id, toStatus: "ELIGIBLE", actorId } });
    await recordAudit(tx, { actorId, action: "finance.payout.prepared", entityType: "payout", entityId: payout.id, metadata: { amountMinor: total.toString(), lines: lines.length } });
    return { reference: payout.reference };
  });
}

/** Lines of a payout that stopped being payable since it was prepared (a claim opened, for instance). */
async function staleLines(tx: DbTransaction, payoutId: string): Promise<number> {
  const allocations = await tx.payoutAllocation.findMany({
    where: { payoutId, releasedAt: null },
    select: { ledgerEntry: { select: { entryType: true, amountMinor: true, order: { select: OPEN_LINE_SELECT.order.select } } } },
  });
  return allocations.filter((allocation) => lineState(allocation.ledgerEntry) !== "eligible").length;
}

/** Puts a prepared payout on hold, with its reason. */
export async function holdPayout(principal: Principal, reference: string, input: { reason: string }): Promise<void> {
  assertAdministrator(principal);
  const reason = requiredReason(input.reason);
  await withTransaction(async (tx) => {
    const payout = await move(tx, reference, ["ELIGIBLE"], { status: "HELD_FOR_REVIEW" });
    await transition(tx, payout.id, "ELIGIBLE", "HELD_FOR_REVIEW", principal.userId, reason);
    await recordAudit(tx, { actorId: principal.userId, action: "finance.payout.held", entityType: "payout", entityId: payout.id, reason });
  });
}

/** Takes a held payout back to "ready to approve", if all its lines are still payable. */
export async function resumePayout(principal: Principal, reference: string): Promise<void> {
  assertAdministrator(principal);
  await withTransaction(async (tx) => {
    const payout = await move(tx, reference, ["HELD_FOR_REVIEW"], { status: "ELIGIBLE" });
    if ((await staleLines(tx, payout.id)) > 0) {
      throw new BusinessRuleError("Une vente de ce reversement n’est plus éligible (réclamation ouverte) : retirez le reversement et préparez-en un nouveau.", "PAYOUT_STALE");
    }
    await transition(tx, payout.id, "HELD_FOR_REVIEW", "ELIGIBLE", principal.userId);
    await recordAudit(tx, { actorId: principal.userId, action: "finance.payout.resumed", entityType: "payout", entityId: payout.id });
  });
}

/** Withdraws a payout not yet approved: its lines are released for a later payout. */
export async function withdrawPayout(principal: Principal, reference: string, input: { reason: string }, now: Date = new Date()): Promise<void> {
  assertAdministrator(principal);
  const reason = requiredReason(input.reason);
  await withTransaction(async (tx) => {
    const before = await tx.payout.findUnique({ where: { reference }, select: { status: true } });
    const payout = await move(tx, reference, ["ELIGIBLE", "HELD_FOR_REVIEW"], { status: "NOT_ELIGIBLE" });
    await tx.payoutAllocation.updateMany({ where: { payoutId: payout.id, releasedAt: null }, data: { releasedAt: now, releaseReason: reason } });
    await transition(tx, payout.id, before!.status, "NOT_ELIGIBLE", principal.userId, reason);
    await recordAudit(tx, { actorId: principal.userId, action: "finance.payout.withdrawn", entityType: "payout", entityId: payout.id, reason });
  });
}

/**
 * Approves a prepared payout on the seller's validated payout details. Its
 * lines are fixed from now on. Refused when a line stopped being payable.
 */
export async function approvePayout(principal: Principal, reference: string, now: Date = new Date()): Promise<void> {
  assertAdministrator(principal);
  await withTransaction(async (tx) => {
    validReference(reference);
    const current = await tx.payout.findUnique({ where: { reference }, select: { sellerCompanyId: true } });
    if (!current) throw new NotFoundError();
    const details = await tx.sellerPayoutDetails.findFirst({ where: { sellerCompanyId: current.sellerCompanyId, status: "VALIDATED" }, select: { id: true } });
    if (!details) {
      throw new BusinessRuleError("Ce vendeur n’a pas de coordonnées de reversement validées : aucun reversement ne peut être approuvé sans elles.", "PAYOUT_DETAILS_MISSING");
    }
    const payout = await move(tx, reference, ["ELIGIBLE"], { status: "APPROVED", approvedAt: now, approvedById: principal.userId, payoutDetailsId: details.id });
    if ((await staleLines(tx, payout.id)) > 0) {
      throw new BusinessRuleError("Une vente de ce reversement n’est plus éligible (réclamation ouverte) : retirez le reversement et préparez-en un nouveau.", "PAYOUT_STALE");
    }
    await transition(tx, payout.id, "ELIGIBLE", "APPROVED", principal.userId);
    await recordAudit(tx, { actorId: principal.userId, action: "finance.payout.approved", entityType: "payout", entityId: payout.id, metadata: { payoutDetailsId: details.id } });
  });
}

/** Records that the transfer of an approved payout was sent. */
export async function startPayout(principal: Principal, reference: string): Promise<void> {
  assertAdministrator(principal);
  await withTransaction(async (tx) => {
    const payout = await move(tx, reference, ["APPROVED"], { status: "IN_PROGRESS" });
    await transition(tx, payout.id, "APPROVED", "IN_PROGRESS", principal.userId);
    await recordAudit(tx, { actorId: principal.userId, action: "finance.payout.started", entityType: "payout", entityId: payout.id });
  });
}

/**
 * Records the transfer that paid the seller: its reference (used once), the
 * amount read on the proof, which must be the approved amount, and the proof.
 */
export async function recordPayoutExecution(
  principal: Principal,
  reference: string,
  input: { executionReference: string; amount: string; proof: { originalName: string; data: Buffer } | null },
  now: Date = new Date(),
): Promise<void> {
  assertAdministrator(principal);
  validReference(reference);
  const actorId = principal.userId;
  const executionReference = input.executionReference.trim();
  const fieldErrors: Record<string, string[]> = {};
  if (!REFERENCE_TEXT.test(executionReference)) fieldErrors.executionReference = ["Indiquez la référence du virement (3 à 80 lettres, chiffres, point, tiret ou barre oblique)."];
  const found = await getDb().payout.findUnique({ where: { reference }, select: { id: true, currencyCode: true, currency: { select: { code: true, minorUnitDigits: true } } } });
  if (!found) throw new NotFoundError();
  let amountMinor = 0n;
  try {
    amountMinor = parseDecimalAmount(input.amount, found.currency).amountMinor;
  } catch (error) {
    fieldErrors.amount = [error instanceof ValidationError ? error.message : "Montant invalide."];
  }
  let proofFormat: ProofFormat | undefined;
  if (!input.proof || input.proof.data.length === 0) fieldErrors.proof = ["Joignez la preuve du virement."];
  else {
    const checked = checkProofFile(input.proof.data);
    if ("error" in checked) fieldErrors.proof = [checked.error];
    else proofFormat = checked.format;
  }
  if (Object.keys(fieldErrors).length > 0) throw new ValidationError(undefined, fieldErrors);

  const storage = createObjectStorage(getEnv());
  const storageKey = `payout-proofs/${found.id}/${randomUUID()}.${proofFormat!.extension}`;
  await storage.put(storageKey, input.proof!.data);
  try {
    await withTransaction(async (tx) => {
      const allocations = await tx.payoutAllocation.findMany({ where: { payoutId: found.id, releasedAt: null }, select: { ledgerEntry: { select: { amountMinor: true } } } });
      const approved = allocations.reduce((sum, allocation) => sum + allocation.ledgerEntry.amountMinor, 0n);
      if (amountMinor !== approved) {
        throw new ValidationError(undefined, { amount: ["Le montant viré doit être égal au montant approuvé. Si le virement diffère, enregistrez un échec et préparez un nouveau reversement."] });
      }
      const proof = await tx.storedFile.create({
        data: {
          storageKey,
          contentType: proofFormat!.contentType,
          byteSize: BigInt(input.proof!.data.length),
          originalName: input.proof!.originalName.replace(/[\\/\u0000-\u001f]/g, "").slice(-120) || null,
          uploadedById: actorId,
        },
        select: { id: true },
      });
      const before = await tx.payout.findUniqueOrThrow({ where: { id: found.id }, select: { status: true } });
      const payout = await move(tx, reference, ["APPROVED", "IN_PROGRESS"], {
        status: "EXECUTED",
        executedAt: now,
        executedById: actorId,
        executionReference,
        executedAmountMinor: amountMinor,
        proofFileId: proof.id,
      });
      await transition(tx, payout.id, before.status, "EXECUTED", actorId);
      await recordAudit(tx, { actorId, action: "finance.payout.executed", entityType: "payout", entityId: payout.id, metadata: { executionReference, amountMinor: amountMinor.toString() } });
      await enqueueEvent(tx, { type: PAYOUT_EVENTS.executed, aggregateType: "payout", aggregateId: payout.id, payload: { payoutId: payout.id }, dedupeKey: `${PAYOUT_EVENTS.executed}:${payout.id}` });
    });
  } catch (error) {
    await storage.delete(storageKey).catch(() => undefined);
    if (readConstraintViolation(error)?.constraint === "payouts_execution_reference_key") {
      throw new ValidationError(undefined, { executionReference: ["Cette référence de virement est déjà enregistrée pour un autre reversement."] });
    }
    throw error;
  }
}

/**
 * Records that the transfer of an approved payout failed. The payout stays
 * failed; its lines are released and go to a new payout.
 */
export async function failPayout(principal: Principal, reference: string, input: { reason: string }, now: Date = new Date()): Promise<void> {
  assertAdministrator(principal);
  const reason = requiredReason(input.reason);
  await withTransaction(async (tx) => {
    const before = await tx.payout.findUnique({ where: { reference }, select: { status: true } });
    const payout = await move(tx, reference, ["APPROVED", "IN_PROGRESS"], { status: "FAILED" });
    await tx.payoutAllocation.updateMany({ where: { payoutId: payout.id, releasedAt: null }, data: { releasedAt: now, releaseReason: reason } });
    await transition(tx, payout.id, before!.status, "FAILED", principal.userId, reason);
    await recordAudit(tx, { actorId: principal.userId, action: "finance.payout.failed", entityType: "payout", entityId: payout.id, reason });
    await enqueueEvent(tx, { type: PAYOUT_EVENTS.failed, aggregateType: "payout", aggregateId: payout.id, payload: { payoutId: payout.id }, dedupeKey: `${PAYOUT_EVENTS.failed}:${payout.id}` });
  });
}
