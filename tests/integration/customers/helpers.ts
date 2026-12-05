import { getDb } from "@/core/db/client";
import { processOutboxBatch } from "@/core/events/outbox";
import type { MailMessage, MailTransport } from "@/core/mail/mail-transport";
import { setOnboardingSettings } from "@/modules/admissions";
import { createCustomerRequest, customerEventHandlers, sendQuoteVersion } from "@/modules/customers";
import type { Principal } from "@/modules/identity";
import { paymentEventHandlers, salesEventHandlers, setOrderHoldHours } from "@/modules/sales";
import { type SellerFixture, createAdmin, createCurrency, createCustomer, createVehicle } from "../fixtures";

const db = getDb();

export type CustomerPrincipal = Extract<Principal, { kind: "customer" }>;
export type AdminPrincipal = Extract<Principal, { kind: "admin" }>;

/** Test values only, the same as the decisions of 2 December 2026. */
export const CODE_SETTINGS = { invitationHours: 72, codeMinutes: 10, codeMaxAttempts: 5, codeResendSeconds: 60 };
export const HOLD_HOURS = 72;
export const HOUR = 3_600_000;

export async function setUpSettings(): Promise<void> {
  await createCurrency("DJF", 0);
  await setOnboardingSettings(CODE_SETTINGS, null);
  await setOrderHoldHours(HOLD_HOURS, null);
}

export async function verifiedCustomer(): Promise<CustomerPrincipal> {
  const fixture = await createCustomer({ emailVerifiedAt: new Date() });
  return { kind: "customer", userId: fixture.id, sessionId: "00000000-0000-7000-8000-000000000020" };
}

export async function admin(): Promise<AdminPrincipal> {
  const user = await createAdmin();
  return { kind: "admin", userId: user.id, sessionId: "00000000-0000-7000-8000-000000000021", secondFactor: "verified" };
}

export function recordingMail(): MailTransport & { sent: MailMessage[] } {
  const sent: MailMessage[] = [];
  return { name: "disabled", configured: true, sent, async send(message) { sent.push(message); return { messageId: `m-${sent.length}` }; } };
}

/** Delivers the queued events of the customer space and of the orders; answers with the e-mails sent. */
export async function deliver(): Promise<MailMessage[]> {
  const mail = recordingMail();
  const options = { mail, baseUrl: "http://localhost:3000" };
  await processOutboxBatch({ ...customerEventHandlers(options), ...salesEventHandlers(options), ...paymentEventHandlers(options) }, { retry: { baseSeconds: 0, maxSeconds: 0 } });
  return mail.sent;
}

/** A valid quote input: 1 500 000 DJF, one known fee, valid until a date to come. */
export function quoteInput(overrides: Partial<Parameters<typeof sendQuoteVersion>[2]> = {}) {
  const later = new Date(Date.now() + 10 * 24 * HOUR).toISOString().slice(0, 10);
  return {
    price: "1500000",
    currencyCode: "DJF",
    discount: "",
    fees: [{ label: "Frais de dossier", amount: "10000" }],
    validUntil: later,
    paymentTerms: "Virement à la plateforme, en une fois.",
    deliveryTerms: "Retrait chez le vendeur à Djibouti.",
    message: "",
    ...overrides,
  };
}

/** A public vehicle, a verified customer's quote request about it, and a sent quote version. */
export async function quoted(options: { customer?: CustomerPrincipal; seller?: SellerFixture; quote?: Partial<Parameters<typeof sendQuoteVersion>[2]> } = {}) {
  const customer = options.customer ?? (await verifiedCustomer());
  const moderator = await admin();
  const vehicle = await createVehicle({ seller: options.seller });
  const { reference } = await createCustomerRequest(customer, { vehicleReference: vehicle.vehicle.reference, kind: "QUOTE", message: "Quel est votre meilleur prix ?" });
  await sendQuoteVersion(moderator, reference, quoteInput(options.quote));
  const version = await db.quoteVersion.findFirstOrThrow({ where: { quote: { request: { reference } }, status: "SENT" } });
  return { customer, moderator, vehicle, reference, versionId: version.id };
}

/**
 * A platform commission rate for tests, started in the past. Explicitly
 * fictitious (lot 16): 5 %, never a production value.
 */
export async function recordTestRate(ratePercent = "5.0000", effectiveFrom = new Date("2026-01-01T00:00:00Z")) {
  const author = await createAdmin();
  return db.commissionRule.create({
    data: { ratePercent, appliesAfterDiscount: true, includesFees: false, roundingMode: "HALF_UP", effectiveFrom, createdById: author.id },
  });
}
