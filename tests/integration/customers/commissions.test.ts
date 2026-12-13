/**
 * Commissions and the sellers' accounts (lot 16, decision BD-01 of 3 December
 * 2026): base after the discount, fees excluded, rounding half up, frozen when
 * the payment is confirmed. Every rate here is an explicitly fictitious test
 * value (1 000 000 DJF at 5 %), never a production value.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from "@/core/errors/app-error";
import {
  getCommissionRules,
  getFinanceOverview,
  getOrderCommission,
  getSellerAccount,
  getSellerSale,
  recordCommissionRate,
  recordLedgerAdjustment,
} from "@/modules/finance";
import type { Principal } from "@/modules/identity";
import { acceptQuote, confirmPayment, declarePayment, getOwnOrder, setPaymentMethod } from "@/modules/sales";
import { refundData } from "../fixtures";
import { type AdminPrincipal, HOUR, admin, quoted, recordTestRate, setUpSettings } from "./helpers";

const db = getDb();
type QuoteOverrides = NonNullable<Parameters<typeof quoted>[0]>["quote"];
let transaction = 0;
const nextTransaction = () => `MM-C-${Date.now()}-${++transaction}`;

beforeEach(async () => {
  await setUpSettings();
  await setPaymentMethod({ code: "mobile_money", labels: { fr: "Mobile money", en: "Mobile money" }, instructions: null, isActive: true });
});

/** The fictitious example of the lot: 1 000 000 DJF, a discount of 50 000, a delivery fee of 30 000. */
const EXAMPLE = { price: "1000000", discount: "50000", fees: [{ label: "Livraison", amount: "30000" }] };

function sellerOf(vehicle: Awaited<ReturnType<typeof quoted>>["vehicle"]): Principal {
  return { kind: "seller", userId: vehicle.seller.user.id, sessionId: "00000000-0000-7000-8000-000000000040", sellerCompanyId: vehicle.seller.id, companyStatus: "ACTIVE" };
}

/** A sale whose payment is declared, waiting for the team. */
async function declaredSale(quote: QuoteOverrides = EXAMPLE) {
  const setup = await quoted({ quote });
  const { orderReference } = await acceptQuote(setup.customer, { requestReference: setup.reference, versionId: setup.versionId });
  const { paymentReference } = await declarePayment(setup.customer, orderReference, { methodCode: "mobile_money", externalReference: nextTransaction(), proof: null });
  return { ...setup, orderReference, paymentReference, seller: sellerOf(setup.vehicle) };
}

async function paidSale(team: AdminPrincipal, quote?: QuoteOverrides, now?: Date) {
  const sale = await declaredSale(quote);
  await confirmPayment(team, sale.paymentReference, now);
  return sale;
}

describe("freezing the commission at the confirmation of the payment", () => {
  it("withholds 5 % of the price after the discount, without the delivery fee, and credits the seller with the rest", async () => {
    await recordTestRate("5.0000");
    const team = await admin();
    const sale = await paidSale(team);

    const detail = await getSellerSale(sale.seller, sale.orderReference);
    expect(detail.commission).toMatchObject({ rate: 50_000n, baseAmountMinor: 950_000n, commissionAmountMinor: 47_500n, appliesAfterDiscount: true, includesFees: false, roundingMode: "HALF_UP" });
    expect(detail.lines.map((line) => [line.entryType, line.amountMinor])).toEqual([
      ["SALE", 950_000n],
      ["COMMISSION", -47_500n],
    ]);
    expect(detail).toMatchObject({ saleMinor: 950_000n, feesMinor: 30_000n, netMinor: 902_500n });
    // The order itself still says what the customer paid.
    expect((await getOwnOrder(sale.customer, sale.orderReference)).receivedMinor).toBe(980_000n);
  });

  it("reconciles what customers paid with the sellers' sales and the fees the platform keeps", async () => {
    await recordTestRate("5.0000");
    const team = await admin();
    await paidSale(team);
    await paidSale(team, { price: "500001", discount: "", fees: [] });

    const overview = await getFinanceOverview(team);
    expect(overview.currencies).toEqual([
      expect.objectContaining({
        currencyCode: "DJF",
        receivedMinor: 1_480_001n,
        saleMinor: 1_450_001n,
        feesMinor: 30_000n,
        // 47 500 + 25 000,05 rounded half up to 25 000.
        commissionMinor: 72_500n,
        netMinor: 1_377_501n,
        platformRevenueMinor: 102_500n,
        unreconciledMinor: 0n,
      }),
    ]);
    expect(overview.sellers).toHaveLength(2);
  });

  it("refuses the confirmation while no rate is in force, and leaves the payment waiting", async () => {
    const team = await admin();
    const sale = await declaredSale();

    await expect(confirmPayment(team, sale.paymentReference)).rejects.toBeInstanceOf(BusinessRuleError);

    expect((await db.payment.findUniqueOrThrow({ where: { reference: sale.paymentReference } })).status).toBe("PENDING");
    expect((await getOwnOrder(sale.customer, sale.orderReference)).status).toBe("AWAITING_PAYMENT");
    expect(await db.sellerLedgerEntry.count()).toBe(0);
  });

  it("writes the lines of a sale once, however many times its payment is confirmed", async () => {
    await recordTestRate("5.0000");
    const team = await admin();
    const sale = await paidSale(team);

    await confirmPayment(team, sale.paymentReference);
    await Promise.allSettled([confirmPayment(team, sale.paymentReference), confirmPayment(team, sale.paymentReference)]);

    expect(await db.commissionSnapshot.count()).toBe(1);
    expect(await db.sellerLedgerEntry.count()).toBe(2);
  });

  it("writes no commission line at a rate of 0 %", async () => {
    await recordTestRate("0.0000");
    const team = await admin();
    const sale = await paidSale(team);

    const detail = await getSellerSale(sale.seller, sale.orderReference);
    expect(detail.lines.map((line) => line.entryType)).toEqual(["SALE"]);
    expect(detail.netMinor).toBe(950_000n);
  });
});

describe("rates over time", () => {
  it("keeps the rate of a past sale when the rate changes, and applies the new rate to the next sale", async () => {
    await recordTestRate("5.0000");
    const team = await admin();
    const first = await paidSale(team);

    await recordCommissionRate(team, { ratePercent: "7,5", effectiveFrom: null, reason: "Taux fictif (test)" });
    const second = await paidSale(team);

    expect((await getSellerSale(first.seller, first.orderReference)).commission).toMatchObject({ rate: 50_000n, commissionAmountMinor: 47_500n });
    expect((await getSellerSale(second.seller, second.orderReference)).commission).toMatchObject({ rate: 75_000n, commissionAmountMinor: 71_250n });
    const rules = await getCommissionRules(team);
    expect(rules.current?.rate).toBe(75_000n);
    expect(rules.past.map((rule) => rule.rate)).toEqual([50_000n]);
  });

  it("applies a rate recorded for later only from its date", async () => {
    await recordTestRate("5.0000");
    const team = await admin();
    const start = new Date(Date.now() + 2 * HOUR);
    await recordCommissionRate(team, { ratePercent: "10", effectiveFrom: start, reason: "Taux fictif (test)" });

    const before = await paidSale(team);
    const after = await paidSale(team, EXAMPLE, new Date(start.getTime() + HOUR));

    expect((await getOrderCommission(team, (await db.order.findUniqueOrThrow({ where: { reference: before.orderReference } })).id))?.rate).toBe(50_000n);
    expect((await getOrderCommission(team, (await db.order.findUniqueOrThrow({ where: { reference: after.orderReference } })).id))?.commissionMinor).toBe(95_000n);
    expect((await getCommissionRules(team)).upcoming.map((rule) => rule.rate)).toEqual([100_000n]);
  });

  it("applies an exception recorded for one seller to that seller only", async () => {
    await recordTestRate("5.0000");
    const team = await admin();
    const sale = await declaredSale();
    await db.commissionRule.create({
      data: { sellerCompanyId: sale.vehicle.seller.id, ratePercent: "3.0000", appliesAfterDiscount: true, includesFees: false, roundingMode: "HALF_UP", effectiveFrom: new Date("2026-06-01T00:00:00Z"), createdById: team.userId },
    });
    const other = await paidSale(team);
    await confirmPayment(team, sale.paymentReference);

    expect((await getSellerSale(sale.seller, sale.orderReference)).commission?.commissionAmountMinor).toBe(28_500n);
    expect((await getSellerSale(other.seller, other.orderReference)).commission?.commissionAmountMinor).toBe(47_500n);
  });

  it("refuses a rate out of range, more than four decimals, a past date, and a second rate on the same date", async () => {
    const team = await admin();
    const fields = async (input: Parameters<typeof recordCommissionRate>[1]) =>
      Object.keys(((await recordCommissionRate(team, input).catch((e: unknown) => e)) as ValidationError).fieldErrors);

    expect(await fields({ ratePercent: "100.5", effectiveFrom: null, reason: "Taux fictif (test)" })).toEqual(["ratePercent"]);
    expect(await fields({ ratePercent: "5.12345", effectiveFrom: null, reason: "Taux fictif (test)" })).toEqual(["ratePercent"]);
    expect(await fields({ ratePercent: "5", effectiveFrom: new Date(Date.now() - HOUR), reason: "Taux fictif (test)" })).toEqual(["effectiveFrom"]);
    const later = new Date(Date.now() + HOUR);
    await recordCommissionRate(team, { ratePercent: "5", effectiveFrom: later, reason: "Taux fictif (test)" });
    expect(await fields({ ratePercent: "6", effectiveFrom: later, reason: "Taux fictif (test)" })).toEqual(["effectiveFrom"]);
    // Lot 23: a new rate is a sensitive change, recorded with its reason.
    expect(await fields({ ratePercent: "6", effectiveFrom: null, reason: "  " })).toEqual(["reason"]);
  });

  it("lets only the team record a rate", async () => {
    const sale = await declaredSale();
    await expect(recordCommissionRate(sale.seller, { ratePercent: "1", effectiveFrom: null, reason: "Taux fictif (test)" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(recordCommissionRate(sale.customer, { ratePercent: "1", effectiveFrom: null, reason: "Taux fictif (test)" })).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("corrections and refunds", () => {
  it("keeps the frozen commission after a refund and corrects the account by an adjustment with its reason", async () => {
    await recordTestRate("5.0000");
    const team = await admin();
    const sale = await paidSale(team);
    const payment = await db.payment.findUniqueOrThrow({ where: { reference: sale.paymentReference } });
    // A partial refund recorded by the team; its effect on the seller is decision BD-06 (lot 19).
    await db.refund.create({ data: refundData(payment, team.userId, { amountMinor: 100_000n }) });

    const before = await getSellerSale(sale.seller, sale.orderReference);
    expect(before.commission?.commissionAmountMinor).toBe(47_500n);
    expect(before.netMinor).toBe(902_500n);

    await recordLedgerAdjustment(team, sale.vehicle.seller.id, { currencyCode: "DJF", amount: "95 000", direction: "debit", reason: "Remboursement partiel fictif", orderReference: sale.orderReference });
    await recordLedgerAdjustment(team, sale.vehicle.seller.id, { currencyCode: "DJF", amount: "5000", direction: "credit", reason: "Commission rendue sur la part remboursée", orderReference: sale.orderReference });

    const account = await getSellerAccount(sale.seller, sale.vehicle.seller.id);
    expect(account.totals).toEqual([
      expect.objectContaining({ currencyCode: "DJF", saleMinor: 950_000n, commissionMinor: 47_500n, adjustmentMinor: -90_000n, netMinor: 812_500n }),
    ]);
    expect(account.lines[0]).toMatchObject({ entryType: "ADJUSTMENT", amountMinor: 5_000n, description: "Commission rendue sur la part remboursée", orderReference: sale.orderReference });
    // The lines already written did not change.
    expect((await getSellerSale(sale.seller, sale.orderReference)).lines.slice(0, 2).map((line) => line.amountMinor)).toEqual([950_000n, -47_500n]);
  });

  it("refuses a correction without reason, of zero, about another seller's order, or submitted twice", async () => {
    await recordTestRate("5.0000");
    const team = await admin();
    const sale = await paidSale(team);
    const other = await paidSale(team);
    const company = sale.vehicle.seller.id;
    const input = { currencyCode: "DJF", amount: "1000", direction: "credit" as const, reason: "Geste commercial fictif", orderReference: "" };
    const fields = async (overrides: Partial<typeof input>) =>
      Object.keys(((await recordLedgerAdjustment(team, company, { ...input, ...overrides }).catch((e: unknown) => e)) as ValidationError).fieldErrors);

    expect(await fields({ reason: "  " })).toEqual(["reason"]);
    expect(await fields({ amount: "0" })).toEqual(["amount"]);
    expect(await fields({ amount: "10,5" })).toEqual(["amount"]);
    expect(await fields({ orderReference: other.orderReference })).toEqual(["orderReference"]);

    await recordLedgerAdjustment(team, company, input);
    await expect(recordLedgerAdjustment(team, company, input)).rejects.toBeInstanceOf(ConflictError);
    await expect(recordLedgerAdjustment(sale.seller, company, input)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("what the seller sees", () => {
  it("keeps each seller to their own sales and account", async () => {
    await recordTestRate("5.0000");
    const team = await admin();
    const mine = await paidSale(team);
    const theirs = await paidSale(team);

    await expect(getSellerSale(mine.seller, theirs.orderReference)).rejects.toBeInstanceOf(NotFoundError);
    await expect(getSellerAccount(mine.seller, theirs.vehicle.seller.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(getSellerSale(team, mine.orderReference)).rejects.toBeInstanceOf(NotFoundError);
    const sale = await getSellerSale(mine.seller, mine.orderReference);
    expect(Object.keys(sale)).not.toContain("customerSnapshot");
  });

  it("shows no commission before the payment is confirmed", async () => {
    await recordTestRate("5.0000");
    const sale = await declaredSale();

    const detail = await getSellerSale(sale.seller, sale.orderReference);
    expect(detail).toMatchObject({ commission: null, lines: [], netMinor: 0n, paidAt: null });
  });
});
