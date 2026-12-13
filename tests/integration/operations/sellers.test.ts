/**
 * Lot 23 on the seller side: the team suspends a seller (DRT-04) and checks a
 * change of payout details (INS-06). A suspension stops what is new and keeps
 * everything already done; a change of details is used only once validated.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/core/errors/app-error";
import { processOutboxBatch } from "@/core/events/outbox";
import {
  admissionEventHandlers,
  decidePayoutDetailsChange,
  getOwnPayoutDetails,
  reactivateSeller,
  requestPayoutDetailsChange,
  suspendSeller,
} from "@/modules/admissions";
import { findPublicVehicle } from "@/modules/catalog";
import { createListingDraft } from "@/modules/catalog";
import { approvePayout, getPayout, getSellerSale, preparePayout, recordPayoutExecution, startPayout } from "@/modules/finance";
import type { Principal } from "@/modules/identity";
import { acceptQuote, confirmPayment, declarePayment, setPaymentMethod } from "@/modules/sales";
import { type SellerFixture, createSeller, createValidatedPayoutDetails } from "../fixtures";
import { type AdminPrincipal, admin, quoted, recordTestRate, recordingMail, setUpSettings, verifiedCustomer } from "../customers/helpers";

const db = getDb();
const REASON = "Motif fictif (test)";
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);

beforeEach(async () => {
  await setUpSettings();
  await recordTestRate("5.0000");
  await setPaymentMethod({ code: "mobile_money", labels: { fr: "Mobile money", en: "Mobile money" }, instructions: null, isActive: true });
});

function sellerOf(seller: SellerFixture, companyStatus: "ACTIVE" | "SUSPENDED" = "ACTIVE"): Principal {
  return { kind: "seller", userId: seller.user.id, sessionId: "00000000-0000-7000-8000-000000000080", sellerCompanyId: seller.id, companyStatus };
}

const statusOf = async (id: string) => (await db.sellerCompany.findUniqueOrThrow({ where: { id }, select: { status: true } })).status;
const fieldsOf = async (promise: Promise<unknown>) => Object.keys(((await promise.catch((e: unknown) => e)) as ValidationError).fieldErrors);

/** Sends the queued admission events; answers with the e-mails. */
async function deliver() {
  const mail = recordingMail();
  await processOutboxBatch(admissionEventHandlers({ mail, baseUrl: "http://localhost:3000" }), { retry: { baseSeconds: 0, maxSeconds: 0 } });
  return mail.sent;
}

/** A seller with a published vehicle, an order paid and a second quote still waiting for the customer. */
async function sellerWithBusiness(team: AdminPrincipal) {
  const seller = await createSeller();
  const sale = await quoted({ seller });
  const { orderReference } = await acceptQuote(sale.customer, { requestReference: sale.reference, versionId: sale.versionId });
  const { paymentReference } = await declarePayment(sale.customer, orderReference, { methodCode: "mobile_money", externalReference: `MM-${Date.now()}`, proof: null });
  const waiting = await quoted({ seller });
  return { seller, sale, orderReference, paymentReference, waiting, team };
}

describe("suspending a seller (lot 23, DRT-04)", () => {
  it("stops new listings and new sales, keeps the history, and lets the team finish the orders in progress", async () => {
    const team = await admin();
    const { seller, orderReference, paymentReference, waiting } = await sellerWithBusiness(team);

    await suspendSeller(team, seller.id, { reason: REASON });
    expect(await statusOf(seller.id)).toBe("SUSPENDED");

    // Nothing new: no listing, no public vehicle, no acceptance of a quote sent before.
    await expect(createListingDraft(sellerOf(seller, "SUSPENDED"), {} as never)).rejects.toBeInstanceOf(ForbiddenError);
    expect(await findPublicVehicle(waiting.vehicle.vehicle.reference)).toBeNull();
    await expect(acceptQuote(waiting.customer, { requestReference: waiting.reference, versionId: waiting.versionId })).rejects.toMatchObject({ code: "VEHICLE_UNAVAILABLE" });

    // What was started goes on: the team confirms the payment, the seller still reads the sale.
    await confirmPayment(team, paymentReference);
    expect((await getSellerSale(sellerOf(seller, "SUSPENDED"), orderReference)).paidAt).not.toBeNull();

    // The history keeps the reason and the author; the seller is told.
    const transition = await db.statusTransition.findFirstOrThrow({ where: { entityType: "SELLER_COMPANY", entityId: seller.id, toStatus: "SUSPENDED" } });
    expect(transition).toMatchObject({ fromStatus: "ACTIVE", actorId: team.userId, reason: REASON });
    expect(await db.auditLog.count({ where: { action: "admissions.seller.suspended", entityId: seller.id, reason: REASON, actorId: team.userId } })).toBe(1);
    const mails = await deliver();
    expect(mails.find((mail) => mail.subject === "Votre compte vendeur est suspendu")?.text).toContain(REASON);
    expect(await db.notification.count({ where: { recipientId: seller.user.id, type: "admissions.seller.suspended" } })).toBe(1);

    await reactivateSeller(team, seller.id, { reason: "Situation régularisée (fictif)" });
    expect(await statusOf(seller.id)).toBe("ACTIVE");
    expect(await findPublicVehicle(waiting.vehicle.vehicle.reference)).not.toBeNull();
  });

  it("needs an administrator, a reason and the right state", async () => {
    const team = await admin();
    const seller = await createSeller();

    expect(await fieldsOf(suspendSeller(team, seller.id, { reason: "  " }))).toEqual(["reason"]);
    await expect(suspendSeller(sellerOf(seller), seller.id, { reason: REASON })).rejects.toBeInstanceOf(NotFoundError);
    await expect(suspendSeller(await verifiedCustomer(), seller.id, { reason: REASON })).rejects.toBeInstanceOf(NotFoundError);
    await expect(reactivateSeller(team, seller.id, { reason: REASON })).rejects.toBeInstanceOf(ConflictError);
    await expect(suspendSeller(team, "00000000-0000-7000-8000-000000000000", { reason: REASON })).rejects.toBeInstanceOf(NotFoundError);
    expect(await statusOf(seller.id)).toBe("ACTIVE");
  });
});

describe("changing payout details (lot 23, INS-06)", () => {
  const NEW = { accountHolderName: "Société Fictive", institutionName: "Banque Fictive", accountIdentifier: "DJ00-FICTIF-0001", additionalDetails: "" };

  it("keeps paying the validated account until the team validates the new one", async () => {
    const team = await admin();
    const seller = await createSeller();
    const old = await createValidatedPayoutDetails(seller);

    await requestPayoutDetailsChange(sellerOf(seller), NEW);
    const own = await getOwnPayoutDetails(sellerOf(seller));
    expect(own.validated?.id).toBe(old.id);
    expect(own.pending?.accountIdentifier).toBe(NEW.accountIdentifier);
    // The trace never holds the details themselves; the team is told there is a change to check.
    const trace = await db.auditLog.findFirstOrThrow({ where: { action: "admissions.payout_details.change_requested", entityId: seller.id } });
    expect(JSON.stringify(trace)).not.toContain(NEW.accountIdentifier);
    await deliver();
    expect(await db.notification.count({ where: { recipientId: team.userId, type: "admissions.payout_details.change_requested" } })).toBe(1);

    // A payout made now goes to the old account.
    await sellerSale(team, seller);
    const { reference } = await preparePayout(team, seller.id, "DJF");
    await approvePayout(team, reference);
    await startPayout(team, reference);
    await recordPayoutExecution(team, reference, { executionReference: "VIR-FICTIF-23", amount: "902500", proof: { originalName: "virement.png", data: PNG } });
    expect((await getPayout(team, reference)).payoutDetails?.accountIdentifier).toBe(old.accountIdentifier);

    expect(await fieldsOf(decidePayoutDetailsChange(team, own.pending!.id, { decision: "validate", reason: "" }))).toEqual(["reason"]);
    await decidePayoutDetailsChange(team, own.pending!.id, { decision: "validate", reason: "Vérifié par téléphone (fictif)" });
    const after = await getOwnPayoutDetails(sellerOf(seller));
    expect(after).toMatchObject({ validated: { accountIdentifier: NEW.accountIdentifier }, pending: null });
    expect((await db.sellerPayoutDetails.findUniqueOrThrow({ where: { id: old.id } })).status).toBe("REPLACED");
    expect(await db.auditLog.count({ where: { action: "admissions.payout_details.validated", reason: "Vérifié par téléphone (fictif)" } })).toBe(1);
    const mails = await deliver();
    expect(mails.map((mail) => mail.subject)).toContain("Vos nouvelles coordonnées de reversement sont validées");
    await expect(decidePayoutDetailsChange(team, own.pending!.id, { decision: "reject", reason: REASON })).rejects.toBeInstanceOf(ConflictError);
  });

  it("keeps the old account when the team refuses, and tells the seller why", async () => {
    const team = await admin();
    const seller = await createSeller();
    const old = await createValidatedPayoutDetails(seller);
    await requestPayoutDetailsChange(sellerOf(seller), NEW);
    // A second request replaces the first one still waiting.
    await requestPayoutDetailsChange(sellerOf(seller), { ...NEW, accountIdentifier: "DJ00-FICTIF-0002" });
    expect(await db.sellerPayoutDetails.count({ where: { sellerCompanyId: seller.id, status: "PENDING_VALIDATION" } })).toBe(1);

    const { pending } = await getOwnPayoutDetails(sellerOf(seller));
    await decidePayoutDetailsChange(team, pending!.id, { decision: "reject", reason: "Titulaire différent de la société (fictif)" });
    expect(await getOwnPayoutDetails(sellerOf(seller))).toMatchObject({ validated: { id: old.id }, pending: null });
    const mails = await deliver();
    expect(mails.find((mail) => mail.subject.includes("n’ont pas été validées"))?.text).toContain("Titulaire différent de la société (fictif)");
  });

  it("is refused to a suspended seller, for incomplete details, and for the details already validated", async () => {
    const seller = await createSeller();
    const old = await createValidatedPayoutDetails(seller);

    await expect(requestPayoutDetailsChange(sellerOf(seller, "SUSPENDED"), NEW)).rejects.toBeInstanceOf(ForbiddenError);
    expect(await fieldsOf(requestPayoutDetailsChange(sellerOf(seller), { ...NEW, accountIdentifier: " " }))).toEqual(["accountIdentifier"]);
    await expect(
      requestPayoutDetailsChange(sellerOf(seller), { accountHolderName: old.accountHolderName, institutionName: old.institutionName, accountIdentifier: old.accountIdentifier, additionalDetails: "" }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(decidePayoutDetailsChange(sellerOf(seller), old.id, { decision: "validate", reason: REASON })).rejects.toBeInstanceOf(NotFoundError);
  });
});

/** A sale paid, delivered, eligible to a payout. */
async function sellerSale(team: AdminPrincipal, seller: SellerFixture) {
  const sale = await quoted({ seller, quote: { price: "1000000", discount: "50000", fees: [{ label: "Livraison", amount: "30000" }] } });
  const { orderReference } = await acceptQuote(sale.customer, { requestReference: sale.reference, versionId: sale.versionId });
  const { paymentReference } = await declarePayment(sale.customer, orderReference, { methodCode: "mobile_money", externalReference: `MM-V-${Date.now()}`, proof: null });
  await confirmPayment(team, paymentReference);
  const order = await db.order.findUniqueOrThrow({ where: { reference: orderReference }, select: { id: true } });
  await db.delivery.create({
    data: { orderId: order.id, status: "DELIVERED", deliveredAt: new Date(), recipientName: "Destinataire fictif", deliveryConfirmedById: team.userId, proofJustification: "Remise fictive (test)" },
  });
  return orderReference;
}
