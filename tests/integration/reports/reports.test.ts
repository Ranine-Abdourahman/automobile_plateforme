/**
 * Dashboards and exports (lot 22) on a reference set of operations: three
 * sales by two sellers, a change of commission rate between them, a delivery,
 * a partial refund, a correction and an executed payout. Every total is
 * checked against the lines behind it, against the sellers' accounts, and
 * against the exports; a seller sees only their own company. Amounts and
 * rates are explicitly fictitious test values.
 *
 * Not in the set: a deposit and a balance. A payment covers the whole order
 * (decision BD-03 of 3 December 2026) and an order is held without a deposit
 * (BD-05): the platform records neither.
 */
import { inflateRawSync } from "node:zlib";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { NotFoundError, ValidationError } from "@/core/errors/app-error";
import { generatePublicReference } from "@/core/references/public-reference";
import { toDisplayCalendarDate } from "@/core/time/display-time";
import { approveRefund, executeRefund, requestRefund, reviewRefund } from "@/modules/aftersales";
import { approvePayout, preparePayout, recordLedgerAdjustment, recordPayoutExecution, startPayout } from "@/modules/finance";
import { ANONYMOUS, type Principal } from "@/modules/identity";
import { type Report, exportReportPdf, exportReportXlsx, getReport, parsePeriod, parseReportFilters } from "@/modules/reports";
import { acceptQuote, confirmPayment, declarePayment, getCustomerDashboard, setPaymentMethod } from "@/modules/sales";
import { createSeller, createValidatedPayoutDetails } from "../fixtures";
import { type AdminPrincipal, admin, quoted, recordTestRate, setUpSettings, verifiedCustomer } from "../customers/helpers";

const db = getDb();
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
/** 1 000 000 less 50 000 of discount, and 30 000 of fees: 950 000 sold, 980 000 paid. */
const EXAMPLE = { price: "1000000", discount: "50000", fees: [{ label: "Livraison", amount: "30000" }] };
let counter = 0;
const next = () => `${Date.now()}-${++counter}`;

beforeEach(async () => {
  await setUpSettings();
  await recordTestRate("5.0000");
  await setPaymentMethod({ code: "mobile_money", labels: { fr: "Mobile money", en: "Mobile money" }, instructions: null, isActive: true });
});

type Seller = Awaited<ReturnType<typeof createSeller>>;

async function paidSale(team: AdminPrincipal, seller: Seller) {
  const sale = await quoted({ seller, quote: EXAMPLE });
  const { orderReference } = await acceptQuote(sale.customer, { requestReference: sale.reference, versionId: sale.versionId });
  const { paymentReference } = await declarePayment(sale.customer, orderReference, { methodCode: "mobile_money", externalReference: `MM-R-${next()}`, proof: null });
  await confirmPayment(team, paymentReference);
  const order = await db.order.findUniqueOrThrow({ where: { reference: orderReference }, select: { id: true, vehicle: { select: { categoryId: true } } } });
  return { ...sale, orderReference, order };
}

function sellerOf(company: Seller): Principal {
  return { kind: "seller", userId: company.user.id, sessionId: "00000000-0000-7000-8000-000000000070", sellerCompanyId: company.id, companyStatus: "ACTIVE" };
}

/** The reference set: A and B for the first seller (rate changed between them), C for the second. */
async function referenceSet() {
  const team = await admin();
  const first = await createSeller();
  const second = await createSeller();

  const a = await paidSale(team, first);
  const c = await paidSale(team, second);
  // The rate changes: B, confirmed afterwards, is withheld at 8 %; A and C keep 5 %.
  await recordTestRate("8.0000", new Date(Date.now() - 1000));
  const b = await paidSale(team, first);

  // A is delivered and paid out to its seller.
  await db.delivery.create({
    data: { orderId: a.order.id, status: "DELIVERED", deliveredAt: new Date(), recipientName: "Destinataire fictif", deliveryConfirmedById: team.userId, proofJustification: "Remise fictive (test)" },
  });
  await createValidatedPayoutDetails(first);
  const { reference: payout } = await preparePayout(team, first.id, "DJF");
  await approvePayout(team, payout);
  await startPayout(team, payout);
  await recordPayoutExecution(team, payout, { executionReference: `VIR-${next()}`, amount: "902500", proof: { originalName: "virement.png", data: PNG } });

  // C is refunded in part: 196 000 of 980 000, a fifth.
  const { reference: refund } = await requestRefund(team, c.orderReference, { amount: "196000", reason: "Remboursement partiel fictif (test)" });
  await reviewRefund(team, refund);
  await approveRefund(team, refund);
  await executeRefund(team, refund, { executionReference: `REMB-${next()}`, amount: "196000", proof: { originalName: "transfert.png", data: PNG } });

  // A correction against the second seller, about no sale.
  await recordLedgerAdjustment(team, second.id, { currencyCode: "DJF", amount: "5000", direction: "debit", reason: "Correction fictive (test)", orderReference: "" });

  return { team, first, second, a, b, c, payout, refund };
}

/** From yesterday to tomorrow in Djibouti: the operations of the test, whatever the hour. */
function aroundToday() {
  const day = 86_400_000;
  return parsePeriod({ kind: "range", from: toDisplayCalendarDate(new Date(Date.now() - day)), to: toDisplayCalendarDate(new Date(Date.now() + day)) });
}

const djf = (values: { currencyCode: string; amountMinor: bigint }[]) => values.find((value) => value.currencyCode === "DJF")?.amountMinor ?? 0n;
const sum = <T>(rows: T[], amount: (row: T) => bigint | null) => rows.reduce((total, row) => total + (amount(row) ?? 0n), 0n);

/** The text of every part of an .xlsx file, read back with the ZIP format itself. */
function unzipText(data: Buffer): Record<string, string> {
  const parts: Record<string, string> = {};
  let offset = 0;
  while (data.readUInt32LE(offset) === 0x04034b50) {
    const size = data.readUInt32LE(offset + 18);
    const nameLength = data.readUInt16LE(offset + 26);
    const extra = data.readUInt16LE(offset + 28);
    const name = data.subarray(offset + 30, offset + 30 + nameLength).toString("utf8");
    const start = offset + 30 + nameLength + extra;
    parts[name] = inflateRawSync(data.subarray(start, start + size)).toString("utf8");
    offset = start + size;
  }
  return parts;
}

describe("the team's report on the reference set (lot 22)", () => {
  it("keeps sales, receipts, commissions and payouts apart, each from its own operations", async () => {
    const { team } = await referenceSet();
    const report = await getReport(team, aroundToday(), {});
    const totals = report.totals;

    expect(djf(totals.sales)).toBe(2_850_000n);
    expect(djf(totals.fees)).toBe(90_000n);
    expect(djf(totals.receipts)).toBe(2_940_000n);
    expect(djf(totals.refunds)).toBe(196_000n);
    // 5 % of A and C, 8 % of B: the rate of each sale stays the one of its day.
    expect(djf(totals.commissionsWithheld)).toBe(47_500n + 47_500n + 76_000n);
    expect(djf(totals.commissionsReturned)).toBe(9_500n);
    expect(djf(totals.commissionsNet)).toBe(161_500n);
    expect(djf(totals.refundShares)).toBe(-180_500n);
    expect(djf(totals.adjustments)).toBe(-5_000n);
    expect(djf(totals.sellerNet)).toBe(2_493_500n);
    expect(djf(totals.payoutsExecuted)).toBe(902_500n);
    expect(report.counts).toEqual({ sales: 3, receipts: 3, refunds: 1, payouts: 1, adjustments: 1 });
    expect(report.sales.map((row) => row.ratePercent).sort()).toEqual(["5.0000", "5.0000", "8.0000"]);
  });

  it("reconciles every total with its lines, the receipts with the sales and fees, and the sellers' net with their accounts", async () => {
    const { team } = await referenceSet();
    const report = await getReport(team, aroundToday(), {});
    const totals = report.totals;

    expect(sum(report.sales, (row) => row.saleMinor)).toBe(djf(totals.sales));
    expect(sum(report.sales, (row) => row.commissionMinor)).toBe(djf(totals.commissionsWithheld));
    expect(sum(report.receipts, (row) => row.amountMinor)).toBe(djf(totals.receipts));
    expect(sum(report.refunds, (row) => row.amountMinor)).toBe(djf(totals.refunds));
    expect(sum(report.payouts, (row) => row.amountMinor)).toBe(djf(totals.payoutsExecuted));
    // A payment covers its order: what came in is the sales plus the fees.
    expect(djf(totals.receipts) - djf(totals.sales) - djf(totals.fees)).toBe(0n);
    // The commission returned is the platform's view of the refund line written to the seller's account.
    const ledger = await db.sellerLedgerEntry.aggregate({ _sum: { amountMinor: true } });
    expect(djf(totals.sellerNet)).toBe(ledger._sum.amountMinor);
    expect(djf(totals.refunds) * 950_000n / 980_000n - djf(totals.commissionsReturned)).toBe(-djf(totals.refundShares));
  });

  it("states where the sums stand now: waiting for delivery, owed by a seller, paid", async () => {
    const { team, first, second } = await referenceSet();
    const report = await getReport(team, aroundToday(), {});

    expect(djf(report.totals.notEligibleNow)).toBe(874_000n + 722_000n);
    expect(djf(report.totals.sellerDebtsNow)).toBe(5_000n);
    expect(djf(report.totals.eligibleNow)).toBe(0n);
    const name = async (id: string) => (await db.sellerCompany.findUniqueOrThrow({ where: { id }, select: { legalName: true } })).legalName;
    expect(report.balances).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sellerName: await name(first.id), paidMinor: 902_500n, notEligibleMinor: 874_000n }),
        expect.objectContaining({ sellerName: await name(second.id), eligibleMinor: -5_000n, notEligibleMinor: 722_000n }),
      ]),
    );
    expect(report.deliveries).toMatchObject({ delivered: 1, openNow: 0 });
    // A paid order sells its unit (lot 15): the three units are sold.
    expect(report.listings).toMatchObject({ soldNow: 3, reservedNow: 0 });
  });

  it("filters by seller, category, payment method and order status, and refuses what does not exist", async () => {
    const { team, second, a } = await referenceSet();
    const period = aroundToday();

    const bySeller = await getReport(team, period, await parseReportFilters(team, { seller: second.id }));
    expect(djf(bySeller.totals.sales)).toBe(950_000n);
    expect(bySeller.payouts).toEqual([]);
    expect(bySeller.admissions).toBeNull();
    const byCategory = await getReport(team, period, await parseReportFilters(team, { category: a.order.vehicle.categoryId }));
    expect(byCategory.sales.map((row) => row.orderReference)).toEqual([a.orderReference]);
    const byMethod = await getReport(team, period, await parseReportFilters(team, { method: "mobile_money" }));
    expect(byMethod.counts.receipts).toBe(3);
    const cancelled = await getReport(team, period, await parseReportFilters(team, { status: "CANCELLED" }));
    expect(cancelled.counts.sales).toBe(0);

    await expect(parseReportFilters(team, { seller: "00000000-0000-7000-8000-000000000000" })).rejects.toBeInstanceOf(ValidationError);
    await expect(parseReportFilters(team, { method: "cheque" })).rejects.toBeInstanceOf(ValidationError);
    await expect(parseReportFilters(team, { status: "PAID" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("counts nothing outside the period, while the position now stays", async () => {
    const { team } = await referenceSet();
    const report = await getReport(team, parsePeriod({ kind: "year", year: "2025" }), {});

    expect(report.counts).toEqual({ sales: 0, receipts: 0, refunds: 0, payouts: 0, adjustments: 0 });
    expect(report.totals.sales).toEqual([]);
    expect(djf(report.totals.sellerDebtsNow)).toBe(5_000n);
  });
});

describe("a seller's report (lot 22)", () => {
  it("covers their own company only, even when another seller is asked for", async () => {
    const { first, second, a, b, c } = await referenceSet();
    const seller = sellerOf(first);
    const period = aroundToday();

    const filters = await parseReportFilters(seller, { seller: second.id });
    expect(filters.sellerCompanyId).toBe(first.id);
    const report = await getReport(seller, period, { sellerCompanyId: second.id });

    expect(report.scope.sellerCompanyId).toBe(first.id);
    expect(report.sales.map((row) => row.orderReference).sort()).toEqual([a.orderReference, b.orderReference].sort());
    expect(report.sales.map((row) => row.orderReference)).not.toContain(c.orderReference);
    const companies = await db.sellerCompany.findMany({ where: { id: { in: [first.id, second.id] } }, select: { id: true, legalName: true } });
    const nameOf = (id: string) => companies.find((company) => company.id === id)?.legalName;
    expect(report.balances.map((row) => row.sellerName)).toEqual([nameOf(first.id)]);
    expect(djf(report.totals.sales)).toBe(1_900_000n);
    expect(djf(report.totals.commissionsWithheld)).toBe(123_500n);
    expect(djf(report.totals.sellerNet)).toBe(1_776_500n);
    expect(djf(report.totals.payoutsExecuted)).toBe(902_500n);
    expect(djf(report.totals.notEligibleNow)).toBe(874_000n);
  });

  it("matches the team's report filtered on that seller, without what the team keeps for itself", async () => {
    const { team, first } = await referenceSet();
    const period = aroundToday();
    const own = await getReport(sellerOf(first), period, {});
    const teamView = await getReport(team, period, { sellerCompanyId: first.id });

    for (const key of ["sales", "commissionsWithheld", "sellerNet", "payoutsExecuted", "notEligibleNow"] as const) expect(own.totals[key]).toEqual(teamView.totals[key]);
    expect(own.receipts).toEqual([]);
    expect(own.totals.fees).toEqual([]);
    expect(own.sales.every((row) => row.feesMinor === null)).toBe(true);
    expect(own.admissions).toBeNull();
  });

  it("is closed to customers, visitors, unverified administrators and sellers who may not see their operations", async () => {
    await referenceSet();
    const period = aroundToday();
    const customer = await verifiedCustomer();
    const pending = await createSeller({ status: "PENDING_VALIDATION" });

    await expect(getReport(customer, period, {})).rejects.toBeInstanceOf(NotFoundError);
    await expect(getReport(ANONYMOUS, period, {})).rejects.toBeInstanceOf(NotFoundError);
    await expect(getReport({ ...(await admin()), secondFactor: "required" }, period, {})).rejects.toThrow();
    await expect(getReport({ kind: "seller", userId: pending.user.id, sessionId: "00000000-0000-7000-8000-000000000071", sellerCompanyId: pending.id, companyStatus: "PENDING_VALIDATION" }, period, {})).rejects.toThrow();
  });
});

describe("the exports (lot 22)", () => {
  async function exported(report: Report) {
    const parts = unzipText(exportReportXlsx(report, "fr"));
    return { parts, text: Object.values(parts).join("\n") };
  }

  it("carry the period, the scope, the filters, the generation date, the definitions and the same lines", async () => {
    const { team, a, b, c } = await referenceSet();
    const report = await getReport(team, aroundToday(), await parseReportFilters(team, { method: "mobile_money" }));
    const { parts, text } = await exported(report);

    expect(Object.keys(parts)).toEqual(expect.arrayContaining(["[Content_Types].xml", "xl/workbook.xml", "xl/styles.xml", "xl/worksheets/sheet1.xml"]));
    for (const expected of ["Période", "Portée", "Tous les vendeurs", "Moyen de paiement", "Mobile money", "Généré le", "Droits", "Date de référence : confirmation du paiement", "heure de Djibouti"]) {
      expect(text.toLowerCase()).toContain(expected.toLowerCase());
    }
    for (const reference of [a.orderReference, b.orderReference, c.orderReference]) expect(text).toContain(reference);
    // The totals of the workbook are the totals of the screen.
    expect(text).toContain("<v>2850000</v>");
    expect(text).toContain("<v>2940000</v>");
    expect(text).toContain("<v>902500</v>");
  });

  it("give a seller their own lines only, whatever the filters", async () => {
    const { first, second, c } = await referenceSet();
    const report = await getReport(sellerOf(first), aroundToday(), await parseReportFilters(sellerOf(first), { seller: second.id }));
    const { text } = await exported(report);

    expect(text).not.toContain(c.orderReference);
    const other = await db.sellerCompany.findUniqueOrThrow({ where: { id: second.id }, select: { legalName: true } });
    // An exact cell: one name may begin like another.
    expect(text).not.toContain(`>${other.legalName}</t>`);
    expect(text).toContain("Votre société seulement");
    expect(text).not.toContain("<v>2940000</v>");
  });

  it("render the same report as a PDF, in English too", async () => {
    const { team } = await referenceSet();
    const report = await getReport(team, aroundToday(), {});

    for (const locale of ["fr", "en"]) {
      const pdf = await exportReportPdf(report, locale);
      expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
      expect(pdf.length).toBeGreaterThan(2_000);
    }
  });
});

describe("the customer's dashboard (lot 22, RAP-03)", () => {
  it("states what remains to pay, by currency, and the claims still open", async () => {
    const sale = await quoted({ quote: EXAMPLE });
    const { orderReference } = await acceptQuote(sale.customer, { requestReference: sale.reference, versionId: sale.versionId });
    const order = await db.order.findUniqueOrThrow({ where: { reference: orderReference }, select: { id: true, customerId: true } });
    await db.claim.create({ data: { reference: generatePublicReference("claim"), orderId: order.id, customerId: order.customerId, reason: "Réclamation fictive", description: "Test" } });

    const dashboard = await getCustomerDashboard(sale.customer);

    expect(dashboard.amountDue).toEqual([{ currencyCode: "DJF", minorUnitDigits: 0, amountMinor: 980_000n, orders: 1 }]);
    expect(dashboard.openClaims).toBe(1);
    expect((await getCustomerDashboard(await verifiedCustomer())).amountDue).toEqual([]);
  });
});
