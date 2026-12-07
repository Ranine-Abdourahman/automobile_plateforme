import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { generatePublicReference } from "@/core/references/public-reference";
import { SQLSTATE, createConfirmedPayment, createSale, createStoredFile, violation } from "../fixtures";

const db = getDb();

/** The rules of lot 20 on the documents: language, version, stored content, one document per operation. */

async function documentData(overrides: Record<string, unknown>) {
  return {
    reference: generatePublicReference("document"),
    type: "ORDER_CONFIRMATION" as const,
    fileId: (await createStoredFile()).id,
    ...overrides,
  };
}

describe("documents, lot 20", () => {
  it("are written in French or in English", async () => {
    const sale = await createSale();

    const english = await db.document.create({ data: await documentData({ orderId: sale.order.id, customerId: sale.customer.id, locale: "en" }) });
    const other = await violation(db.document.create({ data: await documentData({ type: "DELIVERY_NOTE", orderId: sale.order.id, customerId: sale.customer.id, locale: "de" }) }));

    expect(english.locale).toBe("en");
    expect(other).toEqual({ sqlState: SQLSTATE.check, constraint: "documents_locale_check" });
  });

  it("count their versions from 1", async () => {
    const sale = await createSale();

    const refused = await violation(db.document.create({ data: await documentData({ orderId: sale.order.id, customerId: sale.customer.id, version: 0 }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "documents_version_check" });
  });

  it("keep their content as an object", async () => {
    const sale = await createSale();

    const refused = await violation(db.document.create({ data: await documentData({ orderId: sale.order.id, customerId: sale.customer.id, content: ["not", "an", "object"] }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "documents_content_check" });
  });

  it("are issued once per operation, recipient and version; a new version or another type is another document", async () => {
    const sale = await createSale();
    const payment = await createConfirmedPayment(sale);
    const receipt = { type: "PAYMENT_RECEIPT" as const, paymentId: payment.id, orderId: sale.order.id, customerId: sale.customer.id };
    await db.document.create({ data: await documentData(receipt) });

    const twice = await violation(db.document.create({ data: await documentData(receipt) }));
    const second = await db.document.create({ data: await documentData({ ...receipt, version: 2 }) });
    const confirmation = await db.document.create({ data: await documentData({ orderId: sale.order.id, customerId: sale.customer.id }) });
    const forTheSeller = await db.document.create({ data: await documentData({ orderId: sale.order.id, sellerCompanyId: sale.seller.id }) });

    expect(twice).toEqual({ sqlState: SQLSTATE.unique, constraint: "documents_one_per_source" });
    expect(second.version).toBe(2);
    expect(confirmation.type).toBe("ORDER_CONFIRMATION");
    expect(forTheSeller.sellerCompanyId).toBe(sale.seller.id);
  });
});
