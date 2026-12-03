import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { readConstraintViolation } from "@/core/db/constraint-violation";
import { isWriteConflict } from "@/core/db/write-conflict";
import {
  SQLSTATE,
  type SaleFixture,
  allocationData,
  createConfirmedPayment,
  createCurrency,
  createPaymentMethod,
  createPayout,
  createPayoutDetails,
  createValidatedPayoutDetails,
  createSale,
  createSaleEntry,
  createSeller,
  createStoredFile,
  paymentData,
  refundData,
  rejections,
  runConcurrently,
  violation,
} from "../fixtures";

const db = getDb();

describe("payments", () => {
  it("stay pending when only a proof was submitted: a proof is not a receipt of funds", async () => {
    const sale = await createSale();
    const proof = await createStoredFile();

    const payment = await db.payment.create({ data: await paymentData(sale, { proofFileId: proof.id }) });

    expect(payment.status).toBe("PENDING");
    expect(payment.confirmedAt).toBeNull();
  });

  it("cannot be confirmed without the administrator and the date of confirmation", async () => {
    const sale = await createSale();

    const refused = await violation(
      db.payment.create({ data: await paymentData(sale, { status: "CONFIRMED", externalReference: "VIR-1" }) }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "payments_confirmation_check" });
  });

  it("cannot be confirmed without a bank or provider reference", async () => {
    const sale = await createSale();

    const refused = await violation(
      db.payment.create({
        data: await paymentData(sale, { status: "CONFIRMED", confirmedById: sale.admin.id, confirmedAt: new Date() }),
      }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "payments_confirmed_reference_check" });
  });

  it("are in the currency of their order", async () => {
    const sale = await createSale();
    await createCurrency("USD", 2);

    const refused = await violation(db.payment.create({ data: await paymentData(sale, { currencyCode: "USD" }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "payments_order_id_currency_code_fkey" });
  });

  it("refuse an amount that is not positive", async () => {
    const sale = await createSale();

    const refused = await violation(db.payment.create({ data: await paymentData(sale, { amountMinor: 0n }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "payments_amount_check" });
  });

  it("cannot be recorded without a configured payment method", async () => {
    const sale = await createSale();

    const refused = await violation(
      db.payment.create({
        data: await paymentData(sale, { paymentMethodId: "018f0000-0000-7000-8000-000000000000" }),
      }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "payments_payment_method_id_fkey" });
  });

  it("refuse the same bank reference twice for one method, even on another order", async () => {
    const method = await createPaymentMethod();
    const first = await createSale();
    const second = await createSale();
    await createConfirmedPayment(first, { paymentMethodId: method.id, externalReference: "VIR-2026-0001" });

    const refused = await violation(
      db.payment.create({
        data: await paymentData(second, { paymentMethodId: method.id, externalReference: "VIR-2026-0001" }),
      }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "payments_method_external_reference_key" });
  });

  it("accept a reference again once the first record was rejected", async () => {
    const method = await createPaymentMethod();
    const sale = await createSale();
    const reference = { paymentMethodId: method.id, externalReference: "VIR-2026-0002" };
    await db.payment.create({ data: await paymentData(sale, { ...reference, status: "REJECTED" }) });

    const second = await db.payment.create({ data: await paymentData(sale, reference) });

    expect(second.status).toBe("PENDING");
  });

  it("record one payment only when the same transfer is entered twice at the same moment", async () => {
    const method = await createPaymentMethod();
    const sale = await createSale();
    const first = await paymentData(sale, { paymentMethodId: method.id, externalReference: "VIR-2026-0003" });
    const second = await paymentData(sale, { paymentMethodId: method.id, externalReference: "VIR-2026-0003" });

    const outcomes = await runConcurrently([
      (tx) => tx.payment.create({ data: first }),
      (tx) => tx.payment.create({ data: second }),
    ]);

    expect(rejections(outcomes).map(readConstraintViolation)).toEqual([
      { sqlState: SQLSTATE.unique, constraint: "payments_method_external_reference_key" },
    ]);
    expect(await db.payment.count()).toBe(1);
  });

  it("are not created twice when the same request is replayed", async () => {
    const sale = await createSale();
    await db.payment.create({ data: await paymentData(sale, { idempotencyKey: "requete-1" }) });

    const refused = await violation(db.payment.create({ data: await paymentData(sale, { idempotencyKey: "requete-1" }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "payments_idempotency_key_key" });
  });

  it.each([
    ["the amount", { amountMinor: 5n }],
    ["the bank reference", { externalReference: "AUTRE-REFERENCE" }],
    ["the date of confirmation", { confirmedAt: new Date(0) }],
  ])("keep %s once recorded", async (_label, change) => {
    const payment = await createConfirmedPayment(await createSale());

    const refused = await violation(db.payment.update({ where: { id: payment.id }, data: change }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "payments_write_once" });
  });

  it("stay confirmed once confirmed: a correction is a refund, never an erasure", async () => {
    const payment = await createConfirmedPayment(await createSale());

    const refused = await violation(db.payment.update({ where: { id: payment.id }, data: { status: "PENDING" } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "payments_final_status" });
  });

  it("cannot be moved to another order", async () => {
    const payment = await createConfirmedPayment(await createSale());
    const other = await createSale();

    const refused = await violation(db.payment.update({ where: { id: payment.id }, data: { orderId: other.order.id } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "payments_write_once" });
  });

  it("survive the cancellation of their order, which refunds nothing by itself", async () => {
    const sale = await createSale();
    const payment = await createConfirmedPayment(sale);

    await db.order.update({ where: { id: sale.order.id }, data: { status: "CANCELLED" } });

    expect((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe("CONFIRMED");
    expect(await db.refund.count()).toBe(0);
  });
});

describe("refunds", () => {
  async function paidSale() {
    const sale = await createSale();
    const payment = await createConfirmedPayment(sale);
    return { sale, payment, admin: sale.admin };
  }

  it("need a confirmed payment: a pending payment has nothing to refund", async () => {
    const sale = await createSale();
    const pending = await db.payment.create({ data: await paymentData(sale) });

    const refused = await violation(db.refund.create({ data: refundData(pending, sale.admin.id) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "refunds_payment_confirmed" });
  });

  it("cannot exceed what was received and is still refundable", async () => {
    const { payment, admin } = await paidSale();
    await db.refund.create({ data: refundData(payment, admin.id, { amountMinor: 700_000n }) });

    const refused = await violation(db.refund.create({ data: refundData(payment, admin.id, { amountMinor: 300_001n }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "refunds_within_payment" });
  });

  it("may be partial, up to the exact amount received", async () => {
    const { payment, admin } = await paidSale();
    await db.refund.create({ data: refundData(payment, admin.id, { amountMinor: 700_000n }) });

    const rest = await db.refund.create({ data: refundData(payment, admin.id, { amountMinor: 300_000n }) });

    expect(rest.status).toBe("REQUESTED");
  });

  it("do not count a rejected request against the refundable amount", async () => {
    const { payment, admin } = await paidSale();
    await db.refund.create({ data: refundData(payment, admin.id, { amountMinor: 1_000_000n, status: "REJECTED" }) });

    const accepted = await db.refund.create({ data: refundData(payment, admin.id, { amountMinor: 1_000_000n }) });

    expect(accepted.amountMinor).toBe(1_000_000n);
  });

  it.each(["ReadCommitted", "RepeatableRead", "Serializable"] as const)(
    "never refund more than the payment when two requests arrive at the same moment (%s)",
    async (isolationLevel) => {
      const { payment, admin } = await paidSale();

      const outcomes = await runConcurrently(
        [
          (tx) => tx.refund.create({ data: refundData(payment, admin.id, { amountMinor: 600_000n }) }),
          (tx) => tx.refund.create({ data: refundData(payment, admin.id, { amountMinor: 600_000n }) }),
        ],
        isolationLevel,
      );

      expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
      const [lost] = rejections(outcomes);
      expect(isWriteConflict(lost) || readConstraintViolation(lost)?.constraint === "refunds_within_payment").toBe(true);
      const total = await db.refund.aggregate({ _sum: { amountMinor: true } });
      expect(total._sum.amountMinor).toBe(600_000n);
    },
  );

  it("are in the currency of their payment", async () => {
    const { payment, admin } = await paidSale();
    await createCurrency("USD", 2);

    const refused = await violation(db.refund.create({ data: refundData(payment, admin.id, { currencyCode: "USD" }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "refunds_payment_id_order_id_currency_code_fkey" });
  });

  it("cannot be approved without the administrator who approved", async () => {
    const { payment, admin } = await paidSale();

    const refused = await violation(db.refund.create({ data: refundData(payment, admin.id, { status: "APPROVED" }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "refunds_approval_check" });
  });

  it("are not executed by their approval: execution needs its author, date and reference", async () => {
    const { payment, admin } = await paidSale();
    const approval = { approvedById: admin.id, approvedAt: new Date() };

    const approved = await db.refund.create({ data: refundData(payment, admin.id, { status: "APPROVED", ...approval }) });
    const refused = await violation(db.refund.update({ where: { id: approved.id }, data: { status: "EXECUTED" } }));

    expect(approved.executedAt).toBeNull();
    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "refunds_execution_check" });
  });

  it("cannot be executed twice: the first execution is kept as it is", async () => {
    const { payment, admin } = await paidSale();
    const executed = await db.refund.create({
      data: refundData(payment, admin.id, {
        status: "EXECUTED",
        approvedById: admin.id,
        approvedAt: new Date(),
        executedById: admin.id,
        executedAt: new Date(),
        executionReference: "REMB-0001",
      }),
    });

    const refused = await violation(
      db.refund.update({ where: { id: executed.id }, data: { executedAt: new Date(), executionReference: "REMB-0002" } }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "refunds_write_once" });
  });

  it("cannot reuse the transfer that executed another refund", async () => {
    const { payment, admin } = await paidSale();
    const execution = {
      status: "EXECUTED" as const,
      approvedById: admin.id,
      approvedAt: new Date(),
      executedById: admin.id,
      executedAt: new Date(),
      executionReference: "REMB-0003",
    };
    await db.refund.create({ data: refundData(payment, admin.id, execution) });

    const refused = await violation(db.refund.create({ data: refundData(payment, admin.id, execution) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "refunds_execution_reference_key" });
  });

  it("are not created twice when the same request is replayed", async () => {
    const { payment, admin } = await paidSale();
    await db.refund.create({ data: refundData(payment, admin.id, { idempotencyKey: "requete-1" }) });

    const refused = await violation(db.refund.create({ data: refundData(payment, admin.id, { idempotencyKey: "requete-1" }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "refunds_idempotency_key_key" });
  });
});

describe("commissions", () => {
  async function ruleData(sale: SaleFixture, overrides: Record<string, unknown> = {}) {
    return {
      ratePercent: "5.0000",
      appliesAfterDiscount: true,
      includesFees: false,
      roundingMode: "HALF_UP" as const,
      effectiveFrom: new Date("2026-01-01T00:00:00Z"),
      createdById: sale.admin.id,
      ...overrides,
    };
  }

  async function snapshotData(sale: SaleFixture, overrides: Record<string, unknown> = {}) {
    const rule = await db.commissionRule.create({ data: await ruleData(sale) });
    return {
      orderId: sale.order.id,
      sellerCompanyId: sale.seller.id,
      currencyCode: "DJF",
      commissionRuleId: rule.id,
      ratePercent: rule.ratePercent,
      appliesAfterDiscount: rule.appliesAfterDiscount,
      includesFees: rule.includesFees,
      roundingMode: rule.roundingMode,
      baseAmountMinor: 1_000_000n,
      commissionAmountMinor: 50_000n,
      ...overrides,
    };
  }

  it("refuse a rate outside 0 to 100 percent", async () => {
    const sale = await createSale();

    const refused = await violation(db.commissionRule.create({ data: await ruleData(sale, { ratePercent: "100.0001" }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "commission_rules_rate_check" });
  });

  it("have one default rule per start date", async () => {
    const sale = await createSale();
    await db.commissionRule.create({ data: await ruleData(sale) });

    const refused = await violation(db.commissionRule.create({ data: await ruleData(sale, { ratePercent: "7.5000" }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "commission_rules_default_effective_key" });
  });

  it("have one exception per seller and start date", async () => {
    const sale = await createSale();
    const exception = await ruleData(sale, { sellerCompanyId: sale.seller.id });
    await db.commissionRule.create({ data: exception });

    const refused = await violation(db.commissionRule.create({ data: exception }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "commission_rules_seller_effective_key" });
  });

  it("change a rate by adding a rule: an existing rule is never edited", async () => {
    const sale = await createSale();
    const rule = await db.commissionRule.create({ data: await ruleData(sale) });

    const refused = await violation(db.commissionRule.update({ where: { id: rule.id }, data: { ratePercent: "9.0000" } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "commission_rules_permanent" });
  });

  it("freeze the rate and base of a sale: a later rule does not recalculate it", async () => {
    const sale = await createSale();
    const snapshot = await db.commissionSnapshot.create({ data: await snapshotData(sale) });

    await db.commissionRule.create({
      data: await ruleData(sale, { ratePercent: "12.0000", effectiveFrom: new Date("2027-01-01T00:00:00Z") }),
    });
    const refused = await violation(
      db.commissionSnapshot.update({ where: { id: snapshot.id }, data: { ratePercent: "12.0000", commissionAmountMinor: 120_000n } }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "commission_snapshots_permanent" });
    const kept = await db.commissionSnapshot.findUniqueOrThrow({ where: { id: snapshot.id } });
    expect(kept.ratePercent.toString()).toBe("5");
    expect(kept.commissionAmountMinor).toBe(50_000n);
  });

  it("exist once per sale", async () => {
    const sale = await createSale();
    const data = await snapshotData(sale);
    await db.commissionSnapshot.create({ data });

    const refused = await violation(db.commissionSnapshot.create({ data }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "commission_snapshots_order_id_key" });
  });

  it("name the seller and the currency of the sale", async () => {
    const sale = await createSale();
    const stranger = await createSeller();

    const refused = await violation(
      db.commissionSnapshot.create({ data: await snapshotData(sale, { sellerCompanyId: stranger.id }) }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "commission_snapshots_order_seller_currency_fkey" });
  });

  it("refuse a frozen rate outside 0 to 100 percent", async () => {
    const sale = await createSale();

    const refused = await violation(
      db.commissionSnapshot.create({ data: await snapshotData(sale, { ratePercent: "100.5000" }) }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "commission_snapshots_rate_check" });
  });

  it("are debited once from the seller, even when the request is replayed", async () => {
    const sale = await createSale();
    const snapshot = await db.commissionSnapshot.create({ data: await snapshotData(sale) });
    const line = { entryType: "COMMISSION" as const, amountMinor: -50_000n, commissionSnapshotId: snapshot.id };
    await createSaleEntry(sale, line);

    const refused = await violation(createSaleEntry(sale, line));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "seller_ledger_entries_commission_order_key" });
  });

  it("cannot exceed their base", async () => {
    const sale = await createSale();

    const refused = await violation(
      db.commissionSnapshot.create({ data: await snapshotData(sale, { commissionAmountMinor: 1_000_001n }) }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "commission_snapshots_amounts_check" });
  });

  it("copy the rule they name, a rule of the platform or of the seller of the sale (lot 16)", async () => {
    const sale = await createSale();
    const stranger = await createSeller();
    const theirs = await db.commissionRule.create({ data: await ruleData(sale, { sellerCompanyId: stranger.id }) });

    const data = await snapshotData(sale);
    const otherRate = await violation(db.commissionSnapshot.create({ data: { ...data, ratePercent: "4.0000", commissionAmountMinor: 40_000n } }));
    const otherSeller = await violation(db.commissionSnapshot.create({ data: { ...data, commissionRuleId: theirs.id } }));

    expect(otherRate).toEqual({ sqlState: SQLSTATE.check, constraint: "commission_snapshots_rule_match" });
    expect(otherSeller).toEqual({ sqlState: SQLSTATE.check, constraint: "commission_snapshots_rule_match" });
  });

  it("are withheld at exactly the frozen amount (lot 16)", async () => {
    const sale = await createSale();
    const snapshot = await db.commissionSnapshot.create({ data: await snapshotData(sale) });

    const refused = await violation(createSaleEntry(sale, { entryType: "COMMISSION", amountMinor: -49_999n, commissionSnapshotId: snapshot.id }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_ledger_entries_commission_amount" });
  });
});

describe("seller ledger", () => {
  it("is permanent: a line is neither changed nor removed", async () => {
    const entry = await createSaleEntry(await createSale());

    const changed = await violation(db.sellerLedgerEntry.update({ where: { id: entry.id }, data: { amountMinor: 1n } }));
    const removed = await violation(db.sellerLedgerEntry.delete({ where: { id: entry.id } }));

    expect(changed).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_ledger_entries_permanent" });
    expect(removed).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_ledger_entries_permanent" });
    expect((await db.sellerLedgerEntry.findUniqueOrThrow({ where: { id: entry.id } })).amountMinor).toBe(1_000_000n);
  });

  it("corrects a line with a signed adjustment that states its reason", async () => {
    const sale = await createSale();
    await createSaleEntry(sale);

    const unexplained = await violation(
      db.sellerLedgerEntry.create({
        data: {
          sellerCompanyId: sale.seller.id,
          currencyCode: "DJF",
          entryType: "ADJUSTMENT",
          amountMinor: -25_000n,
          createdById: sale.admin.id,
        },
      }),
    );
    const adjustment = await db.sellerLedgerEntry.create({
      data: {
        sellerCompanyId: sale.seller.id,
        currencyCode: "DJF",
        entryType: "ADJUSTMENT",
        amountMinor: -25_000n,
        description: "Correction fictive",
        createdById: sale.admin.id,
      },
    });

    expect(unexplained).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_ledger_entries_adjustment_check" });
    expect(adjustment.amountMinor).toBe(-25_000n);
    expect(await db.sellerLedgerEntry.count()).toBe(2);
  });

  it("credits a sale and debits a commission: the sign follows the kind of line", async () => {
    const sale = await createSale();

    const refused = await violation(createSaleEntry(sale, { amountMinor: -1_000_000n }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_ledger_entries_sign_check" });
  });

  it("credits a sale once, even when the request is replayed", async () => {
    const sale = await createSale();
    await createSaleEntry(sale);

    const refused = await violation(createSaleEntry(sale));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "seller_ledger_entries_sale_order_key" });
  });

  it("credits the seller of the sale, in the currency of the sale", async () => {
    const sale = await createSale();
    const stranger = await createSeller();

    const refused = await violation(createSaleEntry(sale, { sellerCompanyId: stranger.id }));

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "seller_ledger_entries_order_seller_currency_fkey" });
  });

  it("refuses a commission line that names no commission snapshot", async () => {
    const sale = await createSale();

    const refused = await violation(createSaleEntry(sale, { entryType: "COMMISSION", amountMinor: -50_000n }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_ledger_entries_links_check" });
  });
});

describe("payouts", () => {
  it("start as not eligible: nothing becomes payable by default", async () => {
    const payout = await createPayout(await createSeller());

    expect(payout.status).toBe("NOT_ELIGIBLE");
  });

  it("cannot be approved without the administrator and the payout details used", async () => {
    const refused = await violation(createPayout(await createSeller(), { status: "APPROVED" }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "payouts_approval_check" });
  });

  it("cannot be approved on payout details an administrator has not validated", async () => {
    const seller = await createSeller();
    const pending = await createPayoutDetails(seller);

    const refused = await violation(
      createPayout(seller, { status: "APPROVED", payoutDetailsId: pending.id, approvedById: seller.admin.id, approvedAt: new Date() }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "payouts_details_validated" });
  });

  it("cannot go back before their approval: what was approved cannot be reopened and extended", async () => {
    const seller = await createSeller();
    const details = await createValidatedPayoutDetails(seller);
    const approved = await createPayout(seller, {
      status: "APPROVED",
      payoutDetailsId: details.id,
      approvedById: seller.admin.id,
      approvedAt: new Date(),
    });

    const refused = await violation(db.payout.update({ where: { id: approved.id }, data: { status: "HELD_FOR_REVIEW" } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "payouts_approval_check" });
  });

  it("stay failed once failed: a new attempt is a new payout", async () => {
    const seller = await createSeller();
    const details = await createValidatedPayoutDetails(seller);
    const failed = await createPayout(seller, {
      status: "FAILED",
      payoutDetailsId: details.id,
      approvedById: seller.admin.id,
      approvedAt: new Date(),
    });

    const refused = await violation(db.payout.update({ where: { id: failed.id }, data: { status: "IN_PROGRESS" } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "payouts_final_status" });
  });

  it("are paid to details of the seller itself, never to another seller's", async () => {
    const seller = await createSeller();
    const strangerDetails = await createPayoutDetails(await createSeller());

    const refused = await violation(createPayout(seller, { payoutDetailsId: strangerDetails.id }));

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "payouts_payout_details_id_seller_company_id_fkey" });
  });

  it("are not executed by their approval: execution needs its author, reference, amount and proof", async () => {
    const seller = await createSeller();
    const details = await createValidatedPayoutDetails(seller);
    const approved = await createPayout(seller, {
      status: "APPROVED",
      payoutDetailsId: details.id,
      approvedById: seller.admin.id,
      approvedAt: new Date(),
    });

    const refused = await violation(
      db.payout.update({
        where: { id: approved.id },
        data: { status: "EXECUTED", executedAt: new Date(), executedById: seller.admin.id, executionReference: "REV-0001" },
      }),
    );

    expect(approved.executedAt).toBeNull();
    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "payouts_execution_check" });
  });

  async function executedPayout(executionReference: string) {
    const seller = await createSeller();
    const details = await createValidatedPayoutDetails(seller);
    const proof = await createStoredFile();
    const payout = await createPayout(seller, {
      status: "EXECUTED",
      payoutDetailsId: details.id,
      approvedById: seller.admin.id,
      approvedAt: new Date(),
      executedById: seller.admin.id,
      executedAt: new Date(),
      executionReference,
      executedAmountMinor: 950_000n,
      proofFileId: proof.id,
    });
    return { seller, payout };
  }

  it("keep their execution as recorded: a second execution cannot overwrite the first", async () => {
    const { payout } = await executedPayout("REV-0002");

    const refused = await violation(
      db.payout.update({ where: { id: payout.id }, data: { executionReference: "REV-0003", executedAmountMinor: 1n } }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "payouts_write_once" });
  });

  it("stay executed once executed", async () => {
    const { payout } = await executedPayout("REV-0004");

    const refused = await violation(db.payout.update({ where: { id: payout.id }, data: { status: "FAILED" } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "payouts_execution_check" });
  });

  it("cannot reuse the transfer that executed another payout", async () => {
    await executedPayout("REV-0005");

    const refused = await violation(executedPayout("REV-0005"));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "payouts_execution_reference_key" });
  });

  it("are not created twice when the same request is replayed", async () => {
    const seller = await createSeller();
    await createPayout(seller, { idempotencyKey: "requete-1" });

    const refused = await violation(createPayout(seller, { idempotencyKey: "requete-1" }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "payouts_idempotency_key_key" });
  });
});

describe("payout allocations", () => {
  async function entryAndPayouts() {
    const sale = await createSale();
    const entry = await createSaleEntry(sale);
    const first = await createPayout(sale.seller);
    const second = await createPayout(sale.seller);
    return { sale, entry, first, second };
  }

  it("put a ledger line in one live payout at most", async () => {
    const { entry, first, second } = await entryAndPayouts();
    await db.payoutAllocation.create({ data: allocationData(first, entry) });

    const refused = await violation(db.payoutAllocation.create({ data: allocationData(second, entry) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "payout_allocations_live_entry_key" });
  });

  it("put a ledger line in one payout only when two payouts take it at the same moment", async () => {
    const { entry, first, second } = await entryAndPayouts();

    const outcomes = await runConcurrently([
      (tx) => tx.payoutAllocation.create({ data: allocationData(first, entry) }),
      (tx) => tx.payoutAllocation.create({ data: allocationData(second, entry) }),
    ]);

    expect(rejections(outcomes).map(readConstraintViolation)).toEqual([
      { sqlState: SQLSTATE.unique, constraint: "payout_allocations_live_entry_key" },
    ]);
    expect(await db.payoutAllocation.count({ where: { ledgerEntryId: entry.id, releasedAt: null } })).toBe(1);
  });

  it("release the lines of a failed payout for a new one, and keep the history", async () => {
    const { sale, entry, first, second } = await entryAndPayouts();
    const details = await createValidatedPayoutDetails(sale.seller);
    const allocation = await db.payoutAllocation.create({ data: allocationData(first, entry) });
    await db.payout.update({
      where: { id: first.id },
      data: { status: "FAILED", payoutDetailsId: details.id, approvedById: sale.admin.id, approvedAt: new Date() },
    });

    await db.payoutAllocation.update({
      where: { id: allocation.id },
      data: { releasedAt: new Date(), releaseReason: "Virement rejeté par la banque (fictif)" },
    });
    await db.payoutAllocation.create({ data: allocationData(second, entry) });

    expect(await db.payoutAllocation.count({ where: { ledgerEntryId: entry.id } })).toBe(2);
    expect(await db.payoutAllocation.count({ where: { ledgerEntryId: entry.id, releasedAt: null } })).toBe(1);
  });

  it.each(["APPROVED", "IN_PROGRESS", "EXECUTED"] as const)(
    "never release a line of a payout that is %s: what is approved is paid in full, or fails as a whole",
    async (status) => {
      const { sale, entry, first } = await entryAndPayouts();
      const details = await createValidatedPayoutDetails(sale.seller);
      const proof = await createStoredFile();
      const allocation = await db.payoutAllocation.create({ data: allocationData(first, entry) });
      const approval = { payoutDetailsId: details.id, approvedById: sale.admin.id, approvedAt: new Date() };
      const execution = {
        executedById: sale.admin.id,
        executedAt: new Date(),
        executionReference: "REV-0100",
        executedAmountMinor: 1_000_000n,
        proofFileId: proof.id,
      };
      await db.payout.update({
        where: { id: first.id },
        data: { status, ...approval, ...(status === "EXECUTED" ? execution : {}) },
      });

      const refused = await violation(
        db.payoutAllocation.update({ where: { id: allocation.id }, data: { releasedAt: new Date(), releaseReason: "Erreur" } }),
      );

      expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "payout_allocations_release_allowed" });
    },
  );

  it("cannot be added to a payout that is already approved: what is paid is what was approved", async () => {
    const { sale, entry, first } = await entryAndPayouts();
    const details = await createValidatedPayoutDetails(sale.seller);
    await db.payout.update({
      where: { id: first.id },
      data: { status: "APPROVED", payoutDetailsId: details.id, approvedById: sale.admin.id, approvedAt: new Date() },
    });

    const refused = await violation(db.payoutAllocation.create({ data: allocationData(first, entry) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "payout_allocations_payout_open" });
  });

  it("cover lines of the payout's own seller only", async () => {
    const { entry } = await entryAndPayouts();
    const strangerPayout = await createPayout(await createSeller());

    const refused = await violation(db.payoutAllocation.create({ data: allocationData(strangerPayout, entry) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "payout_allocations_entry_seller_currency_fkey" });
  });

  it("cover lines in the payout's own currency only", async () => {
    const { sale, entry } = await entryAndPayouts();
    await createCurrency("USD", 2);
    const dollarPayout = await createPayout(sale.seller, { currencyCode: "USD" });

    const refused = await violation(db.payoutAllocation.create({ data: allocationData(dollarPayout, entry) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "payout_allocations_entry_seller_currency_fkey" });
  });

  it("are never deleted, and a release is never undone", async () => {
    const { entry, first } = await entryAndPayouts();
    const allocation = await db.payoutAllocation.create({ data: allocationData(first, entry) });
    await db.payoutAllocation.update({ where: { id: allocation.id }, data: { releasedAt: new Date(), releaseReason: "Retrait" } });

    const removed = await violation(db.payoutAllocation.delete({ where: { id: allocation.id } }));
    const revived = await violation(
      db.payoutAllocation.update({ where: { id: allocation.id }, data: { releasedAt: null, releaseReason: null } }),
    );

    expect(removed).toEqual({ sqlState: SQLSTATE.check, constraint: "payout_allocations_permanent" });
    expect(revived).toEqual({ sqlState: SQLSTATE.check, constraint: "payout_allocations_write_once" });
  });
});
