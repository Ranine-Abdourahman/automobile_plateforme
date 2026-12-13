/**
 * Lot 24, acceptance: the whole journey of the specification, by the real
 * functions of each role and their real sessions. A seller goes from the
 * application to the activation, publishes; a customer signs up, asks for a
 * quote, buys and pays; the team confirms, delivers, freezes the commission
 * and pays the seller out. Codes and links are read from the e-mails sent.
 * Every amount is fictitious (test values, not decisions).
 */
import { beforeEach, describe, expect, it } from "vitest";
import { getEnv } from "@/core/config/env";
import { getDb } from "@/core/db/client";
import { ForbiddenError } from "@/core/errors/app-error";
import { processOutboxBatch } from "@/core/events/outbox";
import type { MailMessage } from "@/core/mail/mail-transport";
import {
  acceptApplication,
  admissionEventHandlers,
  createDossierAccess,
  decideSellerFile,
  requestInvitationCode,
  saveDossier,
  submitDossier,
  submitSellerApplication,
  uploadDossierDocument,
  verifyInvitationCode,
} from "@/modules/admissions";
import {
  addListingMedia,
  catalogEventHandlers,
  createListingDraft,
  decideListingRevision,
  findPublicVehicle,
  installLaunchReferential,
  submitListing,
} from "@/modules/catalog";
import { createCustomerRequest, customerEventHandlers, sendQuoteVersion, signUpCustomer, verifyCustomerEmail } from "@/modules/customers";
import { approvePayout, getPayout, getSellerPayouts, getSellerSale, preparePayout, recordPayoutExecution, startPayout } from "@/modules/finance";
import { resolveOnboardingSession, resolvePrincipal, signIn } from "@/modules/identity";
import {
  acceptQuote,
  confirmDelivery,
  confirmPayment,
  confirmUnitReady,
  declarePayment,
  deliveryEventHandlers,
  getOwnOrder,
  openDelivery,
  paymentEventHandlers,
  planDelivery,
  recordDeliveryStep,
  salesEventHandlers,
  setPaymentMethod,
} from "@/modules/sales";
import { admin, quoteInput, recordTestRate, recordingMail, setUpSettings } from "../customers/helpers";

const db = getDb();
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100)]);
const PDF = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(200, 32)]);
const SELLER_EMAIL = "contact@garage-recette.example.test";
const SELLER_PASSWORD = "mot-de-passe-recette-vendeur";
const CUSTOMER_EMAIL = "client@recette.example.test";
const CUSTOMER_PASSWORD = "mot-de-passe-recette-client";
const HOUR = 3_600_000;

/** Every handler of the platform, with a mailbox that keeps what was sent. */
async function deliver(): Promise<MailMessage[]> {
  const mail = recordingMail();
  const options = { mail, baseUrl: "http://localhost:3000", encryptionKey: getEnv().AUTH_ENCRYPTION_KEY };
  await processOutboxBatch(
    {
      ...admissionEventHandlers(options),
      ...catalogEventHandlers(options),
      ...customerEventHandlers(options),
      ...salesEventHandlers(options),
      ...paymentEventHandlers(options),
      ...deliveryEventHandlers(options),
    },
    { retry: { baseSeconds: 0, maxSeconds: 0 } },
  );
  return mail.sent;
}

const linkToken = (mails: MailMessage[]) => /\/inscription-vendeur\/([A-Za-z0-9_-]{43})/.exec(mails.map((m) => m.text).join("\n"))?.[1] ?? "";
const sixDigits = (mail: MailMessage | undefined) => /(\d{6})/.exec(mail?.text ?? "")?.[1] ?? "";

beforeEach(async () => {
  await setUpSettings();
  await installLaunchReferential(db);
  await recordTestRate("5.0000");
  await setPaymentMethod({ code: "mobile_money", labels: { fr: "Mobile money", en: "Mobile money" }, instructions: null, isActive: true });
});

describe("the journey of the specification (lot 24)", () => {
  it("takes a seller from the application to a payout, through a customer's purchase", async () => {
    const team = await admin();

    // 1. Application (REC01) and first acceptance (REC03: no right yet).
    await submitSellerApplication({ companyName: "Garage Recette SARL", email: SELLER_EMAIL, phone: "+25377000009", ip: null, locale: "fr" });
    const application = await db.sellerApplication.findFirstOrThrow({ where: { email: SELLER_EMAIL } });
    await acceptApplication(team, application.id, { expected: "RECEIVED" });
    const token = linkToken(await deliver());
    expect(token).not.toBe("");

    // 2. Link and code (REC02): another address gets nothing, the right code opens the right file.
    await expect(requestInvitationCode({ token, email: "autre@example.test", ip: null })).rejects.toMatchObject({ fieldErrors: { email: [expect.stringContaining("ne correspond pas")] } });
    expect((await deliver()).filter((mail) => mail.to === "autre@example.test")).toEqual([]);
    await requestInvitationCode({ token, email: SELLER_EMAIL, ip: null });
    const code = sixDigits((await deliver()).find((mail) => mail.to === SELLER_EMAIL));
    const onboardingSession = await verifyInvitationCode({ token, code, ip: null });
    const onboarding = await resolveOnboardingSession(onboardingSession.sessionToken);
    expect(onboarding).toMatchObject({ kind: "seller_onboarding", sellerApplicationId: application.id });
    await expect(verifyInvitationCode({ token, code, ip: null })).rejects.toThrow();

    // 3. The file, submitted: the seller signs in but can neither publish nor sell (REC03).
    const category = await db.vehicleCategory.findUniqueOrThrow({ where: { code: "car-suv" } });
    await createDossierAccess(onboarding, { fullName: "Gérant Recette", password: SELLER_PASSWORD, confirmation: SELLER_PASSWORD });
    await saveDossier(onboarding, {
      legalName: "Garage Recette SARL",
      tradeName: "Garage Recette",
      countryCode: "dj",
      city: "Djibouti",
      address: "Adresse fictive",
      representativeName: "Gérant Recette",
      representativeTitle: "Gérant",
      phone: "+253 77 00 00 09",
      activityDescription: "Vente de véhicules d’occasion (fictif).",
      accountHolderName: "Garage Recette SARL",
      institutionName: "Banque fictive",
      accountIdentifier: "DJ00-RECETTE-0001",
      categoryIds: [category.id],
    });
    await uploadDossierDocument(onboarding, { kind: "COMMERCIAL_REGISTER", originalName: "registre.pdf", data: PDF });
    await uploadDossierDocument(onboarding, { kind: "REPRESENTATIVE_ID", originalName: "identite.png", data: PNG });
    await submitDossier(onboarding);
    const pending = await resolvePrincipal((await signIn({ email: SELLER_EMAIL, password: SELLER_PASSWORD, ip: null })).sessionToken);
    expect(pending).toMatchObject({ kind: "seller", companyStatus: "PENDING_VALIDATION" });
    await expect(createListingDraft(pending, { categoryId: category.id })).rejects.toBeInstanceOf(ForbiddenError);

    // 4. Final activation, then a listing approved by the team (REC05).
    const company = await db.sellerCompany.findFirstOrThrow({ where: { applicationId: application.id } });
    await decideSellerFile(team, company.id, { decision: "activate" });
    const seller = await resolvePrincipal((await signIn({ email: SELLER_EMAIL, password: SELLER_PASSWORD, ip: null })).sessionToken);
    expect(seller).toMatchObject({ kind: "seller", companyStatus: "ACTIVE" });
    const draft = await createListingDraft(seller, {
      categoryId: category.id,
      brand: "Marque Recette",
      modelName: "Modèle Recette",
      modelYear: "2020",
      condition: "USED",
      price: "1000000",
      currencyCode: "DJF",
      locationCity: "Djibouti",
      locationCountryCode: "DJ",
      description: "Véhicule fictif de recette.",
      identifier: "VF1RECETTE0000001",
      attributes: { body_type: "suv", mileage_km: "50000", seats: "5", doors: "5", fuel_type: "diesel", transmission: "automatic" },
    });
    await addListingMedia(seller, draft.reference, { kind: "PHOTO", originalName: "face.png", data: PNG });
    await submitListing(seller, draft.reference);
    expect(await findPublicVehicle(draft.reference)).toBeNull();
    const revision = await db.listingRevision.findFirstOrThrow({ where: { vehicle: { reference: draft.reference }, status: "SUBMITTED" } });
    await decideListingRevision(team, revision.id, { decision: "approve" });
    expect(await findPublicVehicle(draft.reference)).not.toBeNull();

    // 5. A customer signs up, proves the address, asks for a quote.
    const signedUp = await signUpCustomer({ email: CUSTOMER_EMAIL, fullName: "Client Recette", password: CUSTOMER_PASSWORD, confirmation: CUSTOMER_PASSWORD, phone: "", locale: "fr", ip: null });
    const customer = await resolvePrincipal(signedUp.sessionToken);
    await verifyCustomerEmail(customer, { code: sixDigits((await deliver()).find((mail) => mail.to === CUSTOMER_EMAIL)) });
    const { reference: requestReference } = await createCustomerRequest(customer, { vehicleReference: draft.reference, kind: "QUOTE", message: "Votre meilleur prix ? (fictif)" });

    // 6. The team quotes; the customer accepts; the unit is held.
    await sendQuoteVersion(team, requestReference, quoteInput({ price: "1000000", discount: "50000", fees: [{ label: "Livraison", amount: "30000" }] }));
    const version = await db.quoteVersion.findFirstOrThrow({ where: { quote: { request: { reference: requestReference } }, status: "SENT" } });
    const { orderReference } = await acceptQuote(customer, { requestReference, versionId: version.id });
    expect((await getOwnOrder(customer, orderReference)).status).toBe("AWAITING_PAYMENT");
    expect(await findPublicVehicle(draft.reference)).toMatchObject({ commercialStatus: "RESERVED" });

    // 7. Payment declared with a proof: still not paid (REC07) until the team confirms it.
    const { paymentReference } = await declarePayment(customer, orderReference, { methodCode: "mobile_money", externalReference: "MM-RECETTE-1", proof: { originalName: "recu.png", data: PNG } });
    expect((await getOwnOrder(customer, orderReference)).status).toBe("AWAITING_PAYMENT");
    await confirmPayment(team, paymentReference);
    expect((await getOwnOrder(customer, orderReference)).status).toBe("CONFIRMED");

    // 8. Commission frozen on the sale (REC08): 5 % of 950 000, fees excluded.
    expect((await getSellerSale(seller, orderReference)).commission).toMatchObject({ commissionAmountMinor: 47_500n });

    // 9. Delivery with its proof (REC10).
    const later = (hours: number) => new Date(Date.now() + hours * HOUR);
    const ready = { pickupAddress: "Hangar fictif", pickupContactName: "Contact fictif", pickupContactPhone: "+253 77 00 00 08", pickupConditions: "" };
    await openDelivery(team, orderReference);
    await confirmUnitReady(seller, orderReference, ready);
    await planDelivery(team, orderReference, { ...ready, pickupScheduledAt: later(2), destinationAddress: "Djibouti-ville (fictif)", estimatedDeliveryAt: later(48) });
    await recordDeliveryStep(team, orderReference, { status: "COLLECTED", occurredAt: new Date(), note: "Bon état (fictif)", attachment: null });
    await recordDeliveryStep(team, orderReference, { status: "IN_TRANSIT", occurredAt: new Date(), note: "", attachment: null });
    await recordDeliveryStep(team, orderReference, { status: "DELIVERY_SCHEDULED", occurredAt: new Date(), note: "", scheduledDeliveryAt: later(24), attachment: null });
    await confirmDelivery(team, orderReference, { deliveredAt: new Date(), recipientName: "Client Recette", reserves: "", proof: { originalName: "bon.png", data: PNG }, justification: "" });
    const delivered = await db.delivery.findFirstOrThrow({ where: { order: { reference: orderReference } } });
    expect(delivered).toMatchObject({ status: "DELIVERED", recipientName: "Client Recette" });
    expect(delivered.proofFileId).not.toBeNull();

    // 10. The payout, to the details validated with the file (REC09).
    expect((await getSellerPayouts(seller)).statement[0]).toMatchObject({ eligibleMinor: 902_500n });
    const { reference: payoutReference } = await preparePayout(team, company.id, "DJF");
    await approvePayout(team, payoutReference);
    await startPayout(team, payoutReference);
    await recordPayoutExecution(team, payoutReference, { executionReference: "VIR-RECETTE-1", amount: "902500", proof: { originalName: "virement.png", data: PNG } });
    const payout = await getPayout(seller, payoutReference);
    expect(payout).toMatchObject({ status: "EXECUTED", amountMinor: 902_500n });
    expect(payout.payoutDetails?.accountIdentifier).toBe("DJ00-RECETTE-0001");
    expect((await getSellerPayouts(seller)).statement[0]).toMatchObject({ eligibleMinor: 0n, paidMinor: 902_500n });

    // Every step is traced, with its author.
    const traces = await db.auditLog.findMany({ select: { action: true } });
    for (const action of ["admissions.application.accept", "admissions.dossier.activate", "catalog.listing.approve", "sales.payment.confirmed", "finance.payout.executed"]) {
      expect(traces.map((trace) => trace.action)).toContain(action);
    }
  });
});
