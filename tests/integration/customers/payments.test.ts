import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from "@/core/errors/app-error";
import { type Principal, authorizeFileRead } from "@/modules/identity";
import {
  acceptQuote,
  confirmPayment,
  declarePayment,
  expireOrderHolds,
  getOwnOrder,
  listPayments,
  listSellerSales,
  rejectPayment,
  setPaymentMethod,
} from "@/modules/sales";
import { HOLD_HOURS, HOUR, admin, deliver, quoted, recordTestRate, setUpSettings } from "./helpers";

const db = getDb();
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
let transaction = 0;
const nextTransaction = () => `MM-${Date.now()}-${++transaction}`;

beforeEach(async () => {
  await setUpSettings();
  await recordTestRate();
  // Test data only: the method decided on 3 December 2026, without its real instructions.
  await setPaymentMethod({ code: "mobile_money", labels: { fr: "Mobile money", en: "Mobile money" }, instructions: null, isActive: true });
});

/** An order awaiting its payment: 1 500 000 + 10 000 DJF of fees. */
async function waitingOrder() {
  const setup = await quoted();
  const { orderReference } = await acceptQuote(setup.customer, { requestReference: setup.reference, versionId: setup.versionId });
  return { ...setup, orderReference };
}

const declare = (customer: Principal, orderReference: string, overrides: Partial<Parameters<typeof declarePayment>[2]> = {}) =>
  declarePayment(customer, orderReference, { methodCode: "mobile_money", externalReference: nextTransaction(), proof: null, ...overrides });

describe("declaration of a payment (lot 15, FIN-02)", () => {
  it("records the total of the order as a payment to check, which is not money received", async () => {
    const { customer, orderReference } = await waitingOrder();

    const { paymentReference } = await declare(customer, orderReference, { proof: { originalName: "recu.png", data: PNG } });

    const order = await getOwnOrder(customer, orderReference);
    expect(order.status).toBe("AWAITING_PAYMENT");
    expect(order.livePayment).toMatchObject({ reference: paymentReference, status: "PENDING", amountMinor: 1_510_000n });
    expect(order).toMatchObject({ totalMinor: 1_510_000n, receivedMinor: 0n, dueMinor: 1_510_000n });
    // The customer reads their proof; nobody else but the team.
    await expect(authorizeFileRead(customer, order.livePayment!.proofFileId!)).resolves.toMatchObject({ isPublic: false });
  });

  it("keeps one payment per order, even when declared twice at once", async () => {
    const { customer, orderReference } = await waitingOrder();

    const outcomes = await Promise.allSettled([declare(customer, orderReference), declare(customer, orderReference)]);
    await expect(declare(customer, orderReference)).rejects.toBeInstanceOf(ConflictError);

    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    expect(await db.payment.count({ where: { order: { reference: orderReference } } })).toBe(1);
  });

  it("refuses a transaction reference already recorded, a wrong file and a cancelled order", async () => {
    const first = await waitingOrder();
    const second = await waitingOrder();
    const reference = nextTransaction();
    await declare(first.customer, first.orderReference, { externalReference: reference });

    const duplicate = (await declare(second.customer, second.orderReference, { externalReference: reference }).catch((e: unknown) => e)) as ValidationError;
    const badFile = (await declare(second.customer, second.orderReference, { proof: { originalName: "x.png", data: Buffer.from("<html>") } }).catch((e: unknown) => e)) as ValidationError;
    expect(Object.keys(duplicate.fieldErrors)).toEqual(["externalReference"]);
    expect(Object.keys(badFile.fieldErrors)).toEqual(["proof"]);

    await expireOrderHolds(new Date(Date.now() + (HOLD_HOURS + 1) * HOUR));
    expect((await getOwnOrder(second.customer, second.orderReference)).status).toBe("CANCELLED");
    await expect(declare(second.customer, second.orderReference)).rejects.toBeInstanceOf(BusinessRuleError);
  });

  it("keeps each customer to their own orders", async () => {
    const { orderReference } = await waitingOrder();
    const other = await quoted();
    await expect(declare(other.customer, orderReference)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("reconciliation by the team (lot 15, PR-05, PR-13)", () => {
  it("confirms a payment: the order is confirmed, the hold becomes the sale, the vehicle is sold", async () => {
    const { customer, vehicle, orderReference } = await waitingOrder();
    const team = await admin();
    const { paymentReference } = await declare(customer, orderReference);

    expect((await listPayments(team)).map((payment) => payment.reference)).toEqual([paymentReference]);
    await confirmPayment(team, paymentReference);
    await confirmPayment(team, paymentReference);
    const mails = await deliver();

    const order = await getOwnOrder(customer, orderReference);
    expect(order).toMatchObject({ status: "CONFIRMED", receivedMinor: 1_510_000n, dueMinor: 0n, holdUntil: null });
    expect((await db.vehicle.findUniqueOrThrow({ where: { id: vehicle.id } })).commercialStatus).toBe("SOLD");
    expect(await db.reservation.count({ where: { vehicleId: vehicle.id, status: "CONVERTED" } })).toBe(1);
    expect(await db.statusTransition.count({ where: { entityType: "PAYMENT", toStatus: "CONFIRMED" } })).toBe(1);
    expect(mails.some((mail) => mail.subject === `Commande ${orderReference} : paiement reçu`)).toBe(true);
    // The end of the hold never releases a paid order.
    expect(await expireOrderHolds(new Date(Date.now() + (HOLD_HOURS + 1) * HOUR))).toEqual({ expired: 0, keptForPayment: 0 });
  });

  it("rejects a payment not found, with its reason; the customer declares again", async () => {
    const { customer, orderReference } = await waitingOrder();
    const team = await admin();
    const { paymentReference } = await declare(customer, orderReference);

    await expect(rejectPayment(team, paymentReference, { reason: "  " })).rejects.toBeInstanceOf(ValidationError);
    await rejectPayment(team, paymentReference, { reason: "Transaction absente du relevé de l’opérateur." });
    await expect(confirmPayment(team, paymentReference)).rejects.toBeInstanceOf(ConflictError);
    const mails = await deliver();
    await declare(customer, orderReference);

    expect(mails.some((mail) => mail.text.includes("Transaction absente du relevé de l’opérateur."))).toBe(true);
    expect((await getOwnOrder(customer, orderReference)).payments.map((payment) => payment.status)).toEqual(["PENDING", "REJECTED"]);
  });

  it("keeps the hold while a payment is checked, and ends it after a rejection once the time is over", async () => {
    const { customer, vehicle, orderReference } = await waitingOrder();
    const team = await admin();
    const { paymentReference } = await declare(customer, orderReference);
    const later = new Date(Date.now() + (HOLD_HOURS + 1) * HOUR);

    expect(await expireOrderHolds(later)).toEqual({ expired: 0, keptForPayment: 1 });
    await rejectPayment(team, paymentReference, { reason: "Montant reçu différent." });
    expect(await expireOrderHolds(later)).toEqual({ expired: 1, keptForPayment: 0 });

    expect((await getOwnOrder(customer, orderReference)).status).toBe("CANCELLED");
    expect((await db.vehicle.findUniqueOrThrow({ where: { id: vehicle.id } })).commercialStatus).toBe("AVAILABLE");
  });

  it("gives the seller nothing to confirm, and only the state of the sale", async () => {
    const { customer, vehicle, orderReference } = await waitingOrder();
    const { paymentReference } = await declare(customer, orderReference);
    const seller: Principal = { kind: "seller", userId: vehicle.seller.user.id, sessionId: "00000000-0000-7000-8000-000000000030", sellerCompanyId: vehicle.seller.id, companyStatus: "ACTIVE" };

    await expect(confirmPayment(seller, paymentReference)).rejects.toBeInstanceOf(NotFoundError);
    const sales = await listSellerSales(seller);

    expect(sales.map((sale) => [sale.reference, sale.status, sale.paidAt])).toEqual([[orderReference, "AWAITING_PAYMENT", null]]);
    expect(Object.keys(sales[0]!)).not.toContain("customerSnapshot");
    const proof = await db.payment.findUniqueOrThrow({ where: { reference: paymentReference } });
    expect(proof.recordedById).toBe(customer.userId);
  });
});
