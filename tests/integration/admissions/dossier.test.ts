import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError, ValidationError } from "@/core/errors/app-error";
import { processOutboxBatch } from "@/core/events/outbox";
import type { MailMessage, MailTransport } from "@/core/mail/mail-transport";
import {
  DOSSIER_EVENTS,
  admissionEventHandlers,
  createDossierAccess,
  decideSellerFile,
  getDossier,
  getSellerFileReview,
  removeDossierDocument,
  saveDossier,
  sellerFileDecisions,
  submitDossier,
  uploadDossierDocument,
} from "@/modules/admissions";
import { type Principal, authorizeFileRead, can, resolvePrincipal, signIn } from "@/modules/identity";
import { createAdmin, createApplication, createCategory } from "../fixtures";

const db = getDb();
const PASSWORD = "mot-de-passe-vendeur-1";
const PDF = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(200, 32)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100)]);

type Onboarding = Extract<Principal, { kind: "seller_onboarding" }>;

async function verifiedAdmin(): Promise<Extract<Principal, { kind: "admin" }>> {
  const admin = await createAdmin();
  return { kind: "admin", userId: admin.id, sessionId: "00000000-0000-7000-8000-000000000000", secondFactor: "verified" };
}

/** A company whose address was just proven by the code: the state lot 08 leaves. */
async function onboarding(email = "vendeur@garage.example.test") {
  const admin = await createAdmin();
  const application = await createApplication({ email, status: "ACCEPTED", decidedById: admin.id, decidedAt: new Date() });
  const company = await db.sellerCompany.create({
    data: { applicationId: application.id, legalName: application.companyName, contactEmail: email, phone: application.phone },
  });
  const principal: Onboarding = { kind: "seller_onboarding", sessionId: "00000000-0000-7000-8000-000000000001", sellerApplicationId: application.id };
  return { application, company, principal, email };
}

const COMPLETE = {
  legalName: "Garage Test SARL",
  tradeName: "Garage Test",
  countryCode: "dj",
  city: "Djibouti",
  address: "Rue de Venise, Plateau du Serpent",
  representativeName: "Amina Test",
  representativeTitle: "Gérante",
  phone: "+253 77 00 00 01",
  activityDescription: "Vente de voitures et de pick-up d’occasion.",
  accountHolderName: "Garage Test SARL",
  institutionName: "Banque Démo",
  accountIdentifier: "DJ00 0000 0000",
};

/** A file ready to submit: account, fields, a category, payout details and the two required documents. */
async function completeFile() {
  const context = await onboarding();
  const category = await createCategory();
  await createDossierAccess(context.principal, { fullName: "Amina Test", password: PASSWORD, confirmation: PASSWORD });
  await saveDossier(context.principal, { ...COMPLETE, categoryIds: [category.id] });
  await uploadDossierDocument(context.principal, { kind: "COMMERCIAL_REGISTER", originalName: "registre.pdf", data: PDF });
  await uploadDossierDocument(context.principal, { kind: "REPRESENTATIVE_ID", originalName: "identite.png", data: PNG });
  return { ...context, category };
}

function recordingMail(): MailTransport & { sent: MailMessage[] } {
  const sent: MailMessage[] = [];
  return { name: "disabled", configured: true, sent, async send(message) { sent.push(message); return { messageId: `m-${sent.length}` }; } };
}

describe("the seller file (lot 09)", () => {
  it("starts with the access: the seller account is created and can sign in, without any seller right", async () => {
    const { principal, email, company } = await onboarding();

    await createDossierAccess(principal, { fullName: "Amina Test", password: PASSWORD, confirmation: PASSWORD });
    const session = await signIn({ email, password: PASSWORD, ip: null });
    const seller = await resolvePrincipal(session.sessionToken);

    expect(seller).toMatchObject({ kind: "seller", sellerCompanyId: company.id, companyStatus: "REGISTRATION_IN_PROGRESS" });
    expect(can.publishVehicle(seller)).toBe(false);
    expect(can.sell(seller)).toBe(false);
  });

  it("refuses a second access, and a password that does not match its confirmation", async () => {
    const { principal } = await onboarding();

    await expect(createDossierAccess(principal, { fullName: "A", password: PASSWORD, confirmation: "autre" })).rejects.toBeInstanceOf(ValidationError);
    await createDossierAccess(principal, { fullName: "Amina Test", password: PASSWORD, confirmation: PASSWORD });
    await expect(createDossierAccess(principal, { fullName: "Amina Test", password: PASSWORD, confirmation: PASSWORD })).rejects.toBeInstanceOf(ConflictError);
    expect(await db.user.count({ where: { role: "SELLER" } })).toBe(1);
  });

  it("saves a draft with partial fields, and gives it back as saved", async () => {
    const { principal } = await onboarding();

    await saveDossier(principal, { legalName: "  Garage   Test SARL ", city: "Djibouti", countryCode: "dj" });

    const file = await getDossier(principal);
    expect(file).toMatchObject({ legalName: "Garage Test SARL", city: "Djibouti", countryCode: "DJ", address: null, editable: true });
    expect(file.missing).toContain("address");
  });

  it("refuses a malformed phone or country next to the field, and saves nothing", async () => {
    const { principal } = await onboarding();

    const refused = (await saveDossier(principal, { legalName: "X", phone: "77 00", countryCode: "Djibouti" }).catch((e: unknown) => e)) as ValidationError;

    expect(Object.keys(refused.fieldErrors).sort()).toEqual(["countryCode", "phone"]);
    expect((await getDossier(principal)).city).toBeNull();
  });

  it("keeps payout details as versions: a change replaces the draft, never rewrites it", async () => {
    const { principal, company } = await onboarding();

    await saveDossier(principal, { ...COMPLETE });
    await saveDossier(principal, { ...COMPLETE, accountIdentifier: "DJ11 1111 1111" });
    await saveDossier(principal, { ...COMPLETE, accountIdentifier: "DJ11 1111 1111" });

    const versions = await db.sellerPayoutDetails.findMany({ where: { sellerCompanyId: company.id }, orderBy: { createdAt: "asc" } });
    expect(versions.map((v) => [v.status, v.accountIdentifier])).toEqual([
      ["REPLACED", "DJ00 0000 0000"],
      ["PENDING_VALIDATION", "DJ11 1111 1111"],
    ]);
    expect(await db.auditLog.count({ where: { action: "admissions.dossier.payout_details_changed" } })).toBe(2);
  });

  it("asks for all three payout fields once one is given", async () => {
    const { principal } = await onboarding();
    const refused = (await saveDossier(principal, { legalName: "X", institutionName: "Banque" }).catch((e: unknown) => e)) as ValidationError;
    expect(Object.keys(refused.fieldErrors).sort()).toEqual(["accountHolderName", "accountIdentifier"]);
  });

  it("accepts PDF, JPEG and PNG by their content, and refuses anything else whatever its name", async () => {
    const { principal } = await onboarding();

    const refused = (await uploadDossierDocument(principal, { kind: "OTHER", originalName: "piece.pdf", data: Buffer.from("<html>pas un pdf</html>") }).catch(
      (e: unknown) => e,
    )) as ValidationError;
    await uploadDossierDocument(principal, { kind: "COMMERCIAL_REGISTER", originalName: "registre.pdf", data: PDF });

    expect(refused.fieldErrors.file).toEqual(["Formats acceptés : PDF, JPEG ou PNG."]);
    expect((await getDossier(principal)).documents).toMatchObject([{ kind: "COMMERCIAL_REGISTER", name: "registre.pdf" }]);
  });

  it("refuses a file over 10 MB", async () => {
    const { principal } = await onboarding();
    const big = Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)]);
    const refused = (await uploadDossierDocument(principal, { kind: "OTHER", originalName: "gros.pdf", data: big }).catch((e: unknown) => e)) as ValidationError;
    expect(refused.fieldErrors.file).toEqual(["Le fichier dépasse 10 Mo."]);
  });

  it("keeps a removed document recorded, out of the file", async () => {
    const { principal } = await onboarding();
    await uploadDossierDocument(principal, { kind: "OTHER", originalName: "a.pdf", data: PDF });
    const [document] = (await getDossier(principal)).documents;

    await removeDossierDocument(principal, document!.id);

    expect((await getDossier(principal)).documents).toEqual([]);
    expect(await db.sellerCompanyDocument.count({ where: { removedAt: { not: null } } })).toBe(1);
  });

  it("lets only an administrator read a document: not the seller, not another seller", async () => {
    const { principal, email } = await completeFile();
    const fileId = (await db.sellerCompanyDocument.findFirstOrThrow({ include: { storedFile: true } })).storedFileId;
    const seller = await resolvePrincipal((await signIn({ email, password: PASSWORD, ip: null })).sessionToken);

    await expect(authorizeFileRead(seller, fileId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(authorizeFileRead(principal, fileId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(authorizeFileRead(await verifiedAdmin(), fileId)).resolves.toMatchObject({ id: fileId, isPublic: false });
  });

  it("cannot be submitted while something required lacks: the two documents in particular", async () => {
    const context = await onboarding();
    const category = await createCategory();
    await createDossierAccess(context.principal, { fullName: "Amina Test", password: PASSWORD, confirmation: PASSWORD });
    await saveDossier(context.principal, { ...COMPLETE, categoryIds: [category.id] });
    await uploadDossierDocument(context.principal, { kind: "COMMERCIAL_REGISTER", originalName: "registre.pdf", data: PDF });

    const refused = (await submitDossier(context.principal).catch((e: unknown) => e)) as ValidationError;

    expect(Object.keys(refused.fieldErrors)).toEqual(["document:REPRESENTATIVE_ID"]);
    expect((await db.sellerCompany.findUniqueOrThrow({ where: { id: context.company.id } })).status).toBe("REGISTRATION_IN_PROGRESS");
  });

  it("is submitted once complete: waiting for validation, no longer editable, nothing activated", async () => {
    const { principal, company } = await completeFile();

    await submitDossier(principal);

    const file = await getDossier(principal);
    expect(file).toMatchObject({ status: "PENDING_VALIDATION", editable: false, missing: [] });
    expect(file.submittedAt).toBeInstanceOf(Date);
    await expect(saveDossier(principal, COMPLETE)).rejects.toBeInstanceOf(ForbiddenError);
    expect((await db.sellerCompany.findUniqueOrThrow({ where: { id: company.id } })).activatedAt).toBeNull();
  });

  it("is reached by its own restricted session only", async () => {
    const mine = await onboarding("a@example.test");
    const other = await onboarding("b@example.test");
    await saveDossier(other.principal, { legalName: "Autre société" });

    const forged: Onboarding = { ...mine.principal, sellerApplicationId: other.application.id };

    expect((await getDossier(mine.principal)).legalName).not.toBe("Autre société");
    await expect(getDossier({ ...forged, sellerApplicationId: "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b" })).rejects.toThrow();
    await expect(getDossier({ kind: "anonymous" })).rejects.toBeInstanceOf(UnauthorizedError);
  });
});

describe("the final validation (lot 09)", () => {
  async function submitted() {
    const context = await completeFile();
    await submitDossier(context.principal);
    return { ...context, admin: await verifiedAdmin() };
  }

  it("is the only way to activate: activation validates the payout details and opens publishing and selling", async () => {
    const { admin, company, email } = await submitted();

    expect(sellerFileDecisions("PENDING_VALIDATION")).toEqual(["activate", "request_changes", "reject"]);
    await decideSellerFile(admin, company.id, { decision: "activate" });

    const row = await db.sellerCompany.findUniqueOrThrow({ where: { id: company.id }, include: { payoutDetails: true } });
    expect(row).toMatchObject({ status: "ACTIVE", activatedById: admin.userId });
    expect(row.payoutDetails.map((p) => p.status)).toEqual(["VALIDATED"]);
    const seller = await resolvePrincipal((await signIn({ email, password: PASSWORD, ip: null })).sessionToken);
    expect(can.publishVehicle(seller)).toBe(true);
  });

  it("activates once: a second decision finds nothing waiting", async () => {
    const { admin, company } = await submitted();
    const second = await verifiedAdmin();

    const outcomes = await Promise.allSettled([
      decideSellerFile(admin, company.id, { decision: "activate" }),
      decideSellerFile(second, company.id, { decision: "reject", text: "Motif." }),
    ]);

    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    expect(await db.statusTransition.count({ where: { entityId: company.id, fromStatus: "PENDING_VALIDATION" } })).toBe(1);
  });

  it("asks for corrections: the file opens again, keeps its content, and can be submitted again", async () => {
    const { admin, company, principal } = await submitted();

    await decideSellerFile(admin, company.id, { decision: "request_changes", text: "La pièce d’identité est illisible." });
    const file = await getDossier(principal);
    await submitDossier(principal);

    expect(file).toMatchObject({ status: "CHANGES_REQUESTED", editable: true, legalName: "Garage Test SARL" });
    expect(file.changesRequested?.reason).toBe("La pièce d’identité est illisible.");
    expect((await db.sellerCompany.findUniqueOrThrow({ where: { id: company.id } })).status).toBe("PENDING_VALIDATION");
  });

  it("needs a text to reject or to ask for corrections", async () => {
    const { admin, company } = await submitted();
    await expect(decideSellerFile(admin, company.id, { decision: "reject", text: " " })).rejects.toBeInstanceOf(ValidationError);
    await expect(decideSellerFile(admin, company.id, { decision: "request_changes" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("e-mails the seller at each step, in the language of the application", async () => {
    const { admin, company } = await submitted();
    await createAdmin();
    await decideSellerFile(admin, company.id, { decision: "request_changes", text: "Ajoutez votre adresse complète." });
    const mail = recordingMail();

    await processOutboxBatch(admissionEventHandlers({ mail }), { retry: { baseSeconds: 0, maxSeconds: 0 } });

    expect(mail.sent.map((m) => m.subject)).toEqual(["Votre inscription est terminée", "Votre dossier : corrections demandées"]);
    expect(mail.sent[1]?.text).toContain("Ajoutez votre adresse complète.");
    expect(await db.notification.count({ where: { type: DOSSIER_EVENTS.submitted } })).toBeGreaterThan(0);
  });

  it("shows the administrator the whole file, documents included", async () => {
    const { admin, company } = await submitted();

    const review = await getSellerFileReview(admin, company.id);

    expect(review.company.dossierDocuments.map((d) => d.kind).sort()).toEqual(["COMMERCIAL_REGISTER", "REPRESENTATIVE_ID"]);
    expect(review.company.payoutDetails).toMatchObject([{ status: "PENDING_VALIDATION" }]);
    expect(review.history.map((h) => h.toStatus)).toEqual(["PENDING_VALIDATION"]);
  });

  it("is for administrators who passed the second factor only", async () => {
    const { company, principal } = await submitted();
    await expect(getSellerFileReview(principal, company.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(decideSellerFile(principal, company.id, { decision: "activate" })).rejects.toBeInstanceOf(NotFoundError);
  });
});
