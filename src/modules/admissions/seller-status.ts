import { recordAudit } from "@/core/audit/audit-log";
import { getDb } from "@/core/db/client";
import { withTransaction } from "@/core/db/transaction";
import { ConflictError, NotFoundError, ValidationError } from "@/core/errors/app-error";
import { enqueueEvent } from "@/core/events/outbox";
import { requiredReason } from "@/core/validation/reason";
import type { SellerCompanyStatus } from "@/generated/prisma/client";
import { type Principal, assertActiveSeller, assertAdministrator } from "@/modules/identity";
import { PAYOUT_DETAILS_EVENTS, SELLER_STATUS_EVENTS } from "./events";

/**
 * Lot 23: the team suspends and reactivates a seller, and checks a change of
 * payout details asked by an active seller.
 *
 * A suspension stops what is new: the seller can no longer publish, quote or
 * sell (policies of lot 04, catalogue limited to active sellers, acceptance of
 * a quote checking the seller in its transaction). Nothing is erased: the
 * seller keeps a read-only access (BD-07), and the team keeps handling the
 * orders already placed — payment, delivery, claims, refunds and payouts do
 * not look at the seller's state.
 */

const UUID = /^[0-9a-f-]{36}$/i;

type StatusChange = { from: SellerCompanyStatus; to: SellerCompanyStatus; event: string; action: string };
const SUSPEND: StatusChange = { from: "ACTIVE", to: "SUSPENDED", event: SELLER_STATUS_EVENTS.suspended, action: "admissions.seller.suspended" };
const REACTIVATE: StatusChange = { from: "SUSPENDED", to: "ACTIVE", event: SELLER_STATUS_EVENTS.reactivated, action: "admissions.seller.reactivated" };

async function changeStatus(principal: Principal, companyId: string, reasonText: string, change: StatusChange): Promise<void> {
  assertAdministrator(principal);
  const admin = principal;
  if (!UUID.test(companyId)) throw new NotFoundError();
  const reason = requiredReason(reasonText);
  await withTransaction(async (tx) => {
    const changed = await tx.sellerCompany.updateMany({ where: { id: companyId, status: change.from }, data: { status: change.to } });
    if (changed.count !== 1) {
      const exists = await tx.sellerCompany.findUnique({ where: { id: companyId }, select: { id: true } });
      if (!exists) throw new NotFoundError();
      throw new ConflictError("L’état de ce vendeur a changé entre-temps. Rechargez la page.");
    }
    const transition = await tx.statusTransition.create({
      data: { entityType: "SELLER_COMPANY", entityId: companyId, fromStatus: change.from, toStatus: change.to, actorId: admin.userId, reason },
      select: { id: true },
    });
    await recordAudit(tx, { actorId: admin.userId, action: change.action, entityType: "seller_company", entityId: companyId, reason });
    await enqueueEvent(tx, {
      type: change.event,
      aggregateType: "seller_company",
      aggregateId: companyId,
      payload: { sellerCompanyId: companyId, transitionId: transition.id },
      dedupeKey: `${change.event}:${transition.id}`,
    });
  });
}

/** Suspends an active seller, with the reason told to the seller. */
export function suspendSeller(principal: Principal, companyId: string, input: { reason: string }): Promise<void> {
  return changeStatus(principal, companyId, input.reason, SUSPEND);
}

/** Gives a suspended seller back their active account. */
export function reactivateSeller(principal: Principal, companyId: string, input: { reason: string }): Promise<void> {
  return changeStatus(principal, companyId, input.reason, REACTIVATE);
}

/** What the team may do with the account of a seller in this state. */
export function sellerStatusActions(status: SellerCompanyStatus): ("suspend" | "reactivate")[] {
  return status === "ACTIVE" ? ["suspend"] : status === "SUSPENDED" ? ["reactivate"] : [];
}

const PAYOUT_LIMITS = { accountHolderName: 200, institutionName: 200, accountIdentifier: 100, additionalDetails: 500 } as const;
export type PayoutDetailsInput = Record<keyof typeof PAYOUT_LIMITS, string>;

/**
 * An active seller asks to change the account their payouts go to (INS-06).
 * The new details wait for the team's check; until then every payout keeps
 * going to the validated ones. A second request replaces a first one still
 * waiting. The audit trace never holds the details themselves.
 */
export async function requestPayoutDetailsChange(principal: Principal, input: PayoutDetailsInput): Promise<void> {
  assertActiveSeller(principal);
  const seller = principal;
  const fieldErrors: Record<string, string[]> = {};
  const values = {} as PayoutDetailsInput;
  for (const [name, max] of Object.entries(PAYOUT_LIMITS) as [keyof PayoutDetailsInput, number][]) {
    const value = (input[name] ?? "").trim();
    if (value.length > max) fieldErrors[name] = [`${max} caractères au plus.`];
    else if (!value && name !== "additionalDetails") fieldErrors[name] = ["Complétez les coordonnées de reversement."];
    values[name] = value;
  }
  if (Object.keys(fieldErrors).length > 0) throw new ValidationError(undefined, fieldErrors);

  await withTransaction(async (tx) => {
    const validated = await tx.sellerPayoutDetails.findFirst({
      where: { sellerCompanyId: seller.sellerCompanyId, status: "VALIDATED" },
      select: { accountHolderName: true, institutionName: true, accountIdentifier: true, additionalDetails: true },
    });
    const same = (details: { accountHolderName: string; institutionName: string; accountIdentifier: string; additionalDetails: string | null } | null) =>
      details !== null &&
      details.accountHolderName === values.accountHolderName &&
      details.institutionName === values.institutionName &&
      details.accountIdentifier === values.accountIdentifier &&
      (details.additionalDetails ?? "") === values.additionalDetails;
    if (same(validated)) throw new ValidationError("Ces coordonnées sont déjà celles de vos reversements.");

    const waiting = await tx.sellerPayoutDetails.findMany({ where: { sellerCompanyId: seller.sellerCompanyId, status: "PENDING_VALIDATION" }, select: { id: true } });
    if (waiting.length > 0) {
      await tx.sellerPayoutDetails.updateMany({ where: { id: { in: waiting.map((row) => row.id) } }, data: { status: "REPLACED" } });
    }
    const created = await tx.sellerPayoutDetails.create({
      data: {
        sellerCompanyId: seller.sellerCompanyId,
        accountHolderName: values.accountHolderName,
        institutionName: values.institutionName,
        accountIdentifier: values.accountIdentifier,
        additionalDetails: values.additionalDetails || null,
      },
      select: { id: true },
    });
    await tx.statusTransition.create({
      data: { entityType: "PAYOUT_DETAILS", entityId: created.id, fromStatus: null, toStatus: "PENDING_VALIDATION", actorId: seller.userId },
    });
    await recordAudit(tx, {
      actorId: seller.userId,
      action: "admissions.payout_details.change_requested",
      entityType: "seller_company",
      entityId: seller.sellerCompanyId,
      metadata: { payoutDetailsId: created.id, replacedPending: waiting.length },
    });
    await enqueueEvent(tx, {
      type: PAYOUT_DETAILS_EVENTS.changeRequested,
      aggregateType: "seller_company",
      aggregateId: seller.sellerCompanyId,
      payload: { sellerCompanyId: seller.sellerCompanyId, payoutDetailsId: created.id },
      dedupeKey: `${PAYOUT_DETAILS_EVENTS.changeRequested}:${created.id}`,
    });
  });
}

/** The details of a seller as the seller sees them: the validated ones and a change waiting for the check. */
export async function getOwnPayoutDetails(principal: Principal) {
  assertActiveSeller(principal);
  const rows = await getDb().sellerPayoutDetails.findMany({
    where: { sellerCompanyId: principal.sellerCompanyId, status: { in: ["VALIDATED", "PENDING_VALIDATION"] } },
    orderBy: { createdAt: "desc" },
    select: { id: true, status: true, accountHolderName: true, institutionName: true, accountIdentifier: true, additionalDetails: true, createdAt: true, validatedAt: true },
  });
  return { validated: rows.find((row) => row.status === "VALIDATED") ?? null, pending: rows.find((row) => row.status === "PENDING_VALIDATION") ?? null };
}

/**
 * The team's check of a change of payout details (INS-06). Validating makes
 * the new details the ones of the next payouts and retires the previous ones;
 * refusing keeps the previous ones. Both keep their author, date and reason.
 * Only a change asked after activation is decided here: the details given in
 * the file are validated with the file (lot 09).
 */
export async function decidePayoutDetailsChange(
  principal: Principal,
  payoutDetailsId: string,
  input: { decision: string; reason: string },
  now: Date = new Date(),
): Promise<void> {
  assertAdministrator(principal);
  const admin = principal;
  if (!UUID.test(payoutDetailsId)) throw new NotFoundError();
  if (input.decision !== "validate" && input.decision !== "reject") throw new ValidationError("Action inconnue.");
  const decision = input.decision;
  const reason = requiredReason(input.reason);

  await withTransaction(async (tx) => {
    const details = await tx.sellerPayoutDetails.findUnique({
      where: { id: payoutDetailsId },
      select: { id: true, status: true, sellerCompanyId: true, sellerCompany: { select: { status: true } } },
    });
    if (!details) throw new NotFoundError();
    if (details.sellerCompany.status !== "ACTIVE" && details.sellerCompany.status !== "SUSPENDED") {
      throw new ConflictError("Ces coordonnées se valident avec le dossier du vendeur.");
    }
    const to = decision === "validate" ? "VALIDATED" : "REJECTED";
    if (decision === "validate") {
      await tx.sellerPayoutDetails.updateMany({ where: { sellerCompanyId: details.sellerCompanyId, status: "VALIDATED" }, data: { status: "REPLACED" } });
    }
    const changed = await tx.sellerPayoutDetails.updateMany({
      where: { id: details.id, status: "PENDING_VALIDATION" },
      data: decision === "validate" ? { status: to, validatedAt: now, validatedById: admin.userId } : { status: to },
    });
    if (changed.count !== 1) throw new ConflictError("Ces coordonnées n’attendent plus de vérification. Rechargez la page.");
    await tx.statusTransition.create({
      data: { entityType: "PAYOUT_DETAILS", entityId: details.id, fromStatus: "PENDING_VALIDATION", toStatus: to, actorId: admin.userId, reason },
    });
    await recordAudit(tx, {
      actorId: admin.userId,
      action: decision === "validate" ? "admissions.payout_details.validated" : "admissions.payout_details.rejected",
      entityType: "seller_company",
      entityId: details.sellerCompanyId,
      reason,
      metadata: { payoutDetailsId: details.id },
    });
    const type = decision === "validate" ? PAYOUT_DETAILS_EVENTS.validated : PAYOUT_DETAILS_EVENTS.rejected;
    await enqueueEvent(tx, {
      type,
      aggregateType: "seller_company",
      aggregateId: details.sellerCompanyId,
      payload: { sellerCompanyId: details.sellerCompanyId, payoutDetailsId: details.id },
      dedupeKey: `${type}:${details.id}`,
    });
  });
}
