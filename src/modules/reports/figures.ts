import { getDb } from "@/core/db/client";
import { NotFoundError, ValidationError } from "@/core/errors/app-error";
import type { OrderStatus, Prisma } from "@/generated/prisma/client";
import { divideRounded, getSellerStatements } from "@/modules/finance";
import { type Principal, assertAdministrator, assertCan } from "@/modules/identity";
import { type Period, bucketOf, within } from "./period";
import { currentBrandName } from "@/core/settings/platform-identity";

/**
 * The figures of the dashboards (lot 22, RAP-01 to RAP-06).
 *
 * Every figure comes from operations that really happened, each read at its
 * own reference date, and amounts are kept apart by currency: no conversion
 * is validated (BD-11). Four sums are never mixed:
 *
 * - sales: what was sold, the vehicle price after the discount, counted when
 *   the payment of the order is confirmed (the moment the sale and its
 *   commission are recorded, BD-01);
 * - receipts: the money customers paid, counted when the team confirms it;
 * - commissions: what the platform withholds on its sales, net of the part it
 *   gives back with a refund (prorata, BD-06);
 * - payouts: the money transferred to sellers, counted when executed.
 *
 * Figures marked "now" describe the state at the time the report is made,
 * whatever the period. A seller's report is built from that seller's rows
 * only: the scope comes from the session, never from the request.
 */

export const ORDER_STATUSES = ["AWAITING_CONFIRMATION", "AWAITING_PAYMENT", "CONFIRMED", "PREPARING", "IN_DELIVERY", "DELIVERED", "CANCELLED"] as const;

export type ReportFilters = {
  sellerCompanyId?: string;
  categoryId?: string;
  paymentMethodCode?: string;
  orderStatus?: OrderStatus;
};

/** The filters as typed in the address: anything unknown is refused, nothing is guessed. */
export type ReportFilterInput = { seller?: string; category?: string; method?: string; status?: string };

export type Audience = "admin" | "seller";

export type CurrencyAmount = { currencyCode: string; minorUnitDigits: number; amountMinor: bigint };

type Labels = unknown;

export type SaleRow = {
  orderReference: string;
  sellerName: string;
  categoryLabels: Labels;
  confirmedAt: Date;
  orderStatus: OrderStatus;
  currencyCode: string;
  saleMinor: bigint;
  /** The fees of the quote, kept by the platform. Absent from a seller's report (lot 15). */
  feesMinor: bigint | null;
  commissionMinor: bigint;
  ratePercent: string | null;
};

export type ReceiptRow = {
  paymentReference: string;
  orderReference: string;
  sellerName: string;
  methodLabels: Labels;
  confirmedAt: Date;
  currencyCode: string;
  amountMinor: bigint;
};

export type RefundRow = {
  refundReference: string;
  orderReference: string;
  sellerName: string;
  executedAt: Date;
  currencyCode: string;
  /** What the customer got back. Absent from a seller's report: the seller sees their own line only. */
  amountMinor: bigint | null;
  /** The part of the commission the platform gives back (prorata). Absent from a seller's report. */
  commissionReturnedMinor: bigint | null;
  /** The line written to the seller's account: the share of the sale, net of the commission given back. */
  sellerShareMinor: bigint;
};

export type AdjustmentRow = { createdAt: Date; sellerName: string; orderReference: string | null; description: string | null; currencyCode: string; amountMinor: bigint };

export type PayoutRow = { reference: string; sellerName: string; executedAt: Date; currencyCode: string; amountMinor: bigint };

export type BalanceRow = {
  sellerName: string;
  currencyCode: string;
  minorUnitDigits: number;
  notEligibleMinor: bigint;
  eligibleMinor: bigint;
  inPayoutMinor: bigint;
  paidMinor: bigint;
};

export type SeriesPoint = { key: string; receiptsMinor: bigint; salesMinor: bigint };

export type Report = {
  audience: Audience;
  period: Period;
  filters: ReportFilters;
  /** Who the figures cover: every seller, or one, by name. */
  scope: { sellerCompanyId: string | null; sellerName: string | null };
  filterLabels: { categoryLabels: Labels | null; methodLabels: Labels | null };
  generatedAt: Date;
  /** The platform's name when the report was made (lot 23): printed on the exports. */
  brandName: string;
  currencies: Record<string, number>;
  admissions: { received: number; accepted: number; rejected: number; pendingNow: number } | null;
  listings: { submitted: number; approved: number; inReviewNow: number; publishedNow: number; reservedNow: number; soldNow: number };
  deliveries: { delivered: number; incidents: number; openNow: number };
  totals: {
    sales: CurrencyAmount[];
    fees: CurrencyAmount[];
    receipts: CurrencyAmount[];
    refunds: CurrencyAmount[];
    commissionsWithheld: CurrencyAmount[];
    commissionsReturned: CurrencyAmount[];
    commissionsNet: CurrencyAmount[];
    refundShares: CurrencyAmount[];
    adjustments: CurrencyAmount[];
    /** What the period added to the sellers' accounts: sales − commissions + refund shares + adjustments. */
    sellerNet: CurrencyAmount[];
    payoutsExecuted: CurrencyAmount[];
    /** Now: payable, net of what sellers owe (positive balances only). */
    eligibleNow: CurrencyAmount[];
    /** Now: what sellers owe the platform (negative balances, as a positive sum). */
    sellerDebtsNow: CurrencyAmount[];
    inPayoutNow: CurrencyAmount[];
    notEligibleNow: CurrencyAmount[];
  };
  counts: { sales: number; receipts: number; refunds: number; payouts: number; adjustments: number };
  series: { currencyCode: string; minorUnitDigits: number; points: SeriesPoint[] }[];
  sales: SaleRow[];
  receipts: ReceiptRow[];
  refunds: RefundRow[];
  adjustments: AdjustmentRow[];
  payouts: PayoutRow[];
  balances: BalanceRow[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE = /^[a-z0-9_-]{1,64}$/i;

export const FILTER_MESSAGES = {
  seller: "Ce vendeur est introuvable.",
  category: "Cette catégorie est introuvable.",
  method: "Ce moyen de paiement est introuvable.",
  status: "Cet état de commande est inconnu.",
} as const;

/**
 * The filters of a report, checked. A seller never chooses the seller: their
 * own company is the only scope, whatever the address says.
 */
export async function parseReportFilters(principal: Principal, input: ReportFilterInput): Promise<ReportFilters> {
  const db = getDb();
  const filters: ReportFilters = {};
  const seller = input.seller?.trim();
  if (principal.kind === "seller") {
    filters.sellerCompanyId = principal.sellerCompanyId;
  } else if (seller) {
    const found = UUID.test(seller) ? await db.sellerCompany.findUnique({ where: { id: seller }, select: { id: true } }) : null;
    if (!found) throw new ValidationError(FILTER_MESSAGES.seller, { vendeur: [FILTER_MESSAGES.seller] });
    filters.sellerCompanyId = found.id;
  }
  const category = input.category?.trim();
  if (category) {
    const found = UUID.test(category) ? await db.vehicleCategory.findUnique({ where: { id: category }, select: { id: true } }) : null;
    if (!found) throw new ValidationError(FILTER_MESSAGES.category, { categorie: [FILTER_MESSAGES.category] });
    filters.categoryId = found.id;
  }
  const method = input.method?.trim();
  if (method) {
    const found = CODE.test(method) ? await db.paymentMethod.findUnique({ where: { code: method }, select: { code: true } }) : null;
    if (!found) throw new ValidationError(FILTER_MESSAGES.method, { moyen: [FILTER_MESSAGES.method] });
    filters.paymentMethodCode = found.code;
  }
  const status = input.status?.trim();
  if (status) {
    if (!(ORDER_STATUSES as readonly string[]).includes(status)) throw new ValidationError(FILTER_MESSAGES.status, { etat: [FILTER_MESSAGES.status] });
    filters.orderStatus = status as OrderStatus;
  }
  return filters;
}

function companyName(company: { legalName: string; tradeName: string | null }): string {
  return company.tradeName || company.legalName;
}

class Sums {
  private readonly values = new Map<string, bigint>();
  add(currencyCode: string, amountMinor: bigint): void {
    this.values.set(currencyCode, (this.values.get(currencyCode) ?? 0n) + amountMinor);
  }
  list(digits: Record<string, number>): CurrencyAmount[] {
    return [...this.values.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([currencyCode, amountMinor]) => ({ currencyCode, minorUnitDigits: digits[currencyCode] ?? 0, amountMinor }));
  }
}

function sumOf<T>(rows: T[], amount: (row: T) => bigint, currency: (row: T) => string): Sums {
  const sums = new Sums();
  for (const row of rows) sums.add(currency(row), amount(row));
  return sums;
}

const COMPANY = { select: { legalName: true, tradeName: true } } as const;

/**
 * The share of the commission a refund gives back, as the seller's account
 * computes it (lot 19): the prorata of the refunds executed up to this one,
 * minus the prorata of those before it, so the parts add up exactly.
 */
function commissionReturned(
  refund: { id: string; executedAt: Date | null },
  order: { commissionMinor: bigint; receivedMinor: bigint; executed: { id: string; executedAt: Date | null; amountMinor: bigint }[] },
): bigint {
  if (order.commissionMinor === 0n || order.receivedMinor <= 0n) return 0n;
  const ordered = [...order.executed].sort((left, right) => (left.executedAt?.getTime() ?? 0) - (right.executedAt?.getTime() ?? 0) || left.id.localeCompare(right.id));
  let before = 0n;
  for (const executed of ordered) {
    const after = before + executed.amountMinor;
    if (executed.id === refund.id) {
      return divideRounded(order.commissionMinor * after, order.receivedMinor, "HALF_UP") - divideRounded(order.commissionMinor * before, order.receivedMinor, "HALF_UP");
    }
    before = after;
  }
  return 0n;
}

/** The report of the team (every seller, or one) or of a seller (their own company). */
export async function getReport(principal: Principal, period: Period, filters: ReportFilters, now: Date = new Date()): Promise<Report> {
  let audience: Audience;
  if (principal.kind === "seller") {
    assertCan("viewSellerResource", principal, principal.sellerCompanyId);
    // Whatever the caller passed, a seller only ever sees their own company.
    filters = { ...filters, sellerCompanyId: principal.sellerCompanyId };
    audience = "seller";
  } else if (principal.kind === "admin") {
    assertAdministrator(principal);
    audience = "admin";
  } else {
    throw new NotFoundError();
  }

  const db = getDb();
  const seller = filters.sellerCompanyId;
  const range = { gte: period.from, lt: period.to };
  const orderWhere: Prisma.OrderWhereInput = {
    sellerCompanyId: seller,
    status: filters.orderStatus,
    vehicle: filters.categoryId ? { categoryId: filters.categoryId } : undefined,
  };
  const vehicleWhere: Prisma.VehicleWhereInput = { sellerCompanyId: seller, categoryId: filters.categoryId };

  const [currencyRows, company, category, method] = await Promise.all([
    db.currency.findMany({ select: { code: true, minorUnitDigits: true } }),
    seller ? db.sellerCompany.findUnique({ where: { id: seller }, select: { legalName: true, tradeName: true } }) : null,
    filters.categoryId ? db.vehicleCategory.findUnique({ where: { id: filters.categoryId }, select: { labels: true } }) : null,
    filters.paymentMethodCode ? db.paymentMethod.findUnique({ where: { code: filters.paymentMethodCode }, select: { labels: true } }) : null,
  ]);
  if (seller && !company) throw new NotFoundError();
  const digits = Object.fromEntries(currencyRows.map((row) => [row.code, row.minorUnitDigits]));

  const [saleLines, payments, refunds, adjustmentLines, payouts, statements] = await Promise.all([
    db.sellerLedgerEntry.findMany({
      where: { entryType: "SALE", createdAt: range, sellerCompanyId: seller, order: orderWhere },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        amountMinor: true,
        currencyCode: true,
        createdAt: true,
        sellerCompany: COMPANY,
        order: {
          select: {
            reference: true,
            status: true,
            vehicle: { select: { category: { select: { labels: true } } } },
            fees: { select: { amountMinor: true } },
            commissionSnapshots: { select: { commissionAmountMinor: true, ratePercent: true } },
          },
        },
      },
    }),
    // A confirmed payment always has its confirmation date.
    db.payment.findMany({
      where: { status: "CONFIRMED", confirmedAt: range, order: orderWhere, paymentMethod: filters.paymentMethodCode ? { code: filters.paymentMethodCode } : undefined },
      orderBy: [{ confirmedAt: "asc" }, { id: "asc" }],
      select: {
        reference: true,
        currencyCode: true,
        amountMinor: true,
        confirmedAt: true,
        paymentMethod: { select: { labels: true } },
        order: { select: { reference: true, sellerCompany: COMPANY } },
      },
    }),
    db.refund.findMany({
      where: {
        status: "EXECUTED",
        executedAt: range,
        payment: { order: orderWhere, paymentMethod: filters.paymentMethodCode ? { code: filters.paymentMethodCode } : undefined },
      },
      orderBy: [{ executedAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        reference: true,
        currencyCode: true,
        amountMinor: true,
        executedAt: true,
        ledgerEntries: { where: { entryType: "REFUND" }, select: { amountMinor: true } },
        payment: {
          select: {
            order: {
              select: {
                reference: true,
                sellerCompany: COMPANY,
                commissionSnapshots: { select: { commissionAmountMinor: true } },
                payments: {
                  where: { status: "CONFIRMED" },
                  select: { amountMinor: true, refunds: { where: { status: "EXECUTED" }, select: { id: true, executedAt: true, amountMinor: true } } },
                },
              },
            },
          },
        },
      },
    }),
    db.sellerLedgerEntry.findMany({
      where: { entryType: "ADJUSTMENT", createdAt: range, sellerCompanyId: seller },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { amountMinor: true, currencyCode: true, createdAt: true, description: true, sellerCompany: COMPANY, order: { select: { reference: true } } },
    }),
    db.payout.findMany({
      where: { status: "EXECUTED", executedAt: range, sellerCompanyId: seller },
      orderBy: [{ executedAt: "asc" }, { id: "asc" }],
      select: {
        reference: true,
        currencyCode: true,
        executedAt: true,
        executedAmountMinor: true,
        sellerCompany: COMPANY,
        allocations: { where: { releasedAt: null }, select: { ledgerEntry: { select: { amountMinor: true } } } },
      },
    }),
    getSellerStatements(principal, seller),
  ]);

  const sales: SaleRow[] = saleLines.flatMap((line) =>
    line.order
      ? [
          {
            orderReference: line.order.reference,
            sellerName: companyName(line.sellerCompany),
            categoryLabels: line.order.vehicle.category.labels,
            confirmedAt: line.createdAt,
            orderStatus: line.order.status,
            currencyCode: line.currencyCode,
            saleMinor: line.amountMinor,
            feesMinor: line.order.fees.reduce((sum, fee) => sum + fee.amountMinor, 0n),
            commissionMinor: line.order.commissionSnapshots[0]?.commissionAmountMinor ?? 0n,
            ratePercent: line.order.commissionSnapshots[0]?.ratePercent.toFixed(4) ?? null,
          },
        ]
      : [],
  );
  const receipts: ReceiptRow[] = payments.map((payment) => ({
    paymentReference: payment.reference,
    orderReference: payment.order.reference,
    sellerName: companyName(payment.order.sellerCompany),
    methodLabels: payment.paymentMethod.labels,
    confirmedAt: payment.confirmedAt ?? period.from,
    currencyCode: payment.currencyCode,
    amountMinor: payment.amountMinor,
  }));
  const refundRows: RefundRow[] = refunds.map((refund) => {
    const order = refund.payment.order;
    return {
      refundReference: refund.reference,
      orderReference: order.reference,
      sellerName: companyName(order.sellerCompany),
      executedAt: refund.executedAt ?? period.from,
      currencyCode: refund.currencyCode,
      amountMinor: refund.amountMinor,
      commissionReturnedMinor: commissionReturned(refund, {
        commissionMinor: order.commissionSnapshots[0]?.commissionAmountMinor ?? 0n,
        receivedMinor: order.payments.reduce((sum, payment) => sum + payment.amountMinor, 0n),
        executed: order.payments.flatMap((payment) => payment.refunds),
      }),
      sellerShareMinor: refund.ledgerEntries.reduce((sum, line) => sum + line.amountMinor, 0n),
    };
  });
  const adjustments: AdjustmentRow[] = adjustmentLines.map((line) => ({
    createdAt: line.createdAt,
    sellerName: companyName(line.sellerCompany),
    orderReference: line.order?.reference ?? null,
    description: line.description,
    currencyCode: line.currencyCode,
    amountMinor: line.amountMinor,
  }));
  const payoutRows: PayoutRow[] = payouts.map((payout) => ({
    reference: payout.reference,
    sellerName: companyName(payout.sellerCompany),
    executedAt: payout.executedAt ?? period.from,
    currencyCode: payout.currencyCode,
    amountMinor: payout.executedAmountMinor ?? payout.allocations.reduce((sum, allocation) => sum + allocation.ledgerEntry.amountMinor, 0n),
  }));

  const names = new Map(
    (await db.sellerCompany.findMany({ where: { id: { in: [...new Set(statements.map((row) => row.sellerCompanyId))] } }, select: { id: true, legalName: true, tradeName: true } })).map(
      (row) => [row.id, companyName(row)],
    ),
  );
  const balances: BalanceRow[] = statements
    .map((row) => ({
      sellerName: names.get(row.sellerCompanyId) ?? "—",
      currencyCode: row.currencyCode,
      minorUnitDigits: row.minorUnitDigits,
      notEligibleMinor: row.notEligibleMinor,
      eligibleMinor: row.eligibleMinor,
      inPayoutMinor: row.inPayoutMinor,
      paidMinor: row.paidMinor,
    }))
    .sort((left, right) => left.sellerName.localeCompare(right.sellerName) || left.currencyCode.localeCompare(right.currencyCode));

  const salesSum = sumOf(sales, (row) => row.saleMinor, (row) => row.currencyCode);
  const commissionsWithheld = sumOf(sales, (row) => row.commissionMinor, (row) => row.currencyCode);
  const commissionsReturned = sumOf(refundRows, (row) => row.commissionReturnedMinor ?? 0n, (row) => row.currencyCode);
  const commissionsNet = new Sums();
  for (const row of sales) commissionsNet.add(row.currencyCode, row.commissionMinor);
  for (const row of refundRows) commissionsNet.add(row.currencyCode, -(row.commissionReturnedMinor ?? 0n));
  const sellerNet = new Sums();
  for (const row of sales) sellerNet.add(row.currencyCode, row.saleMinor - row.commissionMinor);
  for (const row of refundRows) sellerNet.add(row.currencyCode, row.sellerShareMinor);
  for (const row of adjustments) sellerNet.add(row.currencyCode, row.amountMinor);

  const eligibleNow = new Sums();
  const sellerDebtsNow = new Sums();
  const inPayoutNow = new Sums();
  const notEligibleNow = new Sums();
  for (const row of balances) {
    if (row.eligibleMinor > 0n) eligibleNow.add(row.currencyCode, row.eligibleMinor);
    if (row.eligibleMinor < 0n) sellerDebtsNow.add(row.currencyCode, -row.eligibleMinor);
    inPayoutNow.add(row.currencyCode, row.inPayoutMinor);
    notEligibleNow.add(row.currencyCode, row.notEligibleMinor);
  }

  // The chart: receipts and sales by day or month, one series per currency.
  const seriesByCurrency = new Map<string, SeriesPoint[]>();
  const point = (currencyCode: string, instant: Date) => {
    const index = bucketOf(period, instant);
    if (index === null) return null;
    const points = seriesByCurrency.get(currencyCode) ?? period.buckets.map((bucket) => ({ key: bucket.key, receiptsMinor: 0n, salesMinor: 0n }));
    seriesByCurrency.set(currencyCode, points);
    return points[index] ?? null;
  };
  for (const row of receipts) {
    const found = point(row.currencyCode, row.confirmedAt);
    if (found) found.receiptsMinor += row.amountMinor;
  }
  for (const row of sales) {
    const found = point(row.currencyCode, row.confirmedAt);
    if (found) found.salesMinor += row.saleMinor;
  }

  const [listings, deliveries, admissions] = await Promise.all([
    Promise.all([
      db.listingRevision.count({ where: { submittedAt: range, vehicle: vehicleWhere } }),
      db.moderationDecision.count({ where: { outcome: "APPROVED", createdAt: range, revision: { vehicle: vehicleWhere } } }),
      db.listingRevision.count({ where: { status: "SUBMITTED", vehicle: vehicleWhere } }),
      db.vehicle.count({ where: { ...vehicleWhere, publicationStatus: "APPROVED" } }),
      db.vehicle.count({ where: { ...vehicleWhere, commercialStatus: "RESERVED" } }),
      db.vehicle.count({ where: { ...vehicleWhere, commercialStatus: "SOLD" } }),
    ]),
    Promise.all([
      db.delivery.count({ where: { status: "DELIVERED", deliveredAt: range, order: orderWhere } }),
      db.deliveryEvent.count({ where: { incidentType: { not: null }, occurredAt: range, delivery: { order: orderWhere } } }),
      db.delivery.count({ where: { status: { not: "DELIVERED" }, order: { ...orderWhere, status: filters.orderStatus ?? { not: "CANCELLED" } } } }),
    ]),
    audience === "admin" && !seller
      ? Promise.all([
          db.sellerApplication.count({ where: { createdAt: range } }),
          db.sellerApplication.count({ where: { status: "ACCEPTED", decidedAt: range } }),
          db.sellerApplication.count({ where: { status: "REJECTED", decidedAt: range } }),
          db.sellerApplication.count({ where: { status: { in: ["RECEIVED", "IN_REVIEW", "INFO_REQUESTED"] } } }),
        ])
      : null,
  ]);

  const report: Report = {
    audience,
    period,
    filters,
    scope: { sellerCompanyId: seller ?? null, sellerName: company ? companyName(company) : null },
    filterLabels: { categoryLabels: category?.labels ?? null, methodLabels: method?.labels ?? null },
    generatedAt: now,
    brandName: await currentBrandName(),
    currencies: digits,
    admissions: admissions ? { received: admissions[0], accepted: admissions[1], rejected: admissions[2], pendingNow: admissions[3] } : null,
    listings: { submitted: listings[0], approved: listings[1], inReviewNow: listings[2], publishedNow: listings[3], reservedNow: listings[4], soldNow: listings[5] },
    deliveries: { delivered: deliveries[0], incidents: deliveries[1], openNow: deliveries[2] },
    totals: {
      sales: salesSum.list(digits),
      fees: sumOf(sales, (row) => row.feesMinor ?? 0n, (row) => row.currencyCode).list(digits),
      receipts: sumOf(receipts, (row) => row.amountMinor, (row) => row.currencyCode).list(digits),
      refunds: sumOf(refundRows, (row) => row.amountMinor ?? 0n, (row) => row.currencyCode).list(digits),
      commissionsWithheld: commissionsWithheld.list(digits),
      commissionsReturned: commissionsReturned.list(digits),
      commissionsNet: commissionsNet.list(digits),
      refundShares: sumOf(refundRows, (row) => row.sellerShareMinor, (row) => row.currencyCode).list(digits),
      adjustments: sumOf(adjustments, (row) => row.amountMinor, (row) => row.currencyCode).list(digits),
      sellerNet: sellerNet.list(digits),
      payoutsExecuted: sumOf(payoutRows, (row) => row.amountMinor, (row) => row.currencyCode).list(digits),
      eligibleNow: eligibleNow.list(digits),
      sellerDebtsNow: sellerDebtsNow.list(digits),
      inPayoutNow: inPayoutNow.list(digits),
      notEligibleNow: notEligibleNow.list(digits),
    },
    counts: { sales: sales.length, receipts: receipts.length, refunds: refundRows.length, payouts: payoutRows.length, adjustments: adjustments.length },
    series: [...seriesByCurrency.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([currencyCode, points]) => ({ currencyCode, minorUnitDigits: digits[currencyCode] ?? 0, points })),
    sales,
    receipts,
    refunds: refundRows,
    adjustments,
    payouts: payoutRows,
    balances,
  };
  return audience === "seller" ? forSeller(report) : report;
}

/**
 * What a seller may read of the report (lot 15, RAP-02): their sales, the
 * commission withheld, the lines of their account and their payouts. Not what
 * the customer paid, the fees kept by the platform nor what the customer got
 * back: those stay with the team.
 */
function forSeller(report: Report): Report {
  return {
    ...report,
    totals: { ...report.totals, fees: [], receipts: [], refunds: [], commissionsReturned: [], commissionsNet: [] },
    counts: { ...report.counts, receipts: 0 },
    series: report.series.map((series) => ({ ...series, points: series.points.map((point) => ({ ...point, receiptsMinor: 0n })) })),
    sales: report.sales.map((row) => ({ ...row, feesMinor: null })),
    receipts: [],
    refunds: report.refunds.map((row) => ({ ...row, amountMinor: null, commissionReturnedMinor: null })),
  };
}

/** Whether an instant falls in the report's period; exported for the pages and the tests. */
export function inPeriod(report: Pick<Report, "period">, instant: Date): boolean {
  return within(report.period, instant);
}

/** The choices of the filters: sellers and payment methods for the team only. */
export async function getReportFilterOptions(principal: Principal) {
  const admin = principal.kind === "admin";
  if (admin) assertAdministrator(principal);
  else if (principal.kind === "seller") assertCan("viewSellerResource", principal, principal.sellerCompanyId);
  else throw new NotFoundError();
  const db = getDb();
  const [sellers, categories, methods] = await Promise.all([
    admin
      ? db.sellerCompany.findMany({ where: { status: { in: ["ACTIVE", "SUSPENDED", "REJECTED"] } }, select: { id: true, legalName: true, tradeName: true } })
      : Promise.resolve([]),
    db.vehicleCategory.findMany({ orderBy: [{ sortOrder: "asc" }, { code: "asc" }], select: { id: true, labels: true } }),
    admin ? db.paymentMethod.findMany({ orderBy: { code: "asc" }, select: { code: true, labels: true } }) : Promise.resolve([]),
  ]);
  return {
    sellers: sellers.map((seller) => ({ id: seller.id, name: companyName(seller) })).sort((left, right) => left.name.localeCompare(right.name)),
    categories,
    methods,
  };
}
