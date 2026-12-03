import { recordAudit } from "@/core/audit/audit-log";
import { getDb } from "@/core/db/client";
import type { DbTransaction } from "@/core/db/transaction";
import { withTransaction } from "@/core/db/transaction";
import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from "@/core/errors/app-error";
import { parseDecimalAmount } from "@/core/money/money";
import { PUBLIC_REFERENCE_PATTERN } from "@/core/references/public-reference";
import type { LedgerEntryType } from "@/generated/prisma/client";
import { type Principal, assertAdministrator, assertCan } from "@/modules/identity";
import { calculateCommission, rateFromDecimal } from "./commission-math";
import { COMMISSION_RATE_MISSING_MESSAGE, findRuleInForce } from "./commission-rules";

/**
 * The seller's account (lot 16). A confirmed payment writes, once, two lines
 * for its seller: the sale (vehicle price after the discount; the fees of the
 * quote stay with the platform) and the commission withheld (decision BD-01).
 * A sale is not a payout: these lines say what the platform owes the seller,
 * not what it paid. Payouts and when a sum becomes payable are decision BD-02
 * (lot 17). Lines are permanent; a correction is an ADJUSTMENT line with its
 * reason, never a change or a deletion. Balances are sums of lines, by
 * currency: amounts in two currencies are never added.
 */

/** Lines a person may read, with what they are about. */
const LINE_SELECT = {
  id: true,
  entryType: true,
  amountMinor: true,
  currencyCode: true,
  description: true,
  createdAt: true,
  order: { select: { reference: true } },
  commissionSnapshot: { select: { ratePercent: true, baseAmountMinor: true } },
  createdBy: { select: { fullName: true } },
} as const;

/**
 * Freezes the commission of a sale whose payment has just been confirmed, in
 * the caller's transaction, and writes its two lines. Calling it again for the
 * same order changes nothing. Without a rate in force, the confirmation fails.
 */
export async function freezeSaleCommission(tx: DbTransaction, orderId: string, now: Date): Promise<void> {
  const existing = await tx.commissionSnapshot.findUnique({ where: { orderId }, select: { id: true } });
  if (existing) return;
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      sellerCompanyId: true,
      currencyCode: true,
      vehiclePriceAmountMinor: true,
      discountAmountMinor: true,
      fees: { select: { amountMinor: true } },
    },
  });
  const rule = await findRuleInForce(tx, order.sellerCompanyId, now);
  if (!rule) throw new BusinessRuleError(COMMISSION_RATE_MISSING_MESSAGE, "COMMISSION_RATE_MISSING");
  const calculation = calculateCommission(
    {
      vehiclePriceAmountMinor: order.vehiclePriceAmountMinor,
      discountAmountMinor: order.discountAmountMinor,
      feesMinor: order.fees.reduce((sum, fee) => sum + fee.amountMinor, 0n),
    },
    { rate: rateFromDecimal(rule.ratePercent), appliesAfterDiscount: rule.appliesAfterDiscount, includesFees: rule.includesFees, roundingMode: rule.roundingMode },
  );
  const snapshot = await tx.commissionSnapshot.create({
    data: {
      orderId,
      sellerCompanyId: order.sellerCompanyId,
      currencyCode: order.currencyCode,
      commissionRuleId: rule.id,
      ratePercent: rule.ratePercent,
      appliesAfterDiscount: rule.appliesAfterDiscount,
      includesFees: rule.includesFees,
      roundingMode: rule.roundingMode,
      baseAmountMinor: calculation.baseMinor,
      commissionAmountMinor: calculation.commissionMinor,
      createdAt: now,
    },
    select: { id: true },
  });
  const line = { sellerCompanyId: order.sellerCompanyId, currencyCode: order.currencyCode, orderId, createdAt: now };
  await tx.sellerLedgerEntry.create({ data: { ...line, entryType: "SALE", amountMinor: calculation.saleMinor } });
  // A rate of 0 withholds nothing: there is no line of zero.
  if (calculation.commissionMinor > 0n) {
    await tx.sellerLedgerEntry.create({ data: { ...line, entryType: "COMMISSION", amountMinor: -calculation.commissionMinor, commissionSnapshotId: snapshot.id } });
  }
  await recordAudit(tx, {
    actorId: null,
    action: "finance.commission.frozen",
    entityType: "order",
    entityId: orderId,
    metadata: {
      commissionRuleId: rule.id,
      ratePercent: rule.ratePercent.toFixed(4),
      baseAmountMinor: calculation.baseMinor.toString(),
      commissionAmountMinor: calculation.commissionMinor.toString(),
    },
  });
}

type Totals = { saleMinor: bigint; commissionMinor: bigint; refundMinor: bigint; adjustmentMinor: bigint; netMinor: bigint };

function emptyTotals(): Totals {
  return { saleMinor: 0n, commissionMinor: 0n, refundMinor: 0n, adjustmentMinor: 0n, netMinor: 0n };
}

function addLine(totals: Totals, entryType: LedgerEntryType, amountMinor: bigint): void {
  if (entryType === "SALE") totals.saleMinor += amountMinor;
  else if (entryType === "COMMISSION") totals.commissionMinor -= amountMinor;
  else if (entryType === "REFUND") totals.refundMinor -= amountMinor;
  else totals.adjustmentMinor += amountMinor;
  totals.netMinor += amountMinor;
}

async function currencyDigits(): Promise<Map<string, number>> {
  const rows = await getDb().currency.findMany({ select: { code: true, minorUnitDigits: true } });
  return new Map(rows.map((row) => [row.code, row.minorUnitDigits]));
}

/** Sums of a seller's lines, by currency: sales, commissions, refunds, adjustments and the net. */
async function totalsOf(sellerCompanyId: string) {
  const [groups, digits] = await Promise.all([
    getDb().sellerLedgerEntry.groupBy({ by: ["currencyCode", "entryType"], where: { sellerCompanyId }, _sum: { amountMinor: true } }),
    currencyDigits(),
  ]);
  const byCurrency = new Map<string, Totals>();
  for (const group of groups) {
    const totals = byCurrency.get(group.currencyCode) ?? emptyTotals();
    addLine(totals, group.entryType, group._sum.amountMinor ?? 0n);
    byCurrency.set(group.currencyCode, totals);
  }
  return [...byCurrency.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([currencyCode, totals]) => ({ currencyCode, minorUnitDigits: digits.get(currencyCode) ?? 0, ...totals }));
}

function presentLine(line: {
  id: string;
  entryType: LedgerEntryType;
  amountMinor: bigint;
  currencyCode: string;
  description: string | null;
  createdAt: Date;
  order: { reference: string } | null;
  commissionSnapshot: { ratePercent: { toFixed(digits: number): string }; baseAmountMinor: bigint } | null;
  createdBy: { fullName: string } | null;
}) {
  return {
    id: line.id,
    entryType: line.entryType,
    amountMinor: line.amountMinor,
    currencyCode: line.currencyCode,
    description: line.description,
    createdAt: line.createdAt,
    orderReference: line.order?.reference ?? null,
    rate: line.commissionSnapshot ? rateFromDecimal(line.commissionSnapshot.ratePercent) : null,
    baseMinor: line.commissionSnapshot?.baseAmountMinor ?? null,
    author: line.createdBy?.fullName ?? null,
  };
}

/**
 * A seller's account: totals by currency and the latest lines. The seller
 * reads their own; the team reads any. Nothing here names a customer.
 */
export async function getSellerAccount(principal: Principal, sellerCompanyId: string) {
  assertCan("viewSellerResource", principal, sellerCompanyId);
  const company = await getDb().sellerCompany.findUnique({ where: { id: sellerCompanyId }, select: { id: true, legalName: true, tradeName: true, status: true } });
  if (!company) throw new NotFoundError();
  const [totals, lines, digits, active] = await Promise.all([
    totalsOf(sellerCompanyId),
    getDb().sellerLedgerEntry.findMany({ where: { sellerCompanyId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 200, select: LINE_SELECT }),
    currencyDigits(),
    getDb().currency.findMany({ where: { isActive: true }, orderBy: { code: "asc" }, select: { code: true } }),
  ]);
  return {
    company,
    totals,
    lines: lines.map(presentLine),
    minorUnitDigits: Object.fromEntries(digits) as Record<string, number>,
    /** The currencies a correction may be written in. */
    activeCurrencies: active.map((currency) => currency.code),
  };
}

/**
 * One sale of the seller with its calculation: price, discount, base, rate
 * applied, commission and net, as frozen at the confirmation of its payment.
 * Before that, there is no commission yet.
 */
export async function getSellerSale(principal: Principal, orderReference: string) {
  if (principal.kind !== "seller") throw new NotFoundError();
  assertCan("viewSellerResource", principal, principal.sellerCompanyId);
  if (!PUBLIC_REFERENCE_PATTERN.test(orderReference)) throw new NotFoundError();
  const order = await getDb().order.findFirst({
    where: { reference: orderReference, sellerCompanyId: principal.sellerCompanyId },
    select: {
      id: true,
      reference: true,
      status: true,
      createdAt: true,
      currencyCode: true,
      vehiclePriceAmountMinor: true,
      discountAmountMinor: true,
      vehicleSnapshot: true,
      currency: { select: { minorUnitDigits: true } },
      vehicle: { select: { reference: true } },
      fees: { select: { amountMinor: true } },
      payments: { where: { status: "CONFIRMED" }, select: { confirmedAt: true } },
      commissionSnapshots: {
        select: { ratePercent: true, appliesAfterDiscount: true, includesFees: true, roundingMode: true, baseAmountMinor: true, commissionAmountMinor: true, createdAt: true },
      },
      ledgerEntries: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: LINE_SELECT },
    },
  });
  if (!order) throw new NotFoundError();
  const { payments, commissionSnapshots, ledgerEntries, fees, ...rest } = order;
  const snapshot = commissionSnapshots[0] ?? null;
  return {
    ...rest,
    paidAt: payments[0]?.confirmedAt ?? null,
    saleMinor: order.vehiclePriceAmountMinor - order.discountAmountMinor,
    feesMinor: fees.reduce((sum, fee) => sum + fee.amountMinor, 0n),
    commission: snapshot ? { ...snapshot, rate: rateFromDecimal(snapshot.ratePercent) } : null,
    lines: ledgerEntries.map(presentLine),
    netMinor: ledgerEntries.reduce((sum, line) => sum + line.amountMinor, 0n),
  };
}

/** Commission and net of each sale of a seller, for the list of sales. */
export async function getSalesCommissions(principal: Principal, sellerCompanyId: string, orderIds: string[]) {
  assertCan("viewSellerResource", principal, sellerCompanyId);
  if (orderIds.length === 0) return new Map<string, { rate: bigint | null; commissionMinor: bigint; netMinor: bigint }>();
  const [snapshots, lines] = await Promise.all([
    getDb().commissionSnapshot.findMany({ where: { sellerCompanyId, orderId: { in: orderIds } }, select: { orderId: true, ratePercent: true, commissionAmountMinor: true } }),
    getDb().sellerLedgerEntry.groupBy({ by: ["orderId"], where: { sellerCompanyId, orderId: { in: orderIds } }, _sum: { amountMinor: true } }),
  ]);
  const net = new Map(lines.map((line) => [line.orderId, line._sum.amountMinor ?? 0n]));
  return new Map(
    snapshots.map((snapshot) => [
      snapshot.orderId,
      { rate: rateFromDecimal(snapshot.ratePercent), commissionMinor: snapshot.commissionAmountMinor, netMinor: net.get(snapshot.orderId) ?? 0n },
    ]),
  );
}

/** The frozen commission of one order, for the team's order page; null before its payment is confirmed. */
export async function getOrderCommission(principal: Principal, orderId: string) {
  assertAdministrator(principal);
  const snapshot = await getDb().commissionSnapshot.findUnique({
    where: { orderId },
    select: { ratePercent: true, baseAmountMinor: true, commissionAmountMinor: true, createdAt: true, order: { select: { vehiclePriceAmountMinor: true, discountAmountMinor: true } } },
  });
  if (!snapshot) return null;
  const saleMinor = snapshot.order.vehiclePriceAmountMinor - snapshot.order.discountAmountMinor;
  return {
    rate: rateFromDecimal(snapshot.ratePercent),
    baseMinor: snapshot.baseAmountMinor,
    commissionMinor: snapshot.commissionAmountMinor,
    saleMinor,
    sellerNetMinor: saleMinor - snapshot.commissionAmountMinor,
    frozenAt: snapshot.createdAt,
  };
}

/**
 * The team's view of the money, by currency: what customers paid (confirmed
 * payments), how it splits between the sellers' sales and the fees kept by
 * the platform, the commissions earned, and what each seller's account holds.
 * Volume sold is not the platform's revenue: its revenue is commissions and fees.
 */
export async function getFinanceOverview(principal: Principal) {
  assertAdministrator(principal);
  const db = getDb();
  const [received, fees, ledger, digits] = await Promise.all([
    db.payment.groupBy({ by: ["currencyCode"], where: { status: "CONFIRMED" }, _sum: { amountMinor: true } }),
    db.orderFee.groupBy({ by: ["currencyCode"], where: { order: { payments: { some: { status: "CONFIRMED" } } } }, _sum: { amountMinor: true } }),
    db.sellerLedgerEntry.groupBy({ by: ["sellerCompanyId", "currencyCode", "entryType"], _sum: { amountMinor: true } }),
    currencyDigits(),
  ]);

  const platform = new Map<string, Totals & { receivedMinor: bigint; feesMinor: bigint }>();
  const entry = (currencyCode: string) => {
    const found = platform.get(currencyCode) ?? { ...emptyTotals(), receivedMinor: 0n, feesMinor: 0n };
    platform.set(currencyCode, found);
    return found;
  };
  for (const row of received) entry(row.currencyCode).receivedMinor += row._sum.amountMinor ?? 0n;
  for (const row of fees) entry(row.currencyCode).feesMinor += row._sum.amountMinor ?? 0n;

  const sellers = new Map<string, Totals>();
  for (const row of ledger) {
    const amount = row._sum.amountMinor ?? 0n;
    addLine(entry(row.currencyCode), row.entryType, amount);
    const key = `${row.sellerCompanyId}|${row.currencyCode}`;
    const totals = sellers.get(key) ?? emptyTotals();
    addLine(totals, row.entryType, amount);
    sellers.set(key, totals);
  }
  const companies = await db.sellerCompany.findMany({
    where: { id: { in: [...new Set(ledger.map((row) => row.sellerCompanyId))] } },
    select: { id: true, legalName: true, tradeName: true },
  });
  const names = new Map(companies.map((company) => [company.id, company]));

  return {
    currencies: [...platform.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([currencyCode, totals]) => ({
        currencyCode,
        minorUnitDigits: digits.get(currencyCode) ?? 0,
        ...totals,
        /** Platform revenue: commissions withheld and fees kept. */
        platformRevenueMinor: totals.commissionMinor + totals.feesMinor,
        /** Zero when every confirmed payment is split into a sale and fees. */
        unreconciledMinor: totals.receivedMinor - totals.saleMinor - totals.feesMinor,
      })),
    sellers: [...sellers.entries()]
      .map(([key, totals]) => {
        const [sellerCompanyId = "", currencyCode = ""] = key.split("|");
        const company = names.get(sellerCompanyId);
        return { sellerCompanyId, name: company?.tradeName || company?.legalName || "—", currencyCode, minorUnitDigits: digits.get(currencyCode) ?? 0, ...totals };
      })
      .sort((left, right) => left.name.localeCompare(right.name) || left.currencyCode.localeCompare(right.currencyCode)),
  };
}

/** Within this time, the same correction by the same person is taken for a double submission. */
const REPEAT_WINDOW_MS = 60_000;

/**
 * The team corrects a seller's account with a new line: positive in favour of
 * the seller, negative against them, with its reason, in one currency, and if
 * it is about a sale, that sale. Nothing already written changes.
 */
export async function recordLedgerAdjustment(
  principal: Principal,
  sellerCompanyId: string,
  input: { currencyCode: string; amount: string; direction: "credit" | "debit"; reason: string; orderReference: string },
  now: Date = new Date(),
): Promise<void> {
  assertAdministrator(principal);
  const admin = principal;
  const reason = input.reason.trim();
  const fieldErrors: Record<string, string[]> = {};
  const currency = await getDb().currency.findUnique({ where: { code: input.currencyCode }, select: { code: true, minorUnitDigits: true } });
  if (!currency) fieldErrors.currencyCode = ["Choisissez une devise de la liste."];
  let amountMinor = 0n;
  if (currency) {
    try {
      amountMinor = parseDecimalAmount(input.amount, currency).amountMinor;
      if (amountMinor === 0n) fieldErrors.amount = ["Indiquez un montant supérieur à zéro."];
    } catch (error) {
      fieldErrors.amount = [error instanceof ValidationError ? error.message : "Montant invalide."];
    }
  }
  if (input.direction !== "credit" && input.direction !== "debit") fieldErrors.direction = ["Choisissez le sens de la correction."];
  if (!reason) fieldErrors.reason = ["Indiquez le motif de la correction."];
  else if (reason.length > 500) fieldErrors.reason = ["Le texte ne peut pas dépasser 500 caractères."];
  const orderReference = input.orderReference.trim().toUpperCase();
  let orderId: string | null = null;
  if (orderReference) {
    const order = PUBLIC_REFERENCE_PATTERN.test(orderReference)
      ? await getDb().order.findFirst({ where: { reference: orderReference, sellerCompanyId }, select: { id: true, currencyCode: true } })
      : null;
    if (!order) fieldErrors.orderReference = ["Aucune commande de ce vendeur ne porte cette référence."];
    else if (currency && order.currencyCode !== currency.code) fieldErrors.orderReference = ["Cette commande est dans une autre devise."];
    else orderId = order.id;
  }
  if (Object.keys(fieldErrors).length > 0) throw new ValidationError(undefined, fieldErrors);
  const signed = input.direction === "debit" ? -amountMinor : amountMinor;

  await withTransaction(async (tx) => {
    // Serialises the corrections of one seller, so a double submission is seen.
    const company = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM seller_companies WHERE id = ${sellerCompanyId}::uuid FOR UPDATE`;
    if (company.length === 0) throw new NotFoundError();
    const repeated = await tx.sellerLedgerEntry.findFirst({
      where: {
        sellerCompanyId,
        entryType: "ADJUSTMENT",
        currencyCode: currency!.code,
        amountMinor: signed,
        description: reason,
        createdById: admin.userId,
        createdAt: { gte: new Date(now.getTime() - REPEAT_WINDOW_MS) },
      },
      select: { id: true },
    });
    if (repeated) throw new ConflictError("Cette correction vient d’être enregistrée. Rechargez la page avant d’en saisir une autre.");
    const line = await tx.sellerLedgerEntry.create({
      data: { sellerCompanyId, currencyCode: currency!.code, entryType: "ADJUSTMENT", amountMinor: signed, orderId, description: reason, createdById: admin.userId, createdAt: now },
      select: { id: true },
    });
    await recordAudit(tx, {
      actorId: admin.userId,
      action: "finance.ledger.adjusted",
      entityType: "seller_ledger_entry",
      entityId: line.id,
      reason,
      metadata: { sellerCompanyId, currencyCode: currency!.code, amountMinor: signed.toString(), orderId },
    });
  });
}
