import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { withTransaction } from "@/core/db/transaction";
import { BusinessRuleError, ConflictError, NotFoundError } from "@/core/errors/app-error";
import { createCustomerRequest, getOwnRequest, sendQuoteVersion, updateCustomerProfile } from "@/modules/customers";
import { acceptQuote, cancelOrder, expireOrderHolds, getCustomerDashboard, getOwnOrder, listOrders } from "@/modules/sales";
import { nextOrderNumber } from "@/modules/sales/order-numbers";
import { createCustomer, createPaymentMethod, createVehicle, orderData, violation } from "../fixtures";
import { HOLD_HOURS, HOUR, admin, deliver, quoteInput, quoted, setUpSettings, verifiedCustomer } from "./helpers";

const db = getDb();

beforeEach(setUpSettings);

/** A second customer's sent quote on the same vehicle. */
async function rivalQuote(vehicleReference: string) {
  const [rival, team] = [await verifiedCustomer(), await admin()];
  const { reference } = await createCustomerRequest(rival, { vehicleReference, kind: "QUOTE", message: "Moi aussi" });
  await sendQuoteVersion(team, reference, quoteInput());
  const version = await db.quoteVersion.findFirstOrThrow({ where: { quote: { request: { reference } }, status: "SENT" } });
  return { rival, reference, versionId: version.id };
}

describe("acceptance of a quote (lot 14, BD-05, COM-02, COM-09)", () => {
  it("creates the order awaiting payment and holds the vehicle for the configured time", async () => {
    const { customer, vehicle, reference, versionId } = await quoted();
    const now = new Date();

    const { orderReference } = await acceptQuote(customer, { requestReference: reference, versionId }, now);
    const mails = await deliver();

    const order = await getOwnOrder(customer, orderReference);
    expect(order.status).toBe("AWAITING_PAYMENT");
    expect(order.totalMinor).toBe(1_510_000n);
    expect(order.fees.map((fee) => [fee.label, fee.amountMinor])).toEqual([["Frais de dossier", 10_000n]]);
    expect(order.holdUntil?.getTime()).toBe(now.getTime() + HOLD_HOURS * HOUR);
    expect((await db.vehicle.findUniqueOrThrow({ where: { id: vehicle.id } })).commercialStatus).toBe("RESERVED");
    expect((await getOwnRequest(customer, reference)).quote!.versions[0]).toMatchObject({ status: "ACCEPTED", orderReference });
    expect(mails.some((mail) => mail.subject === `Commande ${orderReference} enregistrée`)).toBe(true);
    expect((await getCustomerDashboard(customer)).activeOrders.map((item) => item.reference)).toEqual([orderReference]);
  });

  it("answers a repeated acceptance with the same order", async () => {
    const { customer, reference, versionId } = await quoted();

    const outcomes = await Promise.all([
      acceptQuote(customer, { requestReference: reference, versionId }).catch((e: unknown) => e),
      acceptQuote(customer, { requestReference: reference, versionId }).catch((e: unknown) => e),
    ]);
    const again = await acceptQuote(customer, { requestReference: reference, versionId });

    expect(await db.order.count({ where: { quoteVersionId: versionId } })).toBe(1);
    expect(outcomes.filter((outcome) => !(outcome instanceof Error)).every((outcome) => (outcome as { orderReference: string }).orderReference === again.orderReference)).toBe(true);
  });

  it("gives the unit to one customer only when two accept at the same time", async () => {
    const first = await quoted();
    const second = await rivalQuote(first.vehicle.vehicle.reference);

    const outcomes = await Promise.allSettled([
      acceptQuote(first.customer, { requestReference: first.reference, versionId: first.versionId }),
      acceptQuote(second.rival, { requestReference: second.reference, versionId: second.versionId }),
    ]);

    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    const refused = outcomes.find((outcome) => outcome.status === "rejected") as PromiseRejectedResult;
    expect(refused.reason).toBeInstanceOf(BusinessRuleError);
    expect(await db.order.count({ where: { vehicleId: first.vehicle.id, status: { not: "CANCELLED" } } })).toBe(1);
    // The loser's version is untouched: still waiting, not accepted.
    expect(await db.quoteVersion.count({ where: { id: { in: [first.versionId, second.versionId] }, status: "SENT" } })).toBe(1);
  });

  it("refuses when the seller is suspended or the listing hidden during the journey", async () => {
    const suspended = await quoted();
    await db.sellerCompany.update({ where: { id: suspended.vehicle.seller.id }, data: { status: "SUSPENDED" } });
    const hidden = await quoted();
    await db.vehicle.update({ where: { id: hidden.vehicle.id }, data: { publicationStatus: "HIDDEN" } });

    for (const { customer, reference, versionId } of [suspended, hidden]) {
      await expect(acceptQuote(customer, { requestReference: reference, versionId })).rejects.toBeInstanceOf(BusinessRuleError);
      expect((await db.quoteVersion.findUniqueOrThrow({ where: { id: versionId } })).status).toBe("SENT");
    }
    expect(await db.order.count()).toBe(0);
  });

  it("refuses a version with a fee to be confirmed, an expired one, or another customer's", async () => {
    const pending = await quoted({ quote: { fees: [{ label: "Livraison", amount: "" }] } });
    await expect(acceptQuote(pending.customer, { requestReference: pending.reference, versionId: pending.versionId })).rejects.toBeInstanceOf(BusinessRuleError);

    const old = await quoted();
    const later = new Date(Date.now() + 30 * 24 * HOUR);
    await expect(acceptQuote(old.customer, { requestReference: old.reference, versionId: old.versionId }, later)).rejects.toThrow(/expiré/);
    expect((await db.quoteVersion.findUniqueOrThrow({ where: { id: old.versionId } })).status).toBe("EXPIRED");

    const other = await verifiedCustomer();
    const mine = await quoted();
    await expect(acceptQuote(other, { requestReference: mine.reference, versionId: mine.versionId })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("keeps the conditions of the order when the catalogue or the profile change afterwards", async () => {
    const { customer, vehicle, reference, versionId } = await quoted();
    const { orderReference } = await acceptQuote(customer, { requestReference: reference, versionId });

    await db.listingRevision.update({ where: { id: vehicle.revisionId }, data: { brand: "Autre marque" } }).catch(() => undefined);
    await updateCustomerProfile(customer, {
      fullName: "Nouveau Nom",
      phone: "",
      billingName: "",
      billingAddress: "Nouvelle adresse",
      billingCity: "",
      billingCountryCode: "",
      deliveryAddress: "",
      deliveryCity: "",
      deliveryCountryCode: "",
    });

    const order = await getOwnOrder(customer, orderReference);
    expect(order.vehiclePriceAmountMinor).toBe(1_500_000n);
    expect(order.vehicleSnapshot).toMatchObject({ brand: "Marque Démo", listedPrice: { amountMinor: "1000000" } });
    expect(order.customerSnapshot).toMatchObject({ fullName: expect.not.stringMatching("Nouveau Nom") });
  });

  it("refuses every acceptance while the hold time (BD-05) is not recorded", async () => {
    const { customer, reference, versionId } = await quoted();
    await db.platformSetting.delete({ where: { key: "sales.order_hold_hours" } });
    await expect(acceptQuote(customer, { requestReference: reference, versionId })).rejects.toThrow(/BD-05/);
  });
});

describe("order numbers (decision of 22 December 2026)", () => {
  it("follow each other, with the country of the vehicle and its brand", async () => {
    const [first, second] = [await quoted(), await quoted()];

    const one = await acceptQuote(first.customer, { requestReference: first.reference, versionId: first.versionId });
    const two = await acceptQuote(second.customer, { requestReference: second.reference, versionId: second.versionId });

    expect([one.orderReference, two.orderReference]).toEqual(["DJ00001MA", "DJ00002MA"]);
    expect((await getOwnOrder(first.customer, "DJ00001MA")).status).toBe("AWAITING_PAYMENT");
  });

  it("stay distinct and without a gap when orders arrive together", async () => {
    const offers = [await quoted(), await quoted(), await quoted(), await quoted()];

    const orders = await Promise.all(offers.map((offer) => acceptQuote(offer.customer, { requestReference: offer.reference, versionId: offer.versionId })));

    expect(orders.map((order) => order.orderReference).sort()).toEqual(["DJ00001MA", "DJ00002MA", "DJ00003MA", "DJ00004MA"]);
  });

  it("give a number back when the order fails", async () => {
    const take = (fail: boolean) =>
      withTransaction(async (tx) => {
        const number = await nextOrderNumber(tx, { countryCode: "CN", brand: "Toyota" });
        if (fail) throw new BusinessRuleError("Test");
        return number;
      });

    expect(await take(false)).toBe("CN00001TO");
    await expect(take(true)).rejects.toBeInstanceOf(BusinessRuleError);
    expect(await take(false)).toBe("CN00002TO");
  });

  it("leave the orders placed before with their reference, still readable", async () => {
    const { customer } = await quoted();
    const vehicle = await createVehicle();
    const old = await db.order.create({ data: { ...orderData(vehicle, await createCustomer()), reference: "CMD-FICTIF01", customerId: customer.userId } });

    expect((await getOwnOrder(customer, old.reference)).reference).toBe("CMD-FICTIF01");
  });
});

describe("end of the hold and cancellation (lot 14, COM-06, COM-07)", () => {
  it("cancels an unpaid order at the end of the hold and releases the vehicle, once", async () => {
    const { customer, vehicle, reference, versionId } = await quoted();
    const { orderReference } = await acceptQuote(customer, { requestReference: reference, versionId });
    const after = new Date(Date.now() + (HOLD_HOURS + 1) * HOUR);

    expect(await expireOrderHolds(new Date())).toEqual({ expired: 0, keptForPayment: 0 });
    expect(await expireOrderHolds(after)).toEqual({ expired: 1, keptForPayment: 0 });
    expect(await expireOrderHolds(after)).toEqual({ expired: 0, keptForPayment: 0 });

    expect((await getOwnOrder(customer, orderReference)).status).toBe("CANCELLED");
    expect((await db.vehicle.findUniqueOrThrow({ where: { id: vehicle.id } })).commercialStatus).toBe("AVAILABLE");
    expect((await deliver()).some((mail) => mail.subject.startsWith(`Commande ${orderReference} annulée`))).toBe(true);
  });

  it("never releases an order with a payment in progress", async () => {
    const { customer, vehicle, reference, versionId } = await quoted();
    const { orderReference } = await acceptQuote(customer, { requestReference: reference, versionId });
    const order = await db.order.findUniqueOrThrow({ where: { reference: orderReference } });
    await db.payment.create({
      data: { reference: "PAI-TEST0001", orderId: order.id, currencyCode: "DJF", amountMinor: 1_510_000n, paymentMethodId: (await createPaymentMethod()).id, recordedById: customer.userId },
    });

    expect(await expireOrderHolds(new Date(Date.now() + (HOLD_HOURS + 1) * HOUR))).toEqual({ expired: 0, keptForPayment: 1 });
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("AWAITING_PAYMENT");
    expect((await db.vehicle.findUniqueOrThrow({ where: { id: vehicle.id } })).commercialStatus).toBe("RESERVED");
  });

  it("lets the team cancel a waiting order with a reason, then sell the unit again", async () => {
    const first = await quoted();
    const team = await admin();
    const { orderReference } = await acceptQuote(first.customer, { requestReference: first.reference, versionId: first.versionId });

    await cancelOrder(team, orderReference, { reason: "Le vendeur a retiré le véhicule de la vente." });
    await expect(cancelOrder(team, orderReference, { reason: "Encore" })).rejects.toBeInstanceOf(BusinessRuleError);
    const second = await rivalQuote(first.vehicle.vehicle.reference);
    const { orderReference: next } = await acceptQuote(second.rival, { requestReference: second.reference, versionId: second.versionId });

    expect((await listOrders(team)).map((order) => [order.reference, order.status])).toEqual([
      [next, "AWAITING_PAYMENT"],
      [orderReference, "CANCELLED"],
    ]);
    await expect(cancelOrder(first.customer, next, { reason: "x" })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("refuses in the database a cancelled order that would come back", async () => {
    const { customer, reference, versionId } = await quoted();
    const { orderReference } = await acceptQuote(customer, { requestReference: reference, versionId });
    await cancelOrder(await admin(), orderReference, { reason: "Test" });

    expect(await violation(db.order.update({ where: { reference: orderReference }, data: { status: "AWAITING_PAYMENT" } }))).toMatchObject({ constraint: "orders_status_transition" });
    await expect(acceptQuote(customer, { requestReference: reference, versionId })).resolves.toEqual({ orderReference });
  });
});

describe("conflicts", () => {
  it("refuses a change request on an accepted version", async () => {
    const { customer, reference, versionId } = await quoted();
    await acceptQuote(customer, { requestReference: reference, versionId });
    const { requestQuoteChange } = await import("@/modules/customers");
    await expect(requestQuoteChange(customer, reference, { versionId, message: "Trop tard" })).rejects.toBeInstanceOf(ConflictError);
  });
});
