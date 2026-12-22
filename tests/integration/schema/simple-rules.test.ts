/**
 * The simple rules of the database: formats, bounds, required texts and frozen
 * columns. One case per rule; each names the rule expected to refuse the write.
 * The guarantees about stock, ownership and money have their own files.
 */
import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { generatePublicReference } from "@/core/references/public-reference";
import {
  SQLSTATE,
  allocationData,
  createAdmin,
  createApplication,
  createCategory,
  createConfirmedPayment,
  createCurrency,
  createCustomer,
  createPaymentMethod,
  createPayout,
  createPayoutDetails,
  createSale,
  createSaleEntry,
  createSeller,
  createStoredFile,
  createVehicle,
  minutesFromNow,
  orderData,
  paymentData,
  executedRefundData,
  refundData,
  reservationData,
  violation,
} from "../fixtures";

const db = getDb();
const HASH = "a".repeat(64);

type Case = { rule: string; write: () => Promise<unknown>; sqlState?: string };

async function invitationData(overrides: Record<string, unknown> = {}) {
  const admin = await createAdmin();
  const application = await createApplication({ status: "ACCEPTED", decidedById: admin.id, decidedAt: new Date() });
  return { applicationId: application.id, tokenHash: HASH, expiresAt: minutesFromNow(60), createdById: admin.id, ...overrides };
}

async function emailChallengeData(overrides: Record<string, unknown> = {}) {
  const admin = await createAdmin();
  return {
    purpose: "EMAIL_VERIFICATION" as const,
    userId: admin.id,
    email: admin.email,
    codeHash: HASH,
    maxAttempts: 5,
    expiresAt: minutesFromNow(10),
    ...overrides,
  };
}

async function companyData(overrides: Record<string, unknown> = {}) {
  const application = await createApplication();
  return { applicationId: application.id, legalName: "Garage Démo", contactEmail: application.email, ...overrides };
}

async function definition(overrides: Record<string, unknown> = {}) {
  return db.attributeDefinition.create({
    data: { code: "demo_attribute", labels: { fr: "Attribut (démo)" }, dataType: "OPTION", ...overrides },
  });
}

async function revisionData(overrides: Record<string, unknown> = {}) {
  const { vehicle, seller } = await createVehicle();
  return { vehicleId: vehicle.id, revisionNumber: 2, createdById: seller.user.id, ...overrides };
}

async function quoteData(overrides: Record<string, unknown> = {}) {
  const vehicle = await createVehicle();
  const customer = await createCustomer();
  return {
    reference: generatePublicReference("quote"),
    customerId: customer.id,
    vehicleId: vehicle.id,
    sellerCompanyId: vehicle.seller.id,
    ...overrides,
  };
}

async function quoteVersionData(overrides: Record<string, unknown> = {}) {
  const quote = await db.quote.create({ data: await quoteData() });
  const admin = await createAdmin();
  return {
    quoteId: quote.id,
    versionNumber: 1,
    currencyCode: "DJF",
    vehiclePriceAmountMinor: 1_000_000n,
    createdById: admin.id,
    ...overrides,
  };
}

async function feeData(overrides: Record<string, unknown> = {}) {
  const version = await db.quoteVersion.create({ data: await quoteVersionData() });
  return { quoteVersionId: version.id, currencyCode: "DJF", label: "Frais (démo)", amountMinor: 100n, ...overrides };
}

async function paidSale() {
  const sale = await createSale();
  const payment = await createConfirmedPayment(sale);
  return { sale, payment };
}

async function claimData(overrides: Record<string, unknown> = {}) {
  const sale = await createSale();
  return {
    reference: generatePublicReference("claim"),
    orderId: sale.order.id,
    customerId: sale.customer.id,
    reason: "Motif fictif",
    description: "Description fictive",
    ...overrides,
  };
}

async function notificationData(overrides: Record<string, unknown> = {}) {
  const admin = await createAdmin();
  return { recipientId: admin.id, type: "demo.event", params: {}, ...overrides };
}

const CASES: Case[] = [
  // Reference data
  { rule: "currencies_minor_unit_digits_check", write: () => createCurrency("XTS", 9) },
  { rule: "payment_methods_code_format_check", write: () => createPaymentMethod({ code: "Virement bancaire" }) },
  { rule: "payment_methods_labels_check", write: () => createPaymentMethod({ labels: {} }) },

  // Identity
  { rule: "users_full_name_check", write: () => createAdmin({ fullName: "   " }) },
  { rule: "users_locale_check", write: () => createAdmin({ locale: "de" }) },
  {
    rule: "customer_profiles_country_format_check",
    write: async () => {
      const customer = await createCustomer();
      return db.customerProfile.update({ where: { userId: customer.id }, data: { billingCountryCode: "dj" } });
    },
  },
  { rule: "seller_applications_company_name_check", write: () => createApplication({ companyName: "  " }) },
  {
    rule: "seller_invitations_validity_check",
    write: async () => db.sellerInvitation.create({ data: await invitationData({ expiresAt: new Date(0) }) }),
  },
  {
    rule: "otp_challenges_email_normalized_check",
    write: async () => db.otpChallenge.create({ data: await emailChallengeData({ email: "Admin@Example.test" }) }),
  },
  {
    rule: "otp_challenges_validity_check",
    write: async () => db.otpChallenge.create({ data: await emailChallengeData({ expiresAt: new Date(0) }) }),
  },
  {
    rule: "otp_challenges_outcome_check",
    write: async () =>
      db.otpChallenge.create({ data: await emailChallengeData({ consumedAt: new Date(), invalidatedAt: new Date() }) }),
  },
  {
    rule: "otp_challenges_live_user_key",
    sqlState: SQLSTATE.unique,
    write: async () => {
      const data = await emailChallengeData();
      await db.otpChallenge.create({ data });
      return db.otpChallenge.create({ data });
    },
  },
  { rule: "seller_companies_legal_name_check", write: async () => db.sellerCompany.create({ data: await companyData({ legalName: " " }) }) },
  {
    rule: "seller_companies_contact_email_normalized_check",
    write: async () => db.sellerCompany.create({ data: await companyData({ contactEmail: "Contact@Example.test" }) }),
  },
  { rule: "seller_companies_country_format_check", write: async () => db.sellerCompany.create({ data: await companyData({ countryCode: "dj" }) }) },
  { rule: "seller_companies_phone_format_check", write: async () => db.sellerCompany.create({ data: await companyData({ phone: "77000000" }) }) },
  { rule: "seller_payout_details_content_check", write: async () => createPayoutDetails(await createSeller(), { institutionName: "  " }) },

  // Files
  { rule: "stored_files_storage_key_check", write: () => createStoredFile({ storageKey: "Demo/Photo.JPG" }) },
  { rule: "stored_files_content_type_check", write: () => createStoredFile({ contentType: " " }) },
  { rule: "stored_files_byte_size_check", write: () => createStoredFile({ byteSize: 0n }) },
  {
    rule: "stored_files_write_once",
    write: async () => {
      const file = await createStoredFile();
      return db.storedFile.update({ where: { id: file.id }, data: { storageKey: "demo/autre.pdf" } });
    },
  },

  // Catalogue
  { rule: "vehicle_categories_code_format_check", write: () => createCategory({ code: "Voiture SUV" }) },
  { rule: "attribute_definitions_code_format_check", write: () => definition({ code: "Mileage-KM" }) },
  { rule: "attribute_definitions_labels_check", write: () => definition({ labels: [] }) },
  { rule: "attribute_definitions_unit_check", write: () => definition({ unit: " " }) },
  {
    rule: "attribute_options_code_format_check",
    write: async () =>
      db.attributeOption.create({ data: { attributeDefinitionId: (await definition()).id, code: "Diesel !", labels: { fr: "Diesel" } } }),
  },
  {
    rule: "attribute_options_labels_check",
    write: async () =>
      db.attributeOption.create({ data: { attributeDefinitionId: (await definition()).id, code: "diesel", labels: "Diesel" } }),
  },
  { rule: "listing_revisions_number_check", write: async () => db.listingRevision.create({ data: await revisionData({ revisionNumber: 0 }) }) },
  { rule: "listing_revisions_year_check", write: async () => db.listingRevision.create({ data: await revisionData({ modelYear: 1800 }) }) },
  {
    rule: "listing_revisions_country_format_check",
    write: async () => db.listingRevision.create({ data: await revisionData({ locationCountryCode: "dj" }) }),
  },
  {
    rule: "listing_revisions_write_once",
    write: async () => {
      const revision = await db.listingRevision.create({ data: await revisionData() });
      return db.listingRevision.update({ where: { id: revision.id }, data: { revisionNumber: 7 } });
    },
  },
  {
    rule: "listing_media_position_check",
    write: async () => {
      const { revisionId } = await createVehicle();
      const file = await createStoredFile();
      return db.listingMedia.create({ data: { listingRevisionId: revisionId, fileId: file.id, position: -1 } });
    },
  },

  // Commerce
  { rule: "quotes_reference_format_check", write: async () => db.quote.create({ data: await quoteData({ reference: "devis 1" }) }) },
  {
    rule: "quotes_permanent",
    write: async () => {
      const quote = await db.quote.create({ data: await quoteData() });
      return db.quote.update({ where: { id: quote.id }, data: { reference: generatePublicReference("quote") } });
    },
  },
  { rule: "quote_versions_number_check", write: async () => db.quoteVersion.create({ data: await quoteVersionData({ versionNumber: 0 }) }) },
  { rule: "quote_versions_sent_check", write: async () => db.quoteVersion.create({ data: await quoteVersionData({ status: "SENT" }) }) },
  {
    rule: "quote_versions_write_once",
    write: async () => {
      const version = await db.quoteVersion.create({ data: await quoteVersionData({ status: "SENT", sentAt: new Date() }) });
      return db.quoteVersion.update({ where: { id: version.id }, data: { sentAt: new Date(0) } });
    },
  },
  { rule: "quote_version_fees_label_check", write: async () => db.quoteVersionFee.create({ data: await feeData({ label: " " }) }) },
  { rule: "quote_version_fees_amount_check", write: async () => db.quoteVersionFee.create({ data: await feeData({ amountMinor: -1n }) }) },
  {
    rule: "reservations_write_once",
    write: async () => {
      const reservation = await db.reservation.create({ data: reservationData(await createVehicle(), await createCustomer()) });
      const other = await createCustomer();
      return db.reservation.update({ where: { id: reservation.id }, data: { customerId: other.id } });
    },
  },
  { rule: "order_number_counters_single_check", write: () => db.orderNumberCounter.create({ data: { id: "autre", lastNumber: 1 } }) },
  { rule: "order_number_counters_positive_check", write: () => db.orderNumberCounter.create({ data: { id: "orders", lastNumber: 0 } }) },
  {
    // The same running number, even with another country and another brand.
    rule: "orders_running_number_key",
    sqlState: SQLSTATE.unique,
    write: async () => {
      const [first, second] = [await createVehicle(), await createVehicle()];
      const customer = await createCustomer();
      await db.order.create({ data: orderData(first, customer, { reference: "DJ00001TO" }) });
      return db.order.create({ data: orderData(second, customer, { reference: "CN00001BY" }) });
    },
  },
  {
    rule: "orders_reference_format_check",
    write: async () => db.order.create({ data: orderData(await createVehicle(), await createCustomer(), { reference: "commande 1" }) }),
  },
  {
    rule: "orders_snapshots_check",
    write: async () =>
      db.order.create({ data: orderData(await createVehicle(), await createCustomer(), { vehicleSnapshot: "une voiture" }) }),
  },
  {
    rule: "order_fees_label_check",
    write: async () =>
      db.orderFee.create({ data: { orderId: (await createSale()).order.id, currencyCode: "DJF", label: " ", amountMinor: 1n } }),
  },
  {
    rule: "order_fees_amount_check",
    write: async () =>
      db.orderFee.create({ data: { orderId: (await createSale()).order.id, currencyCode: "DJF", label: "Frais (démo)", amountMinor: -1n } }),
  },

  // Finance
  {
    rule: "payments_reference_format_check",
    write: async () => db.payment.create({ data: await paymentData(await createSale(), { reference: "paiement 1" }) }),
  },
  {
    rule: "payments_external_reference_check",
    write: async () => db.payment.create({ data: await paymentData(await createSale(), { externalReference: " VIR-1 " }) }),
  },
  {
    rule: "refunds_reference_format_check",
    write: async () => {
      const { sale, payment } = await paidSale();
      return db.refund.create({ data: refundData(payment, sale.admin.id, { reference: "remboursement 1" }) });
    },
  },
  {
    rule: "refunds_amount_check",
    write: async () => {
      const { sale, payment } = await paidSale();
      return db.refund.create({ data: refundData(payment, sale.admin.id, { amountMinor: 0n }) });
    },
  },
  {
    rule: "refunds_reason_check",
    write: async () => {
      const { sale, payment } = await paidSale();
      return db.refund.create({ data: refundData(payment, sale.admin.id, { reason: "  " }) });
    },
  },
  {
    rule: "seller_ledger_entries_refund_key",
    sqlState: SQLSTATE.unique,
    write: async () => {
      const { sale, payment } = await paidSale();
      const refund = await db.refund.create({ data: executedRefundData(payment, sale.admin.id) });
      const line = { entryType: "REFUND" as const, amountMinor: -100_000n, refundId: refund.id };
      await createSaleEntry(sale, line);
      return createSaleEntry(sale, line);
    },
  },
  { rule: "payouts_reference_format_check", write: async () => createPayout(await createSeller(), { reference: "reversement 1" }) },
  {
    rule: "payout_allocations_release_check",
    write: async () => {
      const sale = await createSale();
      const allocation = await db.payoutAllocation.create({
        data: allocationData(await createPayout(sale.seller), await createSaleEntry(sale)),
      });
      return db.payoutAllocation.update({ where: { id: allocation.id }, data: { releasedAt: new Date() } });
    },
  },

  // Operations
  {
    rule: "deliveries_pickup_phone_format_check",
    write: async () => db.delivery.create({ data: { orderId: (await createSale()).order.id, pickupContactPhone: "77 00 00 00" } }),
  },
  { rule: "claims_reference_format_check", write: async () => db.claim.create({ data: await claimData({ reference: "réclamation 1" }) }) },
  { rule: "claims_content_check", write: async () => db.claim.create({ data: await claimData({ description: "   " }) }) },

  // Traceability
  {
    rule: "documents_reference_format_check",
    write: async () => {
      const sale = await createSale();
      const file = await createStoredFile();
      return db.document.create({
        data: { reference: "document 1", type: "ORDER_CONFIRMATION", fileId: file.id, customerId: sale.customer.id, orderId: sale.order.id },
      });
    },
  },
  { rule: "notifications_type_check", write: async () => db.notification.create({ data: await notificationData({ type: " " }) }) },
  { rule: "notifications_params_check", write: async () => db.notification.create({ data: await notificationData({ params: [] }) }) },
  {
    rule: "notifications_write_once",
    write: async () => {
      const notification = await db.notification.create({ data: await notificationData({ readAt: new Date() }) });
      return db.notification.update({ where: { id: notification.id }, data: { readAt: null } });
    },
  },
  {
    rule: "status_transitions_status_check",
    write: () =>
      db.statusTransition.create({ data: { entityType: "ORDER", entityId: "018f0000-0000-7000-8000-000000000003", toStatus: " " } }),
  },
  { rule: "audit_logs_action_check", write: () => db.auditLog.create({ data: { action: " ", entityType: "demo", entityId: "1" } }) },
  {
    rule: "audit_logs_metadata_check",
    write: () => db.auditLog.create({ data: { action: "demo.action", entityType: "demo", entityId: "1", metadata: [] } }),
  },
];

describe("simple rules", () => {
  it.each(CASES)("$rule refuses the write it exists for", async ({ rule, write, sqlState }) => {
    expect(await violation(write())).toEqual({ sqlState: sqlState ?? SQLSTATE.check, constraint: rule });
  });

  it("covers every rule once", () => {
    const rules = CASES.map((testCase) => testCase.rule);

    expect(new Set(rules).size).toBe(rules.length);
  });
});

describe("rule coverage", () => {
  it("leaves no hand-written rule without a test that names it", async () => {
    const { readFileSync, readdirSync } = await import("node:fs");
    const tests = readdirSync(__dirname)
      .map((file) => readFileSync(`${__dirname}/${file}`, "utf8"))
      .join("\n");
    const sql = [
      "20261119070100_integrity_rules",
      "20261119120100_authentication_rules",
      "20261202100000_user_locale_rule",
      "20261202120100_seller_application_rules",
      "20261202140100_seller_dossier_rules",
      "20261203100100_customer_sales_rules",
      "20261203120000_payment_rules",
      "20261203140000_commission_rules",
      "20261205090000_delivery_rules",
      "20261206090000_after_sales",
      "20261207090000_document_rules",
      "20261209090000_email_deliveries",
      "20261222090000_order_numbers",
      "20261222093000_chinese_locale",
    ]
      .map((migration) => readFileSync(`prisma/migrations/${migration}/migration.sql`, "utf8"))
      .join("\n");
    const rules = new Set([
      ...[...sql.matchAll(/ADD CONSTRAINT "([a-z_]+)"/g)].map((match) => match[1] ?? ""),
      ...[...sql.matchAll(/CREATE UNIQUE INDEX "([a-z_]+)"/g)].map((match) => match[1] ?? ""),
      ...[...sql.matchAll(/CREATE TRIGGER "([a-z_]+_(?:permanent|write_once|no_delete|final_status))"/g)].map((match) => match[1] ?? ""),
      ...[...sql.matchAll(/CONSTRAINT = '([a-z_]+)'/g)].map((match) => match[1] ?? ""),
      ...[...sql.matchAll(/rule := '([a-z_]+)'/g)].map((match) => match[1] ?? ""),
    ]);

    // "<table>_no_delete" rules are exercised from a list of tables in protection.test.ts.
    const isNamed = (rule: string) =>
      tests.includes(`"${rule}"`) ||
      (rule.endsWith("_no_delete") && tests.includes(`table: "${rule.replace(/_no_delete$/, "")}"`));

    expect(rules.size).toBeGreaterThan(150);
    expect([...rules].filter((rule) => !isNamed(rule))).toEqual([]);
  });
});
