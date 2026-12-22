import { getDb } from "@/core/db/client";
import { NotFoundError } from "@/core/errors/app-error";
import { isOrderReference } from "@/core/references/order-number";
import { PUBLIC_REFERENCE_PATTERN } from "@/core/references/public-reference";
import { type Principal, assertAdministrator, assertCan } from "@/modules/identity";

/**
 * Who reads which document (lot 20): a customer, the documents addressed to
 * them; a seller, the statements of its own payouts; the team, every document.
 * The file itself is read through `/api/files/[id]`, which checks the same
 * rule again on every request. A document of somebody else does not exist for
 * the caller.
 */

const LIST_SELECT = {
  reference: true,
  type: true,
  fileId: true,
  version: true,
  locale: true,
  issuedAt: true,
  order: { select: { reference: true } },
  quoteVersion: { select: { versionNumber: true, quote: { select: { reference: true } } } },
  payment: { select: { reference: true } },
  refund: { select: { reference: true } },
  payout: { select: { reference: true } },
} as const;

const NEWEST_FIRST = [{ issuedAt: "desc" as const }, { version: "desc" as const }, { id: "desc" as const }];

/** The documents addressed to a customer, the latest first. */
export async function listCustomerDocuments(principal: Principal) {
  if (principal.kind !== "customer") throw new NotFoundError();
  return getDb().document.findMany({ where: { customerId: principal.userId }, orderBy: NEWEST_FIRST, take: 500, select: LIST_SELECT });
}

/** The documents addressed to the seller of the caller, the latest first. */
export async function listSellerDocuments(principal: Principal) {
  if (principal.kind !== "seller") throw new NotFoundError();
  assertCan("viewSellerResource", principal, principal.sellerCompanyId);
  return getDb().document.findMany({ where: { sellerCompanyId: principal.sellerCompanyId }, orderBy: NEWEST_FIRST, take: 500, select: LIST_SELECT });
}

/**
 * The documents of one order: for its customer, those addressed to them,
 * the quote it follows included; for the team, all of them.
 */
export async function listOrderDocuments(principal: Principal, orderReference: string) {
  if (!isOrderReference(orderReference)) throw new NotFoundError();
  if (principal.kind !== "customer") assertAdministrator(principal);
  const order = await getDb().order.findUnique({ where: { reference: orderReference }, select: { id: true, customerId: true, quoteVersionId: true } });
  if (!order || (principal.kind === "customer" && order.customerId !== principal.userId)) throw new NotFoundError();
  const about = [{ orderId: order.id }, ...(order.quoteVersionId ? [{ quoteVersionId: order.quoteVersionId }] : [])];
  return getDb().document.findMany({
    where: { OR: about, ...(principal.kind === "customer" ? { customerId: principal.userId } : {}) },
    orderBy: NEWEST_FIRST,
    select: { ...LIST_SELECT, customerId: true, sellerCompanyId: true },
  });
}

/** The statement of one payout, for its seller. */
export async function listPayoutDocuments(principal: Principal, payoutReference: string) {
  if (principal.kind !== "seller" || !PUBLIC_REFERENCE_PATTERN.test(payoutReference)) throw new NotFoundError();
  assertCan("viewSellerResource", principal, principal.sellerCompanyId);
  return getDb().document.findMany({
    where: { sellerCompanyId: principal.sellerCompanyId, payout: { reference: payoutReference } },
    orderBy: NEWEST_FIRST,
    select: LIST_SELECT,
  });
}

export type DocumentListItem = Awaited<ReturnType<typeof listCustomerDocuments>>[number];
