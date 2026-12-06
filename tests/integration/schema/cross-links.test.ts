/**
 * A row that names two other rows names rows of the same sale, the same
 * customer and the same seller. These are the isolation rules between parties
 * that the database enforces by itself.
 */
import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { generatePublicReference } from "@/core/references/public-reference";
import {
  SQLSTATE,
  type SaleFixture,
  createConfirmedPayment,
  createCurrency,
  createCustomer,
  createPayout,
  createSale,
  createSaleEntry,
  createStoredFile,
  createVehicle,
  orderData,
  executedRefundData,
  refundData,
  violation,
} from "../fixtures";

const db = getDb();

async function commissionSnapshot(sale: SaleFixture) {
  const rule = await db.commissionRule.create({
    data: {
      ratePercent: "5.0000",
      appliesAfterDiscount: true,
      includesFees: false,
      roundingMode: "HALF_UP",
      effectiveFrom: new Date(Date.UTC(2026, 0, 1) + (await db.commissionRule.count()) * 1000),
      createdById: sale.admin.id,
    },
  });
  return db.commissionSnapshot.create({
    data: {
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
    },
  });
}

async function refundOf(sale: SaleFixture) {
  return db.refund.create({ data: executedRefundData(await createConfirmedPayment(sale), sale.admin.id) });
}

async function claimOf(sale: SaleFixture) {
  return db.claim.create({
    data: {
      reference: generatePublicReference("claim"),
      orderId: sale.order.id,
      customerId: sale.customer.id,
      reason: "Motif fictif",
      description: "Description fictive",
    },
  });
}

async function quoteWithVersion(overrides: { currencyCode?: string; accepted?: boolean } = {}) {
  const vehicle = await createVehicle();
  const customer = await createCustomer();
  const quote = await db.quote.create({
    data: {
      reference: generatePublicReference("quote"),
      customerId: customer.id,
      vehicleId: vehicle.id,
      sellerCompanyId: vehicle.seller.id,
    },
  });
  const version = await db.quoteVersion.create({
    data: {
      quoteId: quote.id,
      versionNumber: 1,
      ...(overrides.accepted === false
        ? { status: "WITHDRAWN" as const }
        : { status: "ACCEPTED" as const, sentAt: new Date(), acceptedAt: new Date() }),
      currencyCode: overrides.currencyCode ?? "DJF",
      vehiclePriceAmountMinor: 1_000_000n,
      createdById: vehicle.seller.admin.id,
    },
  });
  return { vehicle, customer, quote, version };
}

describe("seller ledger lines", () => {
  it("name the commission of their own sale, not the commission of another sale", async () => {
    const mine = await createSale();
    const theirs = await createSale();
    const theirSnapshot = await commissionSnapshot(theirs);

    const refused = await violation(
      createSaleEntry(mine, { entryType: "COMMISSION", amountMinor: -50_000n, commissionSnapshotId: theirSnapshot.id }),
    );

    expect(refused).toEqual({
      sqlState: SQLSTATE.foreignKey,
      constraint: "seller_ledger_entries_commission_snapshot_id_order_id_fkey",
    });
  });

  it("name a refund of their own sale, not a refund of another seller's sale", async () => {
    const mine = await createSale();
    const theirRefund = await refundOf(await createSale());

    const refused = await violation(
      createSaleEntry(mine, { entryType: "REFUND", amountMinor: -100_000n, refundId: theirRefund.id }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "seller_ledger_entries_refund_id_order_id_fkey" });
  });
});

describe("refunds", () => {
  it("belong to the order of their payment", async () => {
    const sale = await createSale();
    const other = await createSale();
    const payment = await createConfirmedPayment(sale);

    const refused = await violation(
      db.refund.create({ data: refundData(payment, sale.admin.id, { orderId: other.order.id }) }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "refunds_payment_id_order_id_currency_code_fkey" });
  });

  it("follow a claim about the same order, not a claim about another order", async () => {
    const sale = await createSale();
    const otherClaim = await claimOf(await createSale());
    const payment = await createConfirmedPayment(sale);

    const refused = await violation(
      db.refund.create({ data: refundData(payment, sale.admin.id, { claimId: otherClaim.id }) }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "refunds_claim_id_order_id_fkey" });
  });
});

describe("orders that follow a quote", () => {
  it("are placed by the customer of the quote, for the vehicle of the quote", async () => {
    const { vehicle, customer, quote, version } = await quoteWithVersion();

    const order = await db.order.create({
      data: orderData(vehicle, customer, { quoteId: quote.id, quoteVersionId: version.id }),
    });

    expect(order.quoteVersionId).toBe(version.id);
  });

  it("cannot use the quote made for another customer", async () => {
    const { vehicle, quote, version } = await quoteWithVersion();
    const stranger = await createCustomer();

    const refused = await violation(
      db.order.create({ data: orderData(vehicle, stranger, { quoteId: quote.id, quoteVersionId: version.id }) }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "orders_quote_id_customer_id_vehicle_id_fkey" });
  });

  it("cannot use the quote made for another vehicle", async () => {
    const { customer, quote, version } = await quoteWithVersion();
    const otherVehicle = await createVehicle();

    const refused = await violation(
      db.order.create({ data: orderData(otherVehicle, customer, { quoteId: quote.id, quoteVersionId: version.id }) }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "orders_quote_id_customer_id_vehicle_id_fkey" });
  });

  it("cannot cite a version of another quote", async () => {
    const { vehicle, customer, quote } = await quoteWithVersion();
    const other = await quoteWithVersion();

    const refused = await violation(
      db.order.create({ data: orderData(vehicle, customer, { quoteId: quote.id, quoteVersionId: other.version.id }) }),
    );

    expect(refused).toEqual({
      sqlState: SQLSTATE.foreignKey,
      constraint: "orders_quote_version_id_quote_id_currency_code_fkey",
    });
  });

  it("are in the currency of the accepted version", async () => {
    await createCurrency("USD", 2);
    const { vehicle, customer, quote, version } = await quoteWithVersion({ currencyCode: "USD" });

    const refused = await violation(
      db.order.create({ data: orderData(vehicle, customer, { quoteId: quote.id, quoteVersionId: version.id }) }),
    );

    expect(refused).toEqual({
      sqlState: SQLSTATE.foreignKey,
      constraint: "orders_quote_version_id_quote_id_currency_code_fkey",
    });
  });

  it("cannot cite a version the customer has not accepted", async () => {
    const { vehicle, customer, quote, version } = await quoteWithVersion({ accepted: false });

    const refused = await violation(
      db.order.create({ data: orderData(vehicle, customer, { quoteId: quote.id, quoteVersionId: version.id }) }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "orders_quote_version_accepted" });
  });

  it("name the quote and its version together, or neither", async () => {
    const { vehicle, customer, quote } = await quoteWithVersion();

    const refused = await violation(db.order.create({ data: orderData(vehicle, customer, { quoteId: quote.id }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "orders_quote_check" });
  });
});

describe("documents", () => {
  async function documentData(overrides: Record<string, unknown>) {
    return {
      reference: generatePublicReference("document"),
      type: "ORDER_CONFIRMATION" as const,
      fileId: (await createStoredFile()).id,
      ...overrides,
    };
  }

  it("about an order go to the customer of that order, never to another customer", async () => {
    const sale = await createSale();
    const stranger = await createCustomer();

    const refused = await violation(
      db.document.create({ data: await documentData({ orderId: sale.order.id, customerId: stranger.id }) }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "documents_recipient_is_party" });
  });

  it("about an order may go to the seller of that order, never to another seller", async () => {
    const sale = await createSale();
    const stranger = await createSale();

    const mine = await db.document.create({
      data: await documentData({ orderId: sale.order.id, sellerCompanyId: sale.seller.id }),
    });
    const refused = await violation(
      db.document.create({ data: await documentData({ orderId: sale.order.id, sellerCompanyId: stranger.seller.id }) }),
    );

    expect(mine.sellerCompanyId).toBe(sale.seller.id);
    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "documents_recipient_is_party" });
  });

  it("about a payment or a refund go to a party of the order that was paid", async () => {
    const sale = await createSale();
    const payment = await createConfirmedPayment(sale);
    const refund = await db.refund.create({ data: refundData(payment, sale.admin.id) });
    const stranger = await createCustomer();

    const receipt = await violation(
      db.document.create({ data: await documentData({ type: "PAYMENT_RECEIPT", paymentId: payment.id, customerId: stranger.id }) }),
    );
    const creditNote = await violation(
      db.document.create({ data: await documentData({ type: "REFUND_RECEIPT", refundId: refund.id, customerId: stranger.id }) }),
    );

    expect(receipt).toEqual({ sqlState: SQLSTATE.check, constraint: "documents_recipient_is_party" });
    expect(creditNote).toEqual({ sqlState: SQLSTATE.check, constraint: "documents_recipient_is_party" });
  });

  it("about a payout go to the seller who is paid, never to another seller", async () => {
    const sale = await createSale();
    const stranger = await createSale();
    const payout = await createPayout(sale.seller);

    const refused = await violation(
      db.document.create({
        data: await documentData({ type: "SELLER_STATEMENT", payoutId: payout.id, sellerCompanyId: stranger.seller.id }),
      }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "documents_recipient_is_party" });
  });

  it("about a quote go to the customer of that quote", async () => {
    const { version } = await quoteWithVersion();
    const stranger = await createCustomer();

    const refused = await violation(
      db.document.create({ data: await documentData({ type: "QUOTE", quoteVersionId: version.id, customerId: stranger.id }) }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "documents_recipient_is_party" });
  });

  it("are about something, so that their recipient can be checked", async () => {
    const stranger = await createCustomer();

    const refused = await violation(db.document.create({ data: await documentData({ type: "INVOICE", customerId: stranger.id }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "documents_source_check" });
  });

  it("cannot be a seller statement addressed to a customer", async () => {
    const customer = await createCustomer();

    const refused = await violation(
      db.document.create({ data: await documentData({ type: "SELLER_STATEMENT", customerId: customer.id }) }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "documents_statement_recipient_check" });
  });

  it("may be a periodic seller statement that is about no single operation", async () => {
    const sale = await createSale();

    const statement = await db.document.create({
      data: await documentData({ type: "SELLER_STATEMENT", sellerCompanyId: sale.seller.id }),
    });

    expect(statement.type).toBe("SELLER_STATEMENT");
  });
});
