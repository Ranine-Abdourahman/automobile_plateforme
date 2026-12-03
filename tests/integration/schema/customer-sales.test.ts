/**
 * Rules of lots 13 and 14 kept by the database: customer requests and their
 * messages, final states of quote versions and reservations, and the states
 * of an order (COM-07). Each case names the rule expected to refuse the write.
 */
import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { generatePublicReference } from "@/core/references/public-reference";
import { createAdmin, createCurrency, createCustomer, createSale, createVehicle, reservationData, violation } from "../fixtures";

const db = getDb();

async function request(kind: "INFORMATION" | "QUOTE" | "VISIT" = "INFORMATION", preferredSlots: string | null = null) {
  const [customer, vehicle] = [await createCustomer(), await createVehicle()];
  const row = await db.customerRequest.create({
    data: { reference: generatePublicReference("request"), customerId: customer.id, vehicleId: vehicle.id, sellerCompanyId: vehicle.seller.id, kind, preferredSlots },
  });
  return { row, customer, vehicle };
}

async function sentVersion() {
  const { row, customer, vehicle } = await request("QUOTE");
  const admin = await createAdmin();
  await createCurrency();
  const quote = await db.quote.create({
    data: { reference: generatePublicReference("quote"), customerId: customer.id, vehicleId: vehicle.id, sellerCompanyId: vehicle.seller.id, requestId: row.id },
  });
  const version = await db.quoteVersion.create({
    data: { quoteId: quote.id, versionNumber: 1, status: "SENT", sentAt: new Date(), currencyCode: "DJF", vehiclePriceAmountMinor: 1_000_000n, createdById: admin.id },
  });
  return { request: row, customer, admin, version };
}

describe("customer requests (lot 13)", () => {
  it.each([
    ["customer_requests_reference_format_check", { reference: "demande 1" }],
    ["customer_requests_preferred_slots_check", { kind: "VISIT" as const, preferredSlots: null }],
  ])("%s refuses the write it exists for", async (rule, overrides) => {
    const [customer, vehicle] = [await createCustomer(), await createVehicle()];
    const write = db.customerRequest.create({
      data: { reference: generatePublicReference("request"), customerId: customer.id, vehicleId: vehicle.id, sellerCompanyId: vehicle.seller.id, kind: "INFORMATION", ...overrides },
    });
    expect(await violation(write)).toMatchObject({ constraint: rule });
  });

  it("keeps who asked, about what and how (customer_requests_write_once)", async () => {
    const { row } = await request("VISIT", "Samedi");
    expect(await violation(db.customerRequest.update({ where: { id: row.id }, data: { preferredSlots: "Dimanche" } }))).toMatchObject({ constraint: "customer_requests_write_once" });
  });

  it("keeps a closed request closed (customer_requests_final_status)", async () => {
    const { row } = await request();
    await db.customerRequest.update({ where: { id: row.id }, data: { status: "CLOSED" } });
    expect(await violation(db.customerRequest.update({ where: { id: row.id }, data: { status: "OPEN" } }))).toMatchObject({ constraint: "customer_requests_final_status" });
  });
});

describe("request messages (lot 13)", () => {
  it("refuses an empty message (request_messages_body_check) and keeps every message (request_messages_permanent)", async () => {
    const { row, customer } = await request();
    expect(await violation(db.requestMessage.create({ data: { requestId: row.id, authorId: customer.id, fromCustomer: true, body: "  " } }))).toMatchObject({
      constraint: "request_messages_body_check",
    });
    const message = await db.requestMessage.create({ data: { requestId: row.id, authorId: customer.id, fromCustomer: true, body: "Bonjour" } });
    expect(await violation(db.requestMessage.update({ where: { id: message.id }, data: { body: "Autre" } }))).toMatchObject({ constraint: "request_messages_permanent" });
    expect(await violation(db.requestMessage.delete({ where: { id: message.id } }))).toMatchObject({ constraint: "request_messages_permanent" });
  });

  it("lets only the customer of the request speak as the customer, and only an administrator for the team (request_messages_author)", async () => {
    const { row } = await request();
    const stranger = await createCustomer();
    expect(await violation(db.requestMessage.create({ data: { requestId: row.id, authorId: stranger.id, fromCustomer: true, body: "Intrus" } }))).toMatchObject({
      constraint: "request_messages_author",
    });
    expect(await violation(db.requestMessage.create({ data: { requestId: row.id, authorId: stranger.id, fromCustomer: false, body: "Faux membre" } }))).toMatchObject({
      constraint: "request_messages_author",
    });
  });

  it("ties a message about a quote version to the request of that quote (request_messages_quote_version)", async () => {
    const { version } = await sentVersion();
    const other = await request();
    expect(
      await violation(db.requestMessage.create({ data: { requestId: other.row.id, authorId: other.customer.id, fromCustomer: true, body: "Modification", quoteVersionId: version.id } })),
    ).toMatchObject({ constraint: "request_messages_quote_version" });
  });
});

describe("final states (lots 13 and 14)", () => {
  it("keeps an answered quote version as it ended (quote_versions_final_status)", async () => {
    const { version } = await sentVersion();
    await db.quoteVersion.update({ where: { id: version.id }, data: { status: "DECLINED" } });
    expect(await violation(db.quoteVersion.update({ where: { id: version.id }, data: { status: "SENT" } }))).toMatchObject({ constraint: "quote_versions_final_status" });
  });

  it("never restarts an ended hold (reservations_final_status)", async () => {
    const [vehicle, customer] = [await createVehicle(), await createCustomer()];
    const reservation = await db.reservation.create({ data: reservationData(vehicle, customer) });
    await db.reservation.update({ where: { id: reservation.id }, data: { status: "EXPIRED" } });
    expect(await violation(db.reservation.update({ where: { id: reservation.id }, data: { status: "ACTIVE" } }))).toMatchObject({ constraint: "reservations_final_status" });
  });

  it("keeps a confirmed or rejected payment as it ended (payments_final_status, lot 15)", async () => {
    const sale = await createSale();
    const method = await db.paymentMethod.create({ data: { code: `test_${Date.now()}`, labels: { fr: "Test" } } });
    const payment = await db.payment.create({
      data: { reference: generatePublicReference("payment"), orderId: sale.order.id, currencyCode: "DJF", amountMinor: 1_000_000n, paymentMethodId: method.id, recordedById: sale.customer.id },
    });
    await db.payment.update({ where: { id: payment.id }, data: { status: "REJECTED" } });
    expect(await violation(db.payment.update({ where: { id: payment.id }, data: { status: "PENDING" } }))).toMatchObject({ constraint: "payments_final_status" });
  });

  it("refuses empty instructions for a payment method (payment_methods_instructions_check, lot 15)", async () => {
    expect(await violation(db.paymentMethod.create({ data: { code: `test_${Date.now()}`, labels: { fr: "Test" }, instructions: {} } }))).toMatchObject({
      constraint: "payment_methods_instructions_check",
    });
  });

  it("follows the order of the states of an order (orders_status_transition)", async () => {
    const sale = await createSale();
    expect(await violation(db.order.update({ where: { id: sale.order.id }, data: { status: "DELIVERED" } }))).toMatchObject({ constraint: "orders_status_transition" });
    await db.order.update({ where: { id: sale.order.id }, data: { status: "AWAITING_PAYMENT" } });
    await db.order.update({ where: { id: sale.order.id }, data: { status: "CANCELLED" } });
    expect(await violation(db.order.update({ where: { id: sale.order.id }, data: { status: "CONFIRMED" } }))).toMatchObject({ constraint: "orders_status_transition" });
  });
});
