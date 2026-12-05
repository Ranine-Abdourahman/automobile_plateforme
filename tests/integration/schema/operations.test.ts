import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { generatePublicReference } from "@/core/references/public-reference";
import { SQLSTATE, createConfirmedPayment, createCustomer, createSale, createStoredFile, violation } from "../fixtures";

const db = getDb();

describe("deliveries", () => {
  it("exist once per order", async () => {
    const sale = await createSale();
    await db.delivery.create({ data: { orderId: sale.order.id } });

    const refused = await violation(db.delivery.create({ data: { orderId: sale.order.id } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "deliveries_order_id_key" });
  });

  it("have their own state, which the order and the payment do not move", async () => {
    const sale = await createSale();
    const delivery = await db.delivery.create({ data: { orderId: sale.order.id } });

    await db.order.update({ where: { id: sale.order.id }, data: { status: "AWAITING_PAYMENT" } });
    await db.order.update({ where: { id: sale.order.id }, data: { status: "CONFIRMED" } });

    expect((await db.delivery.findUniqueOrThrow({ where: { id: delivery.id } })).status).toBe("TO_COLLECT");
  });

  it("cannot be delivered without a recipient, an administrator and a proof or a justification", async () => {
    const sale = await createSale();
    const delivery = await db.delivery.create({ data: { orderId: sale.order.id } });

    const refused = await violation(
      db.delivery.update({
        where: { id: delivery.id },
        data: { status: "DELIVERED", deliveredAt: new Date(), recipientName: "Client Démo", deliveryConfirmedById: sale.admin.id },
      }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "deliveries_delivered_check" });
  });

  it("are delivered with the date, the recipient, the administrator and the proof", async () => {
    const sale = await createSale();
    await createConfirmedPayment(sale);
    const proof = await createStoredFile();
    const delivery = await db.delivery.create({ data: { orderId: sale.order.id } });

    const delivered = await db.delivery.update({
      where: { id: delivery.id },
      data: {
        status: "DELIVERED",
        deliveredAt: new Date(),
        recipientName: "Client Démo",
        deliveryConfirmedById: sale.admin.id,
        proofFileId: proof.id,
        deliveryReserves: "Rayure sur le pare-chocs (fictif)",
      },
    });

    expect(delivered.status).toBe("DELIVERED");
  });

  it("keep the proof and the recipient of a hand-over as recorded", async () => {
    const sale = await createSale();
    await createConfirmedPayment(sale);
    const delivery = await db.delivery.create({
      data: {
        orderId: sale.order.id,
        status: "DELIVERED",
        deliveredAt: new Date(),
        recipientName: "Client Démo",
        deliveryConfirmedById: sale.admin.id,
        proofJustification: "Remise constatée par deux agents (fictif)",
      },
    });

    const refused = await violation(db.delivery.update({ where: { id: delivery.id }, data: { recipientName: "Quelqu'un d'autre" } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "deliveries_write_once" });
  });
});

describe("deliveries, lot 18", () => {
  const handOver = (adminId: string) => ({
    status: "DELIVERED" as const,
    deliveredAt: new Date(),
    recipientName: "Client Démo",
    deliveryConfirmedById: adminId,
    proofJustification: "Remise constatée (fictif)",
  });

  it("are never handed over without a confirmed payment", async () => {
    const sale = await createSale();
    const delivery = await db.delivery.create({ data: { orderId: sale.order.id } });

    const updated = await violation(db.delivery.update({ where: { id: delivery.id }, data: handOver(sale.admin.id) }));
    const inserted = await violation(db.delivery.create({ data: { orderId: (await createSale()).order.id, ...handOver(sale.admin.id) } }));

    expect(updated).toEqual({ sqlState: SQLSTATE.check, constraint: "deliveries_paid_before_handover" });
    expect(inserted).toEqual({ sqlState: SQLSTATE.check, constraint: "deliveries_paid_before_handover" });
  });

  it("stay delivered", async () => {
    const sale = await createSale();
    await createConfirmedPayment(sale);
    const delivery = await db.delivery.create({ data: { orderId: sale.order.id, ...handOver(sale.admin.id) } });

    const refused = await violation(db.delivery.update({ where: { id: delivery.id }, data: { status: "INCIDENT" } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "deliveries_final_status" });
  });

  it("keep the seller's confirmation with its author, once", async () => {
    const sale = await createSale();
    const delivery = await db.delivery.create({ data: { orderId: sale.order.id } });

    const halfDone = await violation(db.delivery.update({ where: { id: delivery.id }, data: { sellerReadyAt: new Date() } }));
    await db.delivery.update({ where: { id: delivery.id }, data: { sellerReadyAt: new Date(), sellerReadyById: sale.seller.user.id } });
    const rewritten = await violation(db.delivery.update({ where: { id: delivery.id }, data: { sellerReadyAt: new Date(Date.now() + 60_000) } }));
    const unknownAuthor = await violation(
      db.delivery.create({ data: { orderId: (await createSale()).order.id, sellerReadyAt: new Date(), sellerReadyById: "00000000-0000-7000-8000-0000000000ff" } }),
    );

    expect(halfDone).toEqual({ sqlState: SQLSTATE.check, constraint: "deliveries_seller_ready_check" });
    expect(rewritten).toEqual({ sqlState: SQLSTATE.check, constraint: "deliveries_seller_ready_once" });
    expect(unknownAuthor).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "deliveries_seller_ready_by_id_fkey" });
  });

  it("attach only a stored file to a step", async () => {
    const sale = await createSale();
    const delivery = await db.delivery.create({ data: { orderId: sale.order.id } });
    const step = { deliveryId: delivery.id, status: "COLLECTED" as const, occurredAt: new Date(), recordedById: sale.admin.id };

    await db.deliveryEvent.create({ data: { ...step, attachmentFileId: (await createStoredFile()).id } });
    const refused = await violation(db.deliveryEvent.create({ data: { ...step, attachmentFileId: "00000000-0000-7000-8000-0000000000ff" } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "delivery_events_attachment_file_id_fkey" });
  });
});

describe("delivery events", () => {
  async function deliveryFixture() {
    const sale = await createSale();
    const delivery = await db.delivery.create({ data: { orderId: sale.order.id } });
    return { delivery, admin: sale.admin };
  }

  it("are permanent: the history of a delivery is never rewritten", async () => {
    const { delivery, admin } = await deliveryFixture();
    const event = await db.deliveryEvent.create({
      data: { deliveryId: delivery.id, status: "COLLECTED", occurredAt: new Date(), recordedById: admin.id },
    });

    const changed = await violation(db.deliveryEvent.update({ where: { id: event.id }, data: { note: "réécrit" } }));
    const removed = await violation(db.deliveryEvent.delete({ where: { id: event.id } }));

    expect(changed).toEqual({ sqlState: SQLSTATE.check, constraint: "delivery_events_permanent" });
    expect(removed).toEqual({ sqlState: SQLSTATE.check, constraint: "delivery_events_permanent" });
  });

  it("name the kind of incident when they report one, and only then", async () => {
    const { delivery, admin } = await deliveryFixture();

    const refused = await violation(
      db.deliveryEvent.create({
        data: { deliveryId: delivery.id, status: "INCIDENT", occurredAt: new Date(), recordedById: admin.id },
      }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "delivery_events_incident_check" });
  });

  it("keep a failed delivery traceable and open to a new appointment", async () => {
    const { delivery, admin } = await deliveryFixture();
    const step = { deliveryId: delivery.id, recordedById: admin.id };

    await db.deliveryEvent.create({
      data: { ...step, status: "INCIDENT", incidentType: "CUSTOMER_ABSENT", occurredAt: new Date("2026-11-19T08:00:00Z") },
    });
    await db.deliveryEvent.create({
      data: { ...step, status: "DELIVERY_SCHEDULED", occurredAt: new Date("2026-11-19T10:00:00Z") },
    });

    const history = await db.deliveryEvent.findMany({ where: { deliveryId: delivery.id }, orderBy: { occurredAt: "asc" } });
    expect(history.map((event) => event.status)).toEqual(["INCIDENT", "DELIVERY_SCHEDULED"]);
  });
});

describe("claims", () => {
  function claimData(orderId: string, customerId: string, overrides: Record<string, unknown> = {}) {
    return {
      reference: generatePublicReference("claim"),
      orderId,
      customerId,
      reason: "Motif fictif",
      description: "Description fictive",
      ...overrides,
    };
  }

  it("are opened by the customer of the order, not by another customer", async () => {
    const sale = await createSale();
    const stranger = await createCustomer();

    const refused = await violation(db.claim.create({ data: claimData(sale.order.id, stranger.id) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "claims_order_id_customer_id_fkey" });
  });

  it("cannot be closed without a reason, an author and a date", async () => {
    const sale = await createSale();

    const refused = await violation(
      db.claim.create({ data: claimData(sale.order.id, sale.customer.id, { status: "CLOSED", closedAt: new Date() }) }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "claims_closure_check" });
  });

  it("cannot be resolved without the resolution that was proposed", async () => {
    const sale = await createSale();

    const refused = await violation(db.claim.create({ data: claimData(sale.order.id, sale.customer.id, { status: "RESOLVED" }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "claims_resolution_check" });
  });

  it("cannot be moved to another order", async () => {
    const sale = await createSale();
    const other = await createSale({ customer: sale.customer });
    const claim = await db.claim.create({ data: claimData(sale.order.id, sale.customer.id) });

    const refused = await violation(db.claim.update({ where: { id: claim.id }, data: { orderId: other.order.id } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "claims_write_once" });
  });
});
