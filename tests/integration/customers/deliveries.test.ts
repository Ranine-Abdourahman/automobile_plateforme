/**
 * Pickup, transport and delivery (lot 18, decision BD-04 of 5 December 2026):
 * the team records every step; the seller only confirms the unit is ready; a
 * delivery opens only for a paid order; the hand-over keeps its date, its
 * recipient and a proof or a justification; delivered is final. Amounts and
 * rates are explicitly fictitious test values.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { processOutboxBatch } from "@/core/events/outbox";
import { ConflictError, NotFoundError, ValidationError } from "@/core/errors/app-error";
import { getSellerPayouts } from "@/modules/finance";
import { type Principal, authorizeFileRead } from "@/modules/identity";
import {
  acceptQuote,
  confirmDelivery,
  confirmPayment,
  confirmUnitReady,
  declarePayment,
  deliveryEventHandlers,
  getCustomerDelivery,
  getDeliveryForAdmin,
  getSellerDelivery,
  openDelivery,
  planDelivery,
  recordDeliveryStep,
  reportDeliveryIncident,
  setPaymentMethod,
} from "@/modules/sales";
import { type AdminPrincipal, HOUR, admin, quoted, recordTestRate, recordingMail, setUpSettings } from "./helpers";

const db = getDb();
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
const EXAMPLE = { price: "1000000", discount: "50000", fees: [{ label: "Livraison", amount: "30000" }] };
let counter = 0;
const next = () => `${Date.now()}-${++counter}`;
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);
/** Steps are dated when they are recorded: each one after the opening and the one before. */
const at = () => new Date();
const later = (hours: number) => new Date(Date.now() + hours * HOUR);

beforeEach(async () => {
  await setUpSettings();
  await recordTestRate("5.0000");
  await setPaymentMethod({ code: "mobile_money", labels: { fr: "Mobile money", en: "Mobile money" }, instructions: null, isActive: true });
});

/** An order accepted by its customer; paid and confirmed unless told otherwise. */
async function sale(team: AdminPrincipal, options: { paid?: boolean } = {}) {
  const setup = await quoted({ quote: EXAMPLE });
  const { orderReference } = await acceptQuote(setup.customer, { requestReference: setup.reference, versionId: setup.versionId });
  if (options.paid !== false) {
    const { paymentReference } = await declarePayment(setup.customer, orderReference, { methodCode: "mobile_money", externalReference: `MM-D-${next()}`, proof: null });
    await confirmPayment(team, paymentReference);
  }
  const seller: Principal = { kind: "seller", userId: setup.vehicle.seller.user.id, sessionId: "00000000-0000-7000-8000-000000000060", sellerCompanyId: setup.vehicle.seller.id, companyStatus: "ACTIVE" };
  return { ...setup, orderReference, seller };
}

const orderStatus = async (reference: string) => (await db.order.findUniqueOrThrow({ where: { reference }, select: { status: true } })).status;
const fields = async (promise: Promise<unknown>) => Object.keys(((await promise.catch((e: unknown) => e)) as ValidationError).fieldErrors).sort();
const ready = { pickupAddress: "Zone franche, hangar 4 (fictif)", pickupContactName: "Contact fictif", pickupContactPhone: "+253 77 00 00 00", pickupConditions: "" };
const collected = () => ({ status: "COLLECTED" as const, occurredAt: at(), note: "Bon état, rayure légère porte avant (fictif)", attachment: { originalName: "depart.png", data: PNG } });
const handOver = () => ({ deliveredAt: at(), recipientName: "Destinataire fictif", reserves: "", proof: { originalName: "bon.png", data: PNG }, justification: "" });

describe("opening a delivery", () => {
  it("opens only for a paid order, and makes it preparing", async () => {
    const team = await admin();
    const unpaid = await sale(team, { paid: false });
    await expect(openDelivery(team, unpaid.orderReference)).rejects.toBeInstanceOf(ConflictError);

    const paid = await sale(team);
    await openDelivery(team, paid.orderReference);
    await expect(openDelivery(team, paid.orderReference)).rejects.toBeInstanceOf(ConflictError);

    const view = await getDeliveryForAdmin(team, paid.orderReference);
    expect(view).toMatchObject({ status: "PREPARING", paid: true, delivery: { status: "TO_COLLECT", events: [{ status: "TO_COLLECT" }] } });
  });
});

describe("the whole journey", () => {
  it("goes from the seller's confirmation to the hand-over, tells the customer and makes the sale payable", async () => {
    const team = await admin();
    const s = await sale(team);
    await openDelivery(team, s.orderReference);

    expect(await fields(confirmUnitReady(s.seller, s.orderReference, { ...ready, pickupContactPhone: "77 00" }))).toEqual(["pickupContactPhone"]);
    await confirmUnitReady(s.seller, s.orderReference, ready);
    await expect(confirmUnitReady(s.seller, s.orderReference, ready)).rejects.toBeInstanceOf(ConflictError);

    await planDelivery(team, s.orderReference, { ...ready, pickupContactPhone: "+25377000000", pickupScheduledAt: later(2), destinationAddress: "Djibouti-ville (fictif)", estimatedDeliveryAt: later(72) });
    expect(await fields(recordDeliveryStep(team, s.orderReference, { ...collected(), note: "" }))).toEqual(["note"]);
    await recordDeliveryStep(team, s.orderReference, collected());
    expect(await orderStatus(s.orderReference)).toBe("IN_DELIVERY");
    await recordDeliveryStep(team, s.orderReference, { status: "IN_TRANSIT", occurredAt: at(), note: "", attachment: null });
    expect(await fields(recordDeliveryStep(team, s.orderReference, { status: "COLLECTED", occurredAt: at(), note: "x", attachment: null }))).toEqual(["status"]);
    expect(await fields(recordDeliveryStep(team, s.orderReference, { status: "DELIVERY_SCHEDULED", occurredAt: at(), note: "", attachment: null }))).toEqual(["scheduledDeliveryAt"]);
    expect(await fields(recordDeliveryStep(team, s.orderReference, { status: "ARRIVED", occurredAt: later(5), note: "", attachment: null }))).toEqual(["occurredAt"]);
    expect(await fields(recordDeliveryStep(team, s.orderReference, { status: "ARRIVED", occurredAt: ago(24 * 60), note: "", attachment: null }))).toEqual(["occurredAt"]);
    await recordDeliveryStep(team, s.orderReference, { status: "DELIVERY_SCHEDULED", occurredAt: at(), note: "", scheduledDeliveryAt: later(24), attachment: null });

    expect(await fields(confirmDelivery(team, s.orderReference, { ...handOver(), proof: null }))).toEqual(["proof"]);
    expect(await fields(confirmDelivery(team, s.orderReference, { ...handOver(), recipientName: " " }))).toEqual(["recipientName"]);
    await confirmDelivery(team, s.orderReference, { ...handOver(), reserves: "Rétroviseur rayé (fictif)" });

    const view = await getDeliveryForAdmin(team, s.orderReference);
    expect(view.status).toBe("DELIVERED");
    expect(view.delivery).toMatchObject({ status: "DELIVERED", recipientName: "Destinataire fictif", deliveryReserves: "Rétroviseur rayé (fictif)", proofJustification: null });
    expect(view.delivery?.proofFileId).toBeTruthy();
    expect(view.delivery?.events.map((event) => event.status)).toEqual(["TO_COLLECT", "TO_COLLECT", "COLLECTED", "IN_TRANSIT", "DELIVERY_SCHEDULED", "DELIVERED"]);
    const orderSteps = await db.statusTransition.findMany({ where: { entityType: "ORDER", entityId: view.id }, orderBy: { createdAt: "asc" }, select: { toStatus: true } });
    expect(orderSteps.map((step) => step.toStatus).slice(-3)).toEqual(["PREPARING", "IN_DELIVERY", "DELIVERED"]);

    // Delivered is final: a later problem is a claim.
    await expect(reportDeliveryIncident(team, s.orderReference, { incidentType: "DAMAGE", occurredAt: at(), note: "x", attachment: null })).rejects.toBeInstanceOf(ConflictError);
    expect((await getSellerPayouts(s.seller)).statement[0]?.eligibleMinor).toBe(902_500n);

    const mail = recordingMail();
    await processOutboxBatch(deliveryEventHandlers({ mail }), { retry: { baseSeconds: 0, maxSeconds: 0 } });
    const subjects = mail.sent.map((message) => message.subject);
    expect(subjects).toContain(`Vente ${s.orderReference} : confirmez la disponibilité du véhicule`);
    expect(subjects).toContain(`Commande ${s.orderReference} : pris en charge`);
    expect(subjects).toContain(`Commande ${s.orderReference} : véhicule remis`);
    const estimate = mail.sent.find((message) => message.text.includes("Livraison estimée"));
    expect(estimate?.text).toContain("une estimation, pas un engagement");
  });

  it("survives an absence: an incident, a new appointment, a hand-over on a justification", async () => {
    const team = await admin();
    const s = await sale(team);
    await openDelivery(team, s.orderReference);
    await expect(confirmDelivery(team, s.orderReference, handOver())).rejects.toBeInstanceOf(ConflictError);
    await recordDeliveryStep(team, s.orderReference, collected());
    await recordDeliveryStep(team, s.orderReference, { status: "DELIVERY_SCHEDULED", occurredAt: at(), note: "", scheduledDeliveryAt: later(1), attachment: null });

    expect(await fields(reportDeliveryIncident(team, s.orderReference, { incidentType: "CUSTOMER_ABSENT", occurredAt: at(), note: "", attachment: null }))).toEqual(["note"]);
    await reportDeliveryIncident(team, s.orderReference, { incidentType: "CUSTOMER_ABSENT", occurredAt: at(), note: "Personne au rendez-vous (fictif)", estimatedDeliveryAt: later(48), attachment: null });
    await recordDeliveryStep(team, s.orderReference, { status: "DELIVERY_SCHEDULED", occurredAt: at(), note: "Nouveau rendez-vous", scheduledDeliveryAt: later(48), attachment: null });
    await confirmDelivery(team, s.orderReference, { ...handOver(), proof: null, justification: "Bon égaré, remise constatée par deux agents (fictif)" });

    const customer = await getCustomerDelivery(s.customer, s.orderReference);
    expect(customer?.status).toBe("DELIVERED");
    expect(customer?.events.find((event) => event.status === "INCIDENT")).toMatchObject({ incidentType: "CUSTOMER_ABSENT", note: "Personne au rendez-vous (fictif)" });
    expect(customer?.proofJustification).toContain("deux agents");
  });

  it("hands over once, even when two people confirm at the same time", async () => {
    const team = await admin();
    const s = await sale(team);
    await openDelivery(team, s.orderReference);
    await recordDeliveryStep(team, s.orderReference, collected());

    const outcomes = await Promise.allSettled([confirmDelivery(team, s.orderReference, handOver()), confirmDelivery(team, s.orderReference, handOver())]);

    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    expect(await db.deliveryEvent.count({ where: { status: "DELIVERED", delivery: { order: { reference: s.orderReference } } } })).toBe(1);
  });
});

describe("rights and what each one sees", () => {
  it("leaves every step and the hand-over to the team", async () => {
    const team = await admin();
    const s = await sale(team);
    await expect(openDelivery(s.seller, s.orderReference)).rejects.toBeInstanceOf(NotFoundError);
    await openDelivery(team, s.orderReference);

    await expect(recordDeliveryStep(s.seller, s.orderReference, collected())).rejects.toBeInstanceOf(NotFoundError);
    await expect(confirmDelivery(s.seller, s.orderReference, handOver())).rejects.toBeInstanceOf(NotFoundError);
    await expect(confirmDelivery(s.customer, s.orderReference, handOver())).rejects.toBeInstanceOf(NotFoundError);
    await expect(confirmUnitReady(s.customer, s.orderReference, ready)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("shows the seller the steps and the pickup, never the customer; and each party only their own", async () => {
    const team = await admin();
    const s = await sale(team);
    const other = await sale(team);
    await openDelivery(team, s.orderReference);
    await planDelivery(team, s.orderReference, { ...ready, pickupScheduledAt: null, destinationAddress: "Adresse du client (fictif)", estimatedDeliveryAt: null });
    await recordDeliveryStep(team, s.orderReference, collected());
    await reportDeliveryIncident(team, s.orderReference, { incidentType: "DELAY", occurredAt: at(), note: "Note pour le client (fictif)", attachment: { originalName: "retard.png", data: PNG } });

    const seen = await getSellerDelivery(s.seller, s.orderReference);
    expect(seen).not.toHaveProperty("destinationAddress");
    expect(seen).not.toHaveProperty("recipientName");
    expect(seen?.events.find((event) => event.status === "INCIDENT")).toMatchObject({ note: null, attachmentFileId: null });
    const customer = await getCustomerDelivery(s.customer, s.orderReference);
    expect(customer).not.toHaveProperty("pickupContactPhone");
    expect(customer?.destinationAddress).toBe("Adresse du client (fictif)");

    await expect(getSellerDelivery(other.seller, s.orderReference)).rejects.toBeInstanceOf(NotFoundError);
    await expect(getCustomerDelivery(other.customer, s.orderReference)).rejects.toBeInstanceOf(NotFoundError);
    await expect(confirmUnitReady(other.seller, s.orderReference, ready)).rejects.toBeInstanceOf(NotFoundError);

    const departure = customer?.events.find((event) => event.status === "COLLECTED")?.attachmentFileId ?? "";
    const incidentFile = customer?.events.find((event) => event.status === "INCIDENT")?.attachmentFileId ?? "";
    await expect(authorizeFileRead(s.customer, departure)).resolves.toMatchObject({ contentType: "image/png" });
    await expect(authorizeFileRead(s.seller, departure)).resolves.toMatchObject({ contentType: "image/png" });
    await expect(authorizeFileRead(s.seller, incidentFile)).rejects.toBeInstanceOf(NotFoundError);
    await expect(authorizeFileRead(other.customer, departure)).rejects.toBeInstanceOf(NotFoundError);
  });

});
