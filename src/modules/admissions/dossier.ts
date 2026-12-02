import { randomUUID } from "node:crypto";
import { recordAudit } from "@/core/audit/audit-log";
import { getEnv } from "@/core/config/env";
import { getDb } from "@/core/db/client";
import { withTransaction } from "@/core/db/transaction";
import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError, ValidationError } from "@/core/errors/app-error";
import { enqueueEvent } from "@/core/events/outbox";
import { createObjectStorage } from "@/core/storage";
import type { SellerCompanyStatus, SellerDocumentKind } from "@/generated/prisma/client";
import { type Principal, assertCan, createSellerAccount } from "@/modules/identity";
import { DOSSIER_EVENTS } from "./events";
import { normalizePhone } from "./seller-applications";

/**
 * Lot 09: the complete file of a seller, filled after the code of the
 * invitation, saved as a draft, then submitted for the final validation.
 *
 * Fields: decision PR-04 (2 December 2026). Required documents: decision BD-07
 * (commercial register and identity of the representative). Documents are
 * private: the seller sees their names, only an administrator reads them.
 *
 * Who may reach a file: the restricted session of its application (before
 * the seller account exists), or the seller account of its company. It can be
 * changed while the company is in registration or asked for corrections.
 */

export const REQUIRED_DOCUMENTS: SellerDocumentKind[] = ["COMMERCIAL_REGISTER", "REPRESENTATIVE_ID"];
const DOCUMENT_KINDS: SellerDocumentKind[] = ["COMMERCIAL_REGISTER", "REPRESENTATIVE_ID", "OTHER"];
const EDITABLE: SellerCompanyStatus[] = ["REGISTRATION_IN_PROGRESS", "CHANGES_REQUESTED"];
const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
const MAX_DOCUMENTS = 20;

export const DOSSIER_SUBMITTED_MESSAGE =
  "Votre inscription est terminée. Votre compte est en attente de validation par notre équipe. Vous recevrez un e-mail dès son activation.";

/** Formats a seller may send: recognised by their first bytes, never by the name or the browser's word. */
const SIGNATURES: { contentType: string; extension: string; matches: (data: Buffer) => boolean }[] = [
  { contentType: "application/pdf", extension: "pdf", matches: (data) => data.subarray(0, 5).toString("latin1") === "%PDF-" },
  { contentType: "image/jpeg", extension: "jpg", matches: (data) => data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff },
  { contentType: "image/png", extension: "png", matches: (data) => data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
];

type DossierAccess = { companyId: string; status: SellerCompanyStatus; email: string; hasAccount: boolean };

/** The file the caller may reach, or an error: 401 without session, 404 for anything else. */
async function reachDossier(principal: Principal): Promise<DossierAccess> {
  let where: { id: string } | { applicationId: string };
  if (principal.kind === "seller_onboarding") {
    assertCan("accessOnboarding", principal, principal.sellerApplicationId);
    where = { applicationId: principal.sellerApplicationId };
  } else if (principal.kind === "seller") {
    assertCan("viewSellerDossier", principal, principal.sellerCompanyId);
    where = { id: principal.sellerCompanyId };
  } else if (principal.kind === "anonymous") {
    throw new UnauthorizedError();
  } else {
    throw new NotFoundError();
  }
  const company = await getDb().sellerCompany.findUnique({
    where: where as { id: string },
    select: { id: true, status: true, contactEmail: true, _count: { select: { members: true } } },
  });
  if (!company) throw new NotFoundError();
  return { companyId: company.id, status: company.status, email: company.contactEmail, hasAccount: company._count.members > 0 };
}

function assertEditable(access: DossierAccess): void {
  if (!EDITABLE.includes(access.status)) {
    throw new ForbiddenError("Ce dossier ne se modifie plus : il est en cours de validation ou déjà traité.");
  }
}

/** Everything the seller sees of the file. Payout details and documents are shown, never served. */
export async function getDossier(principal: Principal) {
  const access = await reachDossier(principal);
  const db = getDb();
  const [company, categories, payout, documents, changes] = await Promise.all([
    db.sellerCompany.findUniqueOrThrow({
      where: { id: access.companyId },
      select: {
        legalName: true,
        tradeName: true,
        countryCode: true,
        city: true,
        address: true,
        representativeName: true,
        representativeTitle: true,
        phone: true,
        contactEmail: true,
        activityDescription: true,
        status: true,
        submittedAt: true,
      },
    }),
    db.sellerCompanyCategory.findMany({ where: { sellerCompanyId: access.companyId }, select: { categoryId: true } }),
    db.sellerPayoutDetails.findFirst({
      where: { sellerCompanyId: access.companyId, status: { in: ["PENDING_VALIDATION", "VALIDATED"] } },
      orderBy: { createdAt: "desc" },
      select: { accountHolderName: true, institutionName: true, accountIdentifier: true, additionalDetails: true, status: true },
    }),
    db.sellerCompanyDocument.findMany({
      where: { sellerCompanyId: access.companyId, removedAt: null },
      orderBy: { createdAt: "asc" },
      select: { id: true, kind: true, createdAt: true, storedFile: { select: { originalName: true, byteSize: true } } },
    }),
    db.statusTransition.findFirst({
      where: { entityType: "SELLER_COMPANY", entityId: access.companyId, toStatus: "CHANGES_REQUESTED" },
      orderBy: { createdAt: "desc" },
      select: { reason: true, createdAt: true },
    }),
  ]);
  return {
    ...company,
    categoryIds: categories.map((row) => row.categoryId),
    payout,
    documents: documents.map((doc) => ({
      id: doc.id,
      kind: doc.kind,
      createdAt: doc.createdAt,
      name: doc.storedFile.originalName ?? "document",
      byteSize: Number(doc.storedFile.byteSize),
    })),
    changesRequested: company.status === "CHANGES_REQUESTED" ? changes : null,
    editable: EDITABLE.includes(company.status),
    hasAccount: access.hasAccount,
    missing: missingForSubmission({ ...company, categoryCount: categories.length, payout, documentKinds: documents.map((d) => d.kind), hasAccount: access.hasAccount }),
  };
}

/** First step of the file: the person creates the seller account, to sign in and resume later. */
export async function createDossierAccess(principal: Principal, input: { fullName: string; password: string; confirmation: string }): Promise<void> {
  if (principal.kind !== "seller_onboarding") throw new UnauthorizedError();
  const access = await reachDossier(principal);
  assertEditable(access);
  if (access.hasAccount) throw new ConflictError("Votre accès existe déjà : connectez-vous avec votre adresse e-mail et votre mot de passe.");
  if (input.password !== input.confirmation) throw new ValidationError(undefined, { confirmation: ["Les deux saisies ne sont pas identiques."] });

  await withTransaction(async (tx) => {
    // Two submissions at once: the second sees the account of the first and stops.
    const members = await tx.user.count({ where: { sellerCompanyId: access.companyId } });
    if (members > 0) throw new ConflictError("Votre accès existe déjà : connectez-vous avec votre adresse e-mail et votre mot de passe.");
    const company = await tx.sellerCompany.findUniqueOrThrow({ where: { id: access.companyId }, select: { phone: true } });
    await createSellerAccount(tx, { sellerCompanyId: access.companyId, email: access.email, fullName: input.fullName, password: input.password, phone: company.phone });
  });
}

export type DossierInput = {
  legalName?: string;
  tradeName?: string;
  countryCode?: string;
  city?: string;
  address?: string;
  representativeName?: string;
  representativeTitle?: string;
  phone?: string;
  activityDescription?: string;
  categoryIds?: string[];
  accountHolderName?: string;
  institutionName?: string;
  accountIdentifier?: string;
  additionalDetails?: string;
};

const LIMITS: Record<string, number> = {
  legalName: 200,
  tradeName: 200,
  city: 120,
  address: 400,
  representativeName: 200,
  representativeTitle: 120,
  activityDescription: 2000,
  accountHolderName: 200,
  institutionName: 200,
  accountIdentifier: 100,
  additionalDetails: 500,
};

const clean = (value: string | undefined) => (value ?? "").trim().replace(/[ \t]+/g, " ");

/**
 * Saves the file as a draft. Formats are checked now; completeness only at
 * submission. Payout details are a version of their own: a change records a
 * new version, the previous draft is marked replaced (the validated version,
 * if any, is never touched here).
 */
export async function saveDossier(principal: Principal, input: DossierInput): Promise<void> {
  const access = await reachDossier(principal);
  assertEditable(access);

  const fieldErrors: Record<string, string[]> = {};
  const values: Record<string, string> = {};
  for (const [name, max] of Object.entries(LIMITS)) {
    const value = clean(input[name as keyof DossierInput] as string | undefined);
    if (value.length > max) fieldErrors[name] = [`${max} caractères au plus.`];
    values[name] = value;
  }
  if (!values.legalName) fieldErrors.legalName = ["La raison sociale est obligatoire."];
  const countryCode = clean(input.countryCode).toUpperCase();
  if (countryCode && !/^[A-Z]{2}$/.test(countryCode)) fieldErrors.countryCode = ["Choisissez un pays dans la liste."];
  const phoneInput = clean(input.phone);
  const phone = phoneInput ? normalizePhone(phoneInput) : null;
  if (phoneInput && !phone) fieldErrors.phone = ["Indiquez le numéro avec son indicatif, par exemple +25377000000."];

  const categoryIds = [...new Set(input.categoryIds ?? [])];
  const knownCategories = categoryIds.length
    ? await getDb().vehicleCategory.findMany({ where: { id: { in: categoryIds }, isActive: true }, select: { id: true } })
    : [];
  if (knownCategories.length !== categoryIds.length) fieldErrors.categoryIds = ["Une catégorie choisie n’existe pas."];

  const payoutParts = [values.accountHolderName, values.institutionName, values.accountIdentifier];
  const payoutStarted = payoutParts.some(Boolean) || Boolean(values.additionalDetails);
  if (payoutStarted) {
    if (!values.accountHolderName) fieldErrors.accountHolderName = ["Complétez les coordonnées de reversement."];
    if (!values.institutionName) fieldErrors.institutionName = ["Complétez les coordonnées de reversement."];
    if (!values.accountIdentifier) fieldErrors.accountIdentifier = ["Complétez les coordonnées de reversement."];
  }
  if (Object.keys(fieldErrors).length > 0) throw new ValidationError(undefined, fieldErrors);

  await withTransaction(async (tx) => {
    const changed = await tx.sellerCompany.updateMany({
      where: { id: access.companyId, status: { in: EDITABLE } },
      data: {
        legalName: values.legalName,
        tradeName: values.tradeName || null,
        countryCode: countryCode || null,
        city: values.city || null,
        address: values.address || null,
        representativeName: values.representativeName || null,
        representativeTitle: values.representativeTitle || null,
        phone,
        activityDescription: values.activityDescription || null,
      },
    });
    if (changed.count !== 1) throw new ConflictError("Ce dossier vient d’être soumis. Rechargez la page.");

    await tx.sellerCompanyCategory.deleteMany({ where: { sellerCompanyId: access.companyId, categoryId: { notIn: categoryIds } } });
    if (categoryIds.length) {
      await tx.sellerCompanyCategory.createMany({
        data: categoryIds.map((categoryId) => ({ sellerCompanyId: access.companyId, categoryId })),
        skipDuplicates: true,
      });
    }

    if (payoutStarted) {
      const current = await tx.sellerPayoutDetails.findFirst({
        where: { sellerCompanyId: access.companyId, status: "PENDING_VALIDATION" },
        orderBy: { createdAt: "desc" },
      });
      const same =
        current &&
        current.accountHolderName === values.accountHolderName &&
        current.institutionName === values.institutionName &&
        current.accountIdentifier === values.accountIdentifier &&
        (current.additionalDetails ?? "") === values.additionalDetails;
      if (!same) {
        if (current) await tx.sellerPayoutDetails.update({ where: { id: current.id }, data: { status: "REPLACED" } });
        await tx.sellerPayoutDetails.create({
          data: {
            sellerCompanyId: access.companyId,
            accountHolderName: values.accountHolderName!,
            institutionName: values.institutionName!,
            accountIdentifier: values.accountIdentifier!,
            additionalDetails: values.additionalDetails || null,
          },
        });
        // A change of payout details is sensitive: it leaves a trace, without the details themselves.
        await recordAudit(tx, {
          actorId: principal.kind === "seller" ? principal.userId : null,
          action: "admissions.dossier.payout_details_changed",
          entityType: "seller_company",
          entityId: access.companyId,
        });
      }
    }
  });
}

/** Checks the type by the first bytes and the size, stores the file privately, records it on the file. */
export async function uploadDossierDocument(
  principal: Principal,
  input: { kind: string; originalName: string; data: Buffer },
): Promise<void> {
  const access = await reachDossier(principal);
  assertEditable(access);
  const kind = input.kind as SellerDocumentKind;
  const fieldErrors: Record<string, string[]> = {};
  if (!DOCUMENT_KINDS.includes(kind)) fieldErrors.kind = ["Choisissez le type de pièce."];
  if (input.data.length === 0) fieldErrors.file = ["Choisissez un fichier."];
  else if (input.data.length > MAX_DOCUMENT_BYTES) fieldErrors.file = ["Le fichier dépasse 10 Mo."];
  const format = SIGNATURES.find((signature) => signature.matches(input.data));
  if (input.data.length > 0 && !format) fieldErrors.file = ["Formats acceptés : PDF, JPEG ou PNG."];
  if (Object.keys(fieldErrors).length > 0 || !format) throw new ValidationError(undefined, fieldErrors);

  const count = await getDb().sellerCompanyDocument.count({ where: { sellerCompanyId: access.companyId, removedAt: null } });
  if (count >= MAX_DOCUMENTS) throw new ConflictError("Nombre maximal de pièces atteint : retirez-en une avant d’en ajouter.");

  const storage = createObjectStorage(getEnv());
  const storageKey = `seller-documents/${access.companyId}/${randomUUID()}.${format.extension}`;
  await storage.put(storageKey, input.data);
  try {
    await withTransaction(async (tx) => {
      const company = await tx.sellerCompany.findUniqueOrThrow({ where: { id: access.companyId }, select: { status: true, members: { select: { id: true }, take: 1 } } });
      if (!EDITABLE.includes(company.status)) throw new ConflictError("Ce dossier vient d’être soumis. Rechargez la page.");
      const file = await tx.storedFile.create({
        data: {
          storageKey,
          contentType: format.contentType,
          byteSize: BigInt(input.data.length),
          originalName: input.originalName.replace(/[\\/\u0000-\u001f]/g, "").slice(-120) || null,
          uploadedById: principal.kind === "seller" ? principal.userId : (company.members[0]?.id ?? null),
        },
        select: { id: true },
      });
      await tx.sellerCompanyDocument.create({ data: { sellerCompanyId: access.companyId, kind, storedFileId: file.id } });
    });
  } catch (error) {
    // The file must not stay stored without the row that gives it a meaning.
    await storage.delete(storageKey).catch(() => undefined);
    throw error;
  }
}

/** Removes a document from the file. The row and the file stay, with the date of removal. */
export async function removeDossierDocument(principal: Principal, documentId: string): Promise<void> {
  const access = await reachDossier(principal);
  assertEditable(access);
  const removed = await getDb().sellerCompanyDocument.updateMany({
    where: { id: documentId, sellerCompanyId: access.companyId, removedAt: null },
    data: { removedAt: new Date() },
  });
  if (removed.count !== 1) throw new NotFoundError();
}

type Completeness = {
  legalName: string | null;
  countryCode: string | null;
  city: string | null;
  address: string | null;
  representativeName: string | null;
  representativeTitle: string | null;
  phone: string | null;
  activityDescription: string | null;
  categoryCount: number;
  payout: unknown;
  documentKinds: SellerDocumentKind[];
  hasAccount: boolean;
};

/** What still lacks before the file can be submitted, as field names. */
function missingForSubmission(file: Completeness): string[] {
  const missing: string[] = [];
  if (!file.hasAccount) missing.push("account");
  for (const name of ["legalName", "countryCode", "city", "address", "representativeName", "representativeTitle", "phone", "activityDescription"] as const) {
    if (!file[name]) missing.push(name);
  }
  if (file.categoryCount === 0) missing.push("categoryIds");
  if (!file.payout) missing.push("payout");
  for (const kind of REQUIRED_DOCUMENTS) if (!file.documentKinds.includes(kind)) missing.push(`document:${kind}`);
  return missing;
}

/**
 * Submits the complete file for the final validation. Nothing is activated:
 * the company waits for an administrator (lot 09, final validation).
 */
export async function submitDossier(principal: Principal, now: Date = new Date()): Promise<void> {
  const file = await getDossier(principal);
  const access = await reachDossier(principal);
  assertEditable(access);
  if (file.missing.length > 0) {
    throw new ValidationError("Le dossier est incomplet.", Object.fromEntries(file.missing.map((name) => [name, ["Information manquante."]])));
  }

  await withTransaction(async (tx) => {
    const submitted = await tx.sellerCompany.updateMany({
      where: { id: access.companyId, status: access.status },
      data: { status: "PENDING_VALIDATION", submittedAt: now },
    });
    if (submitted.count !== 1) throw new ConflictError("Ce dossier vient d’être soumis. Rechargez la page.");
    const actorId = principal.kind === "seller" ? principal.userId : null;
    const transition = await tx.statusTransition.create({
      data: { entityType: "SELLER_COMPANY", entityId: access.companyId, fromStatus: access.status, toStatus: "PENDING_VALIDATION", actorId },
      select: { id: true },
    });
    await recordAudit(tx, { actorId, action: "admissions.dossier.submitted", entityType: "seller_company", entityId: access.companyId });
    await enqueueEvent(tx, {
      type: DOSSIER_EVENTS.submitted,
      aggregateType: "seller_company",
      aggregateId: access.companyId,
      payload: { sellerCompanyId: access.companyId, transitionId: transition.id },
      dedupeKey: `${DOSSIER_EVENTS.submitted}:${transition.id}`,
    });
  });
}
