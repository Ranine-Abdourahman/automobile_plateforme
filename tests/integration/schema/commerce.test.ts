import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { readConstraintViolation } from "@/core/db/constraint-violation";
import { isWriteConflict } from "@/core/db/write-conflict";
import { generatePublicReference } from "@/core/references/public-reference";
import {
  SQLSTATE,
  createAdmin,
  createCurrency,
  createCustomer,
  createSale,
  createSeller,
  createVehicle,
  orderData,
  rejections,
  reservationData,
  runConcurrently,
  violation,
} from "../fixtures";

const db = getDb();

async function quoteFixture() {
  const vehicle = await createVehicle();
  const customer = await createCustomer();
  const admin = await createAdmin();
  const quote = await db.quote.create({
    data: {
      reference: generatePublicReference("quote"),
      customerId: customer.id,
      vehicleId: vehicle.id,
      sellerCompanyId: vehicle.seller.id,
    },
  });
  const versionData = (versionNumber: number, overrides: Record<string, unknown> = {}) => ({
    quoteId: quote.id,
    versionNumber,
    currencyCode: "DJF",
    vehiclePriceAmountMinor: 1_000_000n,
    createdById: admin.id,
    ...overrides,
  });
  return { vehicle, customer, admin, quote, versionData };
}

describe("quotes", () => {
  it("name the seller that really owns the vehicle", async () => {
    const vehicle = await createVehicle();
    const customer = await createCustomer();
    const stranger = await createSeller();

    const refused = await violation(
      db.quote.create({
        data: {
          reference: generatePublicReference("quote"),
          customerId: customer.id,
          vehicleId: vehicle.id,
          sellerCompanyId: stranger.id,
        },
      }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "quotes_vehicle_id_seller_company_id_fkey" });
  });

  it("are addressed to a customer, not to any account", async () => {
    const vehicle = await createVehicle();
    const admin = await createAdmin();

    const refused = await violation(
      db.quote.create({
        data: {
          reference: generatePublicReference("quote"),
          customerId: admin.id,
          vehicleId: vehicle.id,
          sellerCompanyId: vehicle.seller.id,
        },
      }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "quotes_customer_id_fkey" });
  });

  it("keep each revision as a numbered version", async () => {
    const { versionData } = await quoteFixture();
    await db.quoteVersion.create({ data: versionData(1) });

    const refused = await violation(db.quoteVersion.create({ data: versionData(1) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "quote_versions_quote_id_version_number_key" });
  });

  it("have one version open to the customer at a time", async () => {
    const { versionData } = await quoteFixture();
    const sent = { status: "SENT" as const, sentAt: new Date() };
    await db.quoteVersion.create({ data: versionData(1, sent) });

    const refused = await violation(db.quoteVersion.create({ data: versionData(2, sent) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "quote_versions_sent_quote_key" });
  });

  it("have at most one accepted version", async () => {
    const { versionData } = await quoteFixture();
    const accepted = { status: "ACCEPTED" as const, sentAt: new Date(), acceptedAt: new Date() };
    await db.quoteVersion.create({ data: versionData(1, accepted) });

    const refused = await violation(db.quoteVersion.create({ data: versionData(2, accepted) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "quote_versions_accepted_quote_key" });
  });

  it("cannot be accepted without the date of acceptance", async () => {
    const { versionData } = await quoteFixture();

    const refused = await violation(db.quoteVersion.create({ data: versionData(1, { status: "ACCEPTED", sentAt: new Date() }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "quote_versions_accepted_check" });
  });

  it("refuse a discount larger than the price", async () => {
    const { versionData } = await quoteFixture();

    const refused = await violation(db.quoteVersion.create({ data: versionData(1, { discountAmountMinor: 1_000_001n }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "quote_versions_amounts_check" });
  });

  it("refuse a fee in another currency than the quote", async () => {
    const { versionData } = await quoteFixture();
    await createCurrency("USD", 2);
    const version = await db.quoteVersion.create({ data: versionData(1) });

    const refused = await violation(
      db.quoteVersionFee.create({
        data: { quoteVersionId: version.id, currencyCode: "USD", label: "Livraison (démo)", amountMinor: 100n },
      }),
    );

    expect(refused).toEqual({
      sqlState: SQLSTATE.foreignKey,
      constraint: "quote_version_fees_quote_version_id_currency_code_fkey",
    });
  });

  it("accept a fee whose amount is not known yet: the quote then has no final total", async () => {
    const { versionData } = await quoteFixture();
    const version = await db.quoteVersion.create({ data: versionData(1) });

    const fee = await db.quoteVersionFee.create({
      data: { quoteVersionId: version.id, currencyCode: "DJF", label: "Livraison (à déterminer)" },
    });

    expect(fee.amountMinor).toBeNull();
  });
});

describe("reservations", () => {
  it("allow one active reservation per vehicle", async () => {
    const vehicle = await createVehicle();
    await db.reservation.create({ data: reservationData(vehicle, await createCustomer()) });

    const refused = await violation(db.reservation.create({ data: reservationData(vehicle, await createCustomer()) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "reservations_active_vehicle_key" });
  });

  it("free the vehicle for another customer once expired or cancelled", async () => {
    const vehicle = await createVehicle();
    const first = await db.reservation.create({ data: reservationData(vehicle, await createCustomer()) });
    await db.reservation.update({ where: { id: first.id }, data: { status: "EXPIRED" } });

    const second = await db.reservation.create({ data: reservationData(vehicle, await createCustomer()) });

    expect(second.status).toBe("ACTIVE");
  });

  it("give the unit to one customer only when two reserve at the same moment", async () => {
    const vehicle = await createVehicle();
    const customers = [await createCustomer(), await createCustomer()];

    const outcomes = await runConcurrently(
      customers.map((customer) => (tx) => tx.reservation.create({ data: reservationData(vehicle, customer) })),
    );

    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    expect(rejections(outcomes).map(readConstraintViolation)).toEqual([
      { sqlState: SQLSTATE.unique, constraint: "reservations_active_vehicle_key" },
    ]);
    expect(await db.reservation.count({ where: { vehicleId: vehicle.id, status: "ACTIVE" } })).toBe(1);
  });

  it("must end after they start", async () => {
    const vehicle = await createVehicle();

    const refused = await violation(
      db.reservation.create({ data: reservationData(vehicle, await createCustomer(), { expiresAt: new Date(0) }) }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "reservations_validity_check" });
  });

  it("cannot be created on a vehicle that already has an order in progress", async () => {
    const sale = await createSale();

    const refused = await violation(db.reservation.create({ data: reservationData(sale.vehicle, await createCustomer()) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.exclusion, constraint: "reservations_vehicle_not_ordered" });
  });
});

describe("orders", () => {
  it("allow one order in progress per vehicle", async () => {
    const sale = await createSale();

    const refused = await violation(db.order.create({ data: orderData(sale.vehicle, await createCustomer()) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "orders_active_vehicle_key" });
  });

  it("let the vehicle be ordered again once the previous order is cancelled", async () => {
    const sale = await createSale();
    await db.order.update({ where: { id: sale.order.id }, data: { status: "CANCELLED" } });

    const second = await db.order.create({ data: orderData(sale.vehicle, await createCustomer()) });

    expect(second.status).toBe("AWAITING_CONFIRMATION");
  });

  it("give the unit to one customer only when two buy at the same moment", async () => {
    const vehicle = await createVehicle();
    const customers = [await createCustomer(), await createCustomer()];

    const outcomes = await runConcurrently(
      customers.map((customer) => (tx) => tx.order.create({ data: orderData(vehicle, customer) })),
    );

    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    expect(rejections(outcomes).map(readConstraintViolation)).toEqual([
      { sqlState: SQLSTATE.unique, constraint: "orders_active_vehicle_key" },
    ]);
    expect(await db.order.count({ where: { vehicleId: vehicle.id } })).toBe(1);
  });

  it("cannot be created on a vehicle another customer has reserved", async () => {
    const vehicle = await createVehicle();
    await db.reservation.create({ data: reservationData(vehicle, await createCustomer()) });

    const refused = await violation(db.order.create({ data: orderData(vehicle, await createCustomer()) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.exclusion, constraint: "orders_vehicle_not_reserved_by_other" });
  });

  it("can follow the customer's own reservation of the vehicle", async () => {
    const vehicle = await createVehicle();
    const customer = await createCustomer();
    const reservation = await db.reservation.create({ data: reservationData(vehicle, customer) });

    const order = await db.order.create({ data: orderData(vehicle, customer, { reservationId: reservation.id }) });

    expect(order.reservationId).toBe(reservation.id);
  });

  it("cannot use the reservation of another customer", async () => {
    const vehicle = await createVehicle();
    const reservation = await db.reservation.create({ data: reservationData(vehicle, await createCustomer()) });
    // Once expired it no longer holds the unit: only the link itself is at stake.
    await db.reservation.update({ where: { id: reservation.id }, data: { status: "EXPIRED" } });

    const refused = await violation(
      db.order.create({ data: orderData(vehicle, await createCustomer(), { reservationId: reservation.id }) }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "orders_reservation_id_vehicle_id_customer_id_fkey" });
  });

  it.each(["ReadCommitted", "RepeatableRead", "Serializable"] as const)(
    "give the unit to one customer only when one reserves while another buys (%s)",
    async (isolationLevel) => {
      const vehicle = await createVehicle();
      const buyer = await createCustomer();
      const booker = await createCustomer();

      const outcomes = await runConcurrently(
        [
          (tx) => tx.order.create({ data: orderData(vehicle, buyer) }),
          (tx) => tx.reservation.create({ data: reservationData(vehicle, booker) }),
        ],
        isolationLevel,
      );

      // The loser is refused by the rule, or told to retry and then refused by the rule.
      expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
      const [lost] = rejections(outcomes);
      expect(isWriteConflict(lost) || readConstraintViolation(lost)?.sqlState === SQLSTATE.exclusion).toBe(true);
      const orders = await db.order.count({ where: { vehicleId: vehicle.id } });
      const reservations = await db.reservation.count({ where: { vehicleId: vehicle.id } });
      expect(orders + reservations).toBe(1);
    },
  );

  it("name the seller that really owns the vehicle", async () => {
    const vehicle = await createVehicle();
    const stranger = await createSeller();

    const refused = await violation(
      db.order.create({ data: orderData(vehicle, await createCustomer(), { sellerCompanyId: stranger.id }) }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "orders_vehicle_id_seller_company_id_fkey" });
  });

  it("sell a revision of the vehicle itself, not of another vehicle", async () => {
    const vehicle = await createVehicle();
    const other = await createVehicle();

    const refused = await violation(
      db.order.create({ data: orderData(vehicle, await createCustomer(), { listingRevisionId: other.revisionId }) }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "orders_listing_revision_id_vehicle_id_fkey" });
  });

  it("sell an approved revision only, never a pending proposal", async () => {
    const vehicle = await createVehicle();
    const proposal = await db.listingRevision.create({
      data: { vehicleId: vehicle.id, revisionNumber: 2, createdById: vehicle.seller.user.id, priceAmountMinor: 1n, currencyCode: "DJF" },
    });

    const refused = await violation(
      db.order.create({ data: orderData(vehicle, await createCustomer(), { listingRevisionId: proposal.id }) }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "orders_listing_revision_approved" });
  });

  it("let a customer cancel and order again while another customer orders, without a deadlock", async () => {
    const sale = await createSale();
    const rival = await createCustomer();
    let rivalIsWaiting: () => void = () => undefined;
    const rivalStarted = new Promise<void>((resolve) => {
      rivalIsWaiting = resolve;
    });

    const outcomes = await runConcurrently([
      async (tx) => {
        await tx.order.update({ where: { id: sale.order.id }, data: { status: "CANCELLED" } });
        await rivalStarted;
        // Leave the rival the time to reach the database and wait there.
        await new Promise((resolve) => setTimeout(resolve, 400));
        return tx.order.create({ data: orderData(sale.vehicle, sale.customer) });
      },
      async (tx) => {
        rivalIsWaiting();
        return tx.order.create({ data: orderData(sale.vehicle, rival) });
      },
    ]);

    expect(outcomes.map((outcome) => outcome.status)).toEqual(["fulfilled", "rejected"]);
    expect(rejections(outcomes).map(readConstraintViolation)).toEqual([
      { sqlState: SQLSTATE.unique, constraint: "orders_active_vehicle_key" },
    ]);
  });

  it("let a purchase convert a reservation while the expiry task expires it, without a deadlock", async () => {
    const vehicle = await createVehicle();
    const customer = await createCustomer();
    const reservation = await db.reservation.create({ data: reservationData(vehicle, customer) });
    let orderIsInserted: () => void = () => undefined;
    const orderInserted = new Promise<void>((resolve) => {
      orderIsInserted = resolve;
    });

    const outcomes = await runConcurrently([
      async (tx) => {
        await tx.order.create({ data: orderData(vehicle, customer, { reservationId: reservation.id }) });
        orderIsInserted();
        // Leave the expiry task the time to reach the reservation and wait there.
        await new Promise((resolve) => setTimeout(resolve, 400));
        return tx.reservation.update({ where: { id: reservation.id }, data: { status: "CONVERTED" } });
      },
      async (tx) => {
        await orderInserted;
        return tx.reservation.update({ where: { id: reservation.id }, data: { status: "EXPIRED" } });
      },
    ]);

    // No deadlock: the second to write meets a hold that has already ended, and is told so
    // (reservations_final_status, lot 14): a converted hold is never expired afterwards, nor the reverse.
    expect(rejections(outcomes).map(readConstraintViolation)).toEqual([{ sqlState: SQLSTATE.check, constraint: "reservations_final_status" }]);
    // The expiry wrote first: the purchase is undone as a whole, so no order stays without its hold.
    expect(outcomes.map((outcome) => outcome.status)).toEqual(["rejected", "fulfilled"]);
    expect(await db.order.count({ where: { vehicleId: vehicle.id } })).toBe(0);
    expect(await db.reservation.count({ where: { vehicleId: vehicle.id, status: "ACTIVE" } })).toBe(0);
  });

  it("are placed by a customer, not by any account", async () => {
    const vehicle = await createVehicle();
    const admin = await createAdmin();

    const refused = await violation(
      db.order.create({ data: { ...orderData(vehicle, await createCustomer()), customerId: admin.id } }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "orders_customer_id_fkey" });
  });

  it("are not created twice when the same request is replayed", async () => {
    const vehicle = await createVehicle();
    const other = await createVehicle();
    const customer = await createCustomer();
    await db.order.create({ data: orderData(vehicle, customer, { idempotencyKey: "requete-1" }) });

    const refused = await violation(db.order.create({ data: orderData(other, customer, { idempotencyKey: "requete-1" }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "orders_idempotency_key_key" });
  });

  it.each([
    ["the price", { vehiclePriceAmountMinor: 1n }],
    ["the discount", { discountAmountMinor: 10n }],
    ["the description of the vehicle", { vehicleSnapshot: { brand: "Autre" } }],
    ["the seller details", { sellerSnapshot: { legalName: "Autre" } }],
    ["the customer details", { customerSnapshot: { fullName: "Autre" } }],
    ["the accepted terms", { termsSnapshot: { payment: "Autres conditions" } }],
  ])("keep %s as it was when the sale was made", async (_label, change) => {
    const sale = await createSale();

    const refused = await violation(db.order.update({ where: { id: sale.order.id }, data: change }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "orders_write_once" });
  });

  it("are not altered when the catalogue or the profile changes afterwards", async () => {
    const sale = await createSale();

    await db.listingRevision.create({
      data: {
        vehicleId: sale.vehicle.id,
        revisionNumber: 2,
        createdById: sale.seller.user.id,
        priceAmountMinor: 750_000n,
        currencyCode: "DJF",
        brand: "Marque modifiée",
      },
    });
    await db.user.update({ where: { id: sale.customer.id }, data: { fullName: "Nom modifié" } });
    await db.sellerCompany.update({ where: { id: sale.seller.id }, data: { legalName: "Raison sociale modifiée" } });

    const order = await db.order.findUniqueOrThrow({ where: { id: sale.order.id } });
    expect(order.vehiclePriceAmountMinor).toBe(1_000_000n);
    expect(order.vehicleSnapshot).toEqual(sale.order.vehicleSnapshot);
    expect(order.customerSnapshot).toEqual(sale.order.customerSnapshot);
    expect(order.sellerSnapshot).toEqual(sale.order.sellerSnapshot);
  });

  it("keep their seller: the vehicle cannot change owner after the sale", async () => {
    const sale = await createSale();
    const other = await createSeller();

    const refused = await violation(
      db.$executeRaw`UPDATE vehicles SET seller_company_id = ${other.id}::uuid WHERE id = ${sale.vehicle.id}::uuid`,
    );

    expect(refused.sqlState).toBe(SQLSTATE.check);
    expect(refused.constraint).toBe("vehicles_write_once");
  });

  it("protect the vehicle they sold from deletion", async () => {
    const sale = await createSale();

    const refused = await violation(db.$executeRaw`DELETE FROM vehicles WHERE id = ${sale.vehicle.id}::uuid`);

    expect(refused.sqlState).toBe(SQLSTATE.restrict);
    expect(refused.constraint).toMatch(/_vehicle_id(_seller_company_id)?_fkey$/);
  });

  it("refuse a discount larger than the price", async () => {
    const vehicle = await createVehicle();

    const refused = await violation(
      db.order.create({ data: orderData(vehicle, await createCustomer(), { discountAmountMinor: 2_000_000n }) }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "orders_amounts_check" });
  });

  it("refuse a fee in another currency than the order", async () => {
    const sale = await createSale();
    await createCurrency("USD", 2);

    const refused = await violation(
      db.orderFee.create({ data: { orderId: sale.order.id, currencyCode: "USD", label: "Frais (démo)", amountMinor: 100n } }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "order_fees_order_id_currency_code_fkey" });
  });

  it("keep their fees: a fee is neither changed nor removed", async () => {
    const sale = await createSale();
    const fee = await db.orderFee.create({
      data: { orderId: sale.order.id, currencyCode: "DJF", label: "Frais (démo)", amountMinor: 20_000n },
    });

    const changed = await violation(db.orderFee.update({ where: { id: fee.id }, data: { amountMinor: 1n } }));
    const removed = await violation(db.orderFee.delete({ where: { id: fee.id } }));

    expect(changed).toEqual({ sqlState: SQLSTATE.check, constraint: "order_fees_permanent" });
    expect(removed).toEqual({ sqlState: SQLSTATE.check, constraint: "order_fees_permanent" });
  });
});
