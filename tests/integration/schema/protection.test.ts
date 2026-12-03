/**
 * What cannot be undone: rows that are never deleted, identifiers that never
 * change, values that are fixed from the start, and guards that cannot be
 * tricked into looking at another table.
 */
import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { generatePublicReference } from "@/core/references/public-reference";
import {
  SQLSTATE,
  createAdmin,
  createApplication,
  createConfirmedPayment,
  createCustomer,
  createPayout,
  createPayoutDetails,
  createSale,
  createSeller,
  createVehicle,
  minutesFromNow,
  refundData,
  reservationData,
  violation,
} from "../fixtures";

const db = getDb();

type Row = { id: string };

const UNDELETABLE: Array<{ table: string; create: () => Promise<Row> }> = [
  {
    table: "customer_requests",
    create: async () => {
      const [customer, vehicle] = [await createCustomer(), await createVehicle()];
      return db.customerRequest.create({
        data: { reference: generatePublicReference("request"), customerId: customer.id, vehicleId: vehicle.id, sellerCompanyId: vehicle.seller.id, kind: "INFORMATION" },
      });
    },
  },
  { table: "seller_applications", create: () => createApplication() },
  {
    table: "seller_invitations",
    create: async () => {
      const admin = await createAdmin();
      const application = await createApplication({ status: "ACCEPTED", decidedById: admin.id, decidedAt: new Date() });
      return db.sellerInvitation.create({
        data: { applicationId: application.id, tokenHash: "a".repeat(64), expiresAt: minutesFromNow(60), createdById: admin.id },
      });
    },
  },
  {
    table: "seller_companies",
    create: async () => {
      const application = await createApplication();
      return db.sellerCompany.create({
        data: { applicationId: application.id, legalName: "Garage Démo", contactEmail: application.email },
      });
    },
  },
  { table: "seller_payout_details", create: async () => createPayoutDetails(await createSeller()) },
  {
    table: "seller_company_documents",
    create: async () => {
      const seller = await createSeller();
      const file = await db.storedFile.create({ data: { storageKey: `seller-documents/${seller.id}/demo.pdf`, contentType: "application/pdf", byteSize: 10n } });
      return db.sellerCompanyDocument.create({ data: { sellerCompanyId: seller.id, kind: "COMMERCIAL_REGISTER", storedFileId: file.id } });
    },
  },
  {
    table: "quote_versions",
    create: async () => {
      const vehicle = await createVehicle();
      const quote = await db.quote.create({
        data: {
          reference: generatePublicReference("quote"),
          customerId: (await createCustomer()).id,
          vehicleId: vehicle.id,
          sellerCompanyId: vehicle.seller.id,
        },
      });
      return db.quoteVersion.create({
        data: {
          quoteId: quote.id,
          versionNumber: 1,
          currencyCode: "DJF",
          vehiclePriceAmountMinor: 1_000_000n,
          createdById: vehicle.seller.admin.id,
        },
      });
    },
  },
  { table: "reservations", create: async () => db.reservation.create({ data: reservationData(await createVehicle(), await createCustomer()) }) },
  { table: "orders", create: async () => (await createSale()).order },
  { table: "payments", create: async () => createConfirmedPayment(await createSale()) },
  {
    table: "refunds",
    create: async () => {
      const sale = await createSale();
      return db.refund.create({ data: refundData(await createConfirmedPayment(sale), sale.admin.id) });
    },
  },
  { table: "payouts", create: async () => createPayout(await createSeller()) },
  { table: "deliveries", create: async () => db.delivery.create({ data: { orderId: (await createSale()).order.id } }) },
  {
    table: "claims",
    create: async () => {
      const sale = await createSale();
      return db.claim.create({
        data: {
          reference: generatePublicReference("claim"),
          orderId: sale.order.id,
          customerId: sale.customer.id,
          reason: "Motif fictif",
          description: "Description fictive",
        },
      });
    },
  },
];

describe("rows that are never deleted", () => {
  it.each(UNDELETABLE)("$table keeps a row even when nothing refers to it yet", async ({ table, create }) => {
    const row = await create();

    // The table name comes from the list above, never from an input.
    const refused = await violation(db.$executeRawUnsafe(`DELETE FROM "${table}" WHERE id = $1::uuid`, row.id));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: `${table}_no_delete` });
  });

  it("keeps the refundable amount of a payment: an executed refund cannot disappear to make room for another", async () => {
    const sale = await createSale();
    const payment = await createConfirmedPayment(sale);
    const refund = await db.refund.create({ data: refundData(payment, sale.admin.id, { amountMinor: 1_000_000n }) });

    await violation(db.$executeRaw`DELETE FROM refunds WHERE id = ${refund.id}::uuid`);
    const second = await violation(db.refund.create({ data: refundData(payment, sale.admin.id, { amountMinor: 1n }) }));

    expect(second).toEqual({ sqlState: SQLSTATE.check, constraint: "refunds_within_payment" });
  });
});

describe("identifiers that never change", () => {
  it.each(["payments", "orders", "refunds", "payouts", "vehicles", "users"])(
    "%s keeps its identifier, so history and audit lines keep pointing to it",
    async (table) => {
      const sale = await createSale();
      const payment = await createConfirmedPayment(sale);
      await db.refund.create({ data: refundData(payment, sale.admin.id) });
      await createPayout(sale.seller);

      const refused = await violation(db.$executeRawUnsafe(`UPDATE "${table}" SET id = gen_random_uuid()`));

      expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: `${table}_write_once` });
    },
  );

  it("keeps a customer profile on its own account", async () => {
    const customer = await createCustomer();
    const other = await db.user.create({ data: { email: "autre@example.test", role: "CUSTOMER", fullName: "Autre Client" } });

    const refused = await violation(db.customerProfile.update({ where: { userId: customer.id }, data: { userId: other.id } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "customer_profiles_write_once" });
  });

  it("keeps a seller account in its own company: it cannot move to another seller and read its sales", async () => {
    const seller = await createSeller();
    const other = await createSeller();

    const refused = await violation(db.user.update({ where: { id: seller.user.id }, data: { sellerCompanyId: other.id } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "users_write_once" });
  });
});

describe("values fixed from the start, even when they start empty", () => {
  it("keeps validated payout details as validated: no instruction can be added afterwards", async () => {
    const seller = await createSeller();
    const details = await createPayoutDetails(seller, { status: "VALIDATED", validatedById: seller.admin.id, validatedAt: new Date() });

    const refused = await violation(
      db.sellerPayoutDetails.update({ where: { id: details.id }, data: { additionalDetails: "Verser plutôt sur un autre compte" } }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "seller_payout_details_write_once" });
  });

  it("keeps an order without reservation as it was: no reservation can be attached after the purchase", async () => {
    const sale = await createSale();
    await db.order.update({ where: { id: sale.order.id }, data: { status: "CANCELLED" } });
    const reservation = await db.reservation.create({ data: reservationData(sale.vehicle, sale.customer) });

    const refused = await violation(db.order.update({ where: { id: sale.order.id }, data: { reservationId: reservation.id } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "orders_write_once" });
  });

  it("still lets a value that is expected later be recorded once: the proof of a payment", async () => {
    const sale = await createSale();
    const payment = await db.payment.create({
      data: {
        reference: generatePublicReference("payment"),
        orderId: sale.order.id,
        currencyCode: "DJF",
        amountMinor: 1_000_000n,
        paymentMethodId: (await db.paymentMethod.create({ data: { code: "demo_transfer", labels: { fr: "Virement (démo)" } } })).id,
        recordedById: sale.customer.id,
      },
    });

    const updated = await db.payment.update({ where: { id: payment.id }, data: { externalReference: "VIR-2026-0042" } });

    expect(updated.externalReference).toBe("VIR-2026-0042");
  });
});

describe("guards that cannot be tricked", () => {
  it("check the real payment even when the session has a temporary table of the same name", async () => {
    const sale = await createSale();
    const payment = await createConfirmedPayment(sale);
    const tooMuch = refundData(payment, sale.admin.id, { amountMinor: 50_000_000n });

    const attempt = db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        "CREATE TEMP TABLE payments (id uuid, status text, amount_minor bigint, updated_at timestamptz) ON COMMIT DROP",
      );
      await tx.$executeRawUnsafe(
        "INSERT INTO pg_temp.payments VALUES ($1::uuid, 'CONFIRMED', 99000000000, now())",
        payment.id,
      );
      await tx.$executeRawUnsafe(
        `INSERT INTO public.refunds (id, reference, payment_id, order_id, currency_code, amount_minor, reason, requested_by_id)
         VALUES (gen_random_uuid(), $1, $2::uuid, $3::uuid, 'DJF', $4, 'Motif fictif', $5::uuid)`,
        tooMuch.reference,
        payment.id,
        payment.orderId,
        tooMuch.amountMinor,
        sale.admin.id,
      );
    });

    expect(await violation(attempt)).toEqual({ sqlState: SQLSTATE.check, constraint: "refunds_within_payment" });
    expect(await db.refund.count()).toBe(0);
  });
});
