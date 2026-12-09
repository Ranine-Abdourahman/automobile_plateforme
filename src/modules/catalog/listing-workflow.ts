import { randomUUID } from "node:crypto";
import { recordAudit } from "@/core/audit/audit-log";
import { getEnv } from "@/core/config/env";
import { getDb } from "@/core/db/client";
import { readConstraintViolation } from "@/core/db/constraint-violation";
import { type DbTransaction, withTransaction } from "@/core/db/transaction";
import { ConflictError, NotFoundError, ValidationError } from "@/core/errors/app-error";
import { enqueueEvent } from "@/core/events/outbox";
import { createObjectStorage } from "@/core/storage";
import type { ListingMediaKind, ModerationOutcome } from "@/generated/prisma/client";
import { type Principal, assertActiveSeller, assertAdministrator, assertCan } from "@/modules/identity";
import { LISTING_EVENTS } from "./events";
import { getListingFormReferential, missingForSubmission } from "./listing-drafts";

/**
 * Lot 11: photos, submission and moderation of listings.
 *
 * Decision PR-02 (2 December 2026): every new listing and every change of a
 * published listing is examined before it is public. The approved version
 * stays public during the examination (CAT-03); a change is a new revision
 * beside it, one at a time (PR-16, enforced by the database). Decision PR-12:
 * a VIN is submitted or published once on the platform (database index); a
 * serial number shared by two sellers is only shown to the moderator.
 */

const MAX_PHOTOS = 20;
const MAX_REPORTS = 3;
const MAX_MEDIA_BYTES = 10 * 1024 * 1024;
const PUBLISHED_VIN_RULE = "vehicles_published_vin_key";
const OPEN_REVISION_RULE = "listing_revisions_open_vehicle_key";

const IMAGE_SIGNATURES = [
  { contentType: "image/jpeg", extension: "jpg", matches: (d: Buffer) => d[0] === 0xff && d[1] === 0xd8 && d[2] === 0xff },
  { contentType: "image/png", extension: "png", matches: (d: Buffer) => d.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { contentType: "image/webp", extension: "webp", matches: (d: Buffer) => d.subarray(0, 4).toString("latin1") === "RIFF" && d.subarray(8, 12).toString("latin1") === "WEBP" },
];
const PDF_SIGNATURE = { contentType: "application/pdf", extension: "pdf", matches: (d: Buffer) => d.subarray(0, 5).toString("latin1") === "%PDF-" };

/** The seller's own vehicle, or "not found" for anyone else's. */
async function ownVehicle(principal: Principal, reference: string) {
  const vehicle = await getDb().vehicle.findUnique({
    where: { reference },
    select: { id: true, reference: true, sellerCompanyId: true, categoryId: true, identifier: true, identifierType: true, publicationStatus: true, commercialStatus: true, currentRevisionId: true },
  });
  if (!vehicle) throw new NotFoundError();
  assertCan("viewSellerResource", principal, vehicle.sellerCompanyId);
  return vehicle;
}

async function openDraft(tx: DbTransaction, vehicleId: string) {
  const draft = await tx.listingRevision.findFirst({ where: { vehicleId, status: "DRAFT" }, select: { id: true } });
  if (!draft) throw new ConflictError("Cette annonce n’a pas de brouillon modifiable.");
  return draft;
}

/** Copies a revision into a new draft: fields, values of the fields and media. Used to change a published listing. */
async function copyIntoDraft(tx: DbTransaction, sourceId: string, vehicleId: string, createdById: string): Promise<string> {
  const source = await tx.listingRevision.findUniqueOrThrow({
    where: { id: sourceId },
    include: { attributeValues: true, media: true },
  });
  const last = await tx.listingRevision.aggregate({ where: { vehicleId }, _max: { revisionNumber: true } });
  const draft = await tx.listingRevision.create({
    data: {
      vehicleId,
      revisionNumber: (last._max.revisionNumber ?? 0) + 1,
      createdById,
      sellerReference: source.sellerReference,
      brand: source.brand,
      modelName: source.modelName,
      modelYear: source.modelYear,
      condition: source.condition,
      description: source.description,
      knownDefects: source.knownDefects,
      priceAmountMinor: source.priceAmountMinor,
      currencyCode: source.currencyCode,
      locationCity: source.locationCity,
      locationCountryCode: source.locationCountryCode,
    },
    select: { id: true },
  });
  if (source.attributeValues.length) {
    await tx.listingAttributeValue.createMany({
      data: source.attributeValues.map(({ attributeDefinitionId, dataType, valueText, valueInteger, valueDecimal, valueBoolean, optionId }) => ({
        listingRevisionId: draft.id,
        attributeDefinitionId,
        dataType,
        valueText,
        valueInteger,
        valueDecimal,
        valueBoolean,
        optionId,
      })),
    });
  }
  if (source.media.length) {
    // The same stored files: a photo kept in the change is not uploaded again.
    await tx.listingMedia.createMany({
      data: source.media.map(({ fileId, kind, position }) => ({ listingRevisionId: draft.id, fileId, kind, position })),
    });
  }
  return draft.id;
}

// ───────────────────────────── Seller

/** Everything the seller's page of a listing needs: versions, decision, media, completeness. */
export async function getListingWorkspace(principal: Principal, reference: string) {
  const vehicle = await ownVehicle(principal, reference);
  const db = getDb();
  const revisions = await db.listingRevision.findMany({
    where: { vehicleId: vehicle.id },
    orderBy: { revisionNumber: "desc" },
    select: {
      id: true,
      revisionNumber: true,
      status: true,
      submittedAt: true,
      moderationDecision: { select: { outcome: true, reason: true, createdAt: true } },
      media: { orderBy: [{ kind: "asc" }, { position: "asc" }], select: { id: true, kind: true, position: true, fileId: true, file: { select: { originalName: true } } } },
    },
  });
  const open = revisions.find((revision) => revision.status === "DRAFT" || revision.status === "SUBMITTED") ?? null;
  const lastDecided = revisions.find((revision) => revision.moderationDecision) ?? null;
  return {
    reference: vehicle.reference,
    publicationStatus: vehicle.publicationStatus,
    commercialStatus: vehicle.commercialStatus,
    published: Boolean(vehicle.currentRevisionId),
    open: open ? { status: open.status, submittedAt: open.submittedAt, media: open.media } : null,
    lastDecision: lastDecided?.moderationDecision ?? null,
    canOpenChange: Boolean(vehicle.currentRevisionId) && !open && vehicle.publicationStatus !== "ARCHIVED",
  };
}

/** Adds a photo or an inspection report to the draft. The real type is read from the first bytes. */
export async function addListingMedia(
  principal: Principal,
  reference: string,
  input: { kind: string; originalName: string; data: Buffer },
): Promise<void> {
  assertActiveSeller(principal);
  const vehicle = await ownVehicle(principal, reference);
  assertCan("manageSellerResource", principal, vehicle.sellerCompanyId);
  const kind = input.kind === "INSPECTION_REPORT" ? "INSPECTION_REPORT" : input.kind === "PHOTO" ? "PHOTO" : null;
  if (!kind) throw new ValidationError(undefined, { kind: ["Choisissez photo ou rapport d’inspection."] });
  if (input.data.length === 0) throw new ValidationError(undefined, { file: ["Choisissez un fichier."] });
  if (input.data.length > MAX_MEDIA_BYTES) throw new ValidationError(undefined, { file: ["Le fichier dépasse 10 Mo."] });
  const format = kind === "PHOTO" ? IMAGE_SIGNATURES.find((s) => s.matches(input.data)) : PDF_SIGNATURE.matches(input.data) ? PDF_SIGNATURE : undefined;
  if (!format) {
    throw new ValidationError(undefined, { file: [kind === "PHOTO" ? "Photo : formats JPEG, PNG ou WebP." : "Rapport d’inspection : format PDF."] });
  }

  const storage = createObjectStorage(getEnv());
  const storageKey = `listing-media/${vehicle.id}/${randomUUID()}.${format.extension}`;
  await storage.put(storageKey, input.data);
  try {
    await withTransaction(async (tx) => {
      const draft = await openDraft(tx, vehicle.id);
      const existing = await tx.listingMedia.findMany({ where: { listingRevisionId: draft.id, kind }, select: { position: true } });
      if (existing.length >= (kind === "PHOTO" ? MAX_PHOTOS : MAX_REPORTS)) {
        throw new ConflictError(kind === "PHOTO" ? `${MAX_PHOTOS} photos au plus par annonce.` : `${MAX_REPORTS} rapports au plus par annonce.`);
      }
      const file = await tx.storedFile.create({
        data: {
          storageKey,
          contentType: format.contentType,
          byteSize: BigInt(input.data.length),
          originalName: input.originalName.replace(/[\\/\u0000-\u001f]/g, "").slice(-120) || null,
          uploadedById: principal.userId,
        },
        select: { id: true },
      });
      const position = existing.reduce((max, media) => Math.max(max, media.position + 1), 0);
      await tx.listingMedia.create({ data: { listingRevisionId: draft.id, fileId: file.id, kind, position } });
    });
  } catch (error) {
    await storage.delete(storageKey).catch(() => undefined);
    throw error;
  }
}

/** Takes a photo or a report out of the draft. A file still used by the approved version stays. */
export async function removeListingMedia(principal: Principal, reference: string, mediaId: string): Promise<void> {
  assertActiveSeller(principal);
  const vehicle = await ownVehicle(principal, reference);
  assertCan("manageSellerResource", principal, vehicle.sellerCompanyId);
  await withTransaction(async (tx) => {
    const draft = await openDraft(tx, vehicle.id);
    const removed = await tx.listingMedia.deleteMany({ where: { id: mediaId, listingRevisionId: draft.id } });
    if (removed.count !== 1) throw new NotFoundError();
  });
}

/** Puts a photo first: the first photo is the one shown in the catalogue. */
export async function makeCoverPhoto(principal: Principal, reference: string, mediaId: string): Promise<void> {
  assertActiveSeller(principal);
  const vehicle = await ownVehicle(principal, reference);
  assertCan("manageSellerResource", principal, vehicle.sellerCompanyId);
  await withTransaction(async (tx) => {
    const draft = await openDraft(tx, vehicle.id);
    const photos = await tx.listingMedia.findMany({ where: { listingRevisionId: draft.id, kind: "PHOTO" }, orderBy: { position: "asc" }, select: { id: true } });
    if (!photos.some((photo) => photo.id === mediaId)) throw new NotFoundError();
    const ordered = [mediaId, ...photos.map((photo) => photo.id).filter((id) => id !== mediaId)];
    for (const [position, id] of ordered.entries()) await tx.listingMedia.update({ where: { id }, data: { position } });
  });
}

/**
 * Submits the draft for examination (CAT-01). The common base must be complete
 * (BD-08) and the listing must show at least one photo. A vehicle never
 * published enters "in review"; a published one stays public as approved.
 */
export async function submitListing(principal: Principal, reference: string, now: Date = new Date()): Promise<void> {
  assertActiveSeller(principal);
  const vehicle = await ownVehicle(principal, reference);
  assertCan("manageSellerResource", principal, vehicle.sellerCompanyId);

  const draft = await getDb().listingRevision.findFirst({
    where: { vehicleId: vehicle.id, status: "DRAFT" },
    include: { attributeValues: { include: { definition: { select: { code: true } } } }, media: { select: { kind: true } } },
  });
  if (!draft) throw new ConflictError("Cette annonce n’a pas de brouillon à soumettre.");
  const category = (await getListingFormReferential()).categories.find((candidate) => candidate.id === vehicle.categoryId);
  if (!category) throw new ValidationError(undefined, { categoryId: ["Cette catégorie est fermée aux nouvelles annonces."] });
  const missing = missingForSubmission({
    categoryId: vehicle.categoryId,
    identifier: vehicle.identifier,
    revision: draft,
    requiredFields: category.fields.filter((field) => field.required).map((field) => field.code),
    filledFields: draft.attributeValues.map((value) => value.definition.code),
  });
  if (!draft.media.some((media) => media.kind === "PHOTO")) missing.push("photos");
  if (missing.length) throw new ValidationError("L’annonce est incomplète.", Object.fromEntries(missing.map((name) => [name, ["Information manquante."]])));

  try {
    await withTransaction(async (tx) => {
      const submitted = await tx.listingRevision.updateMany({ where: { id: draft.id, status: "DRAFT" }, data: { status: "SUBMITTED", submittedAt: now } });
      if (submitted.count !== 1) throw new ConflictError("Cette annonce vient d’être soumise. Rechargez la page.");
      if (!vehicle.currentRevisionId) {
        await tx.vehicle.update({ where: { id: vehicle.id }, data: { publicationStatus: "IN_REVIEW" } });
        await tx.statusTransition.create({
          data: { entityType: "VEHICLE_PUBLICATION", entityId: vehicle.id, fromStatus: vehicle.publicationStatus, toStatus: "IN_REVIEW", actorId: principal.userId },
        });
      }
      await tx.statusTransition.create({
        data: { entityType: "LISTING_REVISION", entityId: draft.id, fromStatus: "DRAFT", toStatus: "SUBMITTED", actorId: principal.userId },
      });
      await recordAudit(tx, { actorId: principal.userId, action: "catalog.listing.submitted", entityType: "vehicle", entityId: vehicle.id, metadata: { revision: draft.revisionNumber } });
      await enqueueEvent(tx, {
        type: LISTING_EVENTS.submitted,
        aggregateType: "vehicle",
        aggregateId: vehicle.id,
        payload: { revisionId: draft.id },
        dedupeKey: `${LISTING_EVENTS.submitted}:${draft.id}`,
      });
    });
  } catch (error) {
    if (readConstraintViolation(error)?.constraint === PUBLISHED_VIN_RULE) {
      throw new ValidationError(undefined, { identifier: ["Ce VIN est déjà soumis ou publié sur la plateforme. Contactez notre équipe."] });
    }
    throw error;
  }
}

/** Opens a change of a published listing: a new draft beside the approved version, which stays public. */
export async function openListingChange(principal: Principal, reference: string): Promise<void> {
  assertActiveSeller(principal);
  const vehicle = await ownVehicle(principal, reference);
  assertCan("manageSellerResource", principal, vehicle.sellerCompanyId);
  if (!vehicle.currentRevisionId || vehicle.publicationStatus === "ARCHIVED") throw new ConflictError("Seule une annonce publiée se modifie ainsi.");
  try {
    await withTransaction((tx) => copyIntoDraft(tx, vehicle.currentRevisionId!, vehicle.id, principal.userId));
  } catch (error) {
    if (readConstraintViolation(error)?.constraint === OPEN_REVISION_RULE) throw new ConflictError("Une modification de cette annonce est déjà en cours.", { cause: error });
    throw error;
  }
}

/** The seller takes a published listing out of the catalogue, or puts it back. Nothing is deleted. */
export async function setListingHidden(principal: Principal, reference: string, hidden: boolean): Promise<void> {
  assertActiveSeller(principal);
  const vehicle = await ownVehicle(principal, reference);
  assertCan("manageSellerResource", principal, vehicle.sellerCompanyId);
  const from = hidden ? "APPROVED" : "HIDDEN";
  await withTransaction(async (tx) => {
    const changed = await tx.vehicle.updateMany({ where: { id: vehicle.id, publicationStatus: from }, data: { publicationStatus: hidden ? "HIDDEN" : "APPROVED" } });
    if (changed.count !== 1) throw new ConflictError("Action impossible dans l’état actuel de l’annonce.");
    await tx.statusTransition.create({
      data: { entityType: "VEHICLE_PUBLICATION", entityId: vehicle.id, fromStatus: from, toStatus: hidden ? "HIDDEN" : "APPROVED", actorId: principal.userId },
    });
  });
}

// ───────────────────────────── Moderation (administrators)

/** The revisions waiting for examination, oldest first, with what the moderator must notice. */
export async function listModerationQueue(principal: Principal) {
  assertAdministrator(principal);
  const revisions = await getDb().listingRevision.findMany({
    where: { status: "SUBMITTED" },
    orderBy: [{ submittedAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      submittedAt: true,
      brand: true,
      modelName: true,
      modelYear: true,
      vehicle: {
        select: {
          reference: true,
          currentRevisionId: true,
          identifier: true,
          identifierType: true,
          sellerCompanyId: true,
          category: { select: { labels: true, code: true } },
          sellerCompany: { select: { legalName: true, tradeName: true } },
        },
      },
    },
  });
  return Promise.all(
    revisions.map(async (revision) => ({
      ...revision,
      isChange: Boolean(revision.vehicle.currentRevisionId),
      sharedIdentifier: await sharedIdentifier(revision.vehicle),
    })),
  );
}

async function sharedIdentifier(vehicle: { identifier: string | null; identifierType: string; sellerCompanyId: string }): Promise<boolean> {
  if (!vehicle.identifier) return false;
  const other = await getDb().vehicle.count({
    where: { identifier: vehicle.identifier, identifierType: vehicle.identifierType as "VIN", sellerCompanyId: { not: vehicle.sellerCompanyId }, publicationStatus: { not: "ARCHIVED" } },
  });
  return other > 0;
}

/** One revision to examine, beside the approved version it would replace. */
export async function getModerationReview(principal: Principal, revisionId: string) {
  assertAdministrator(principal);
  if (!/^[0-9a-f-]{36}$/i.test(revisionId)) throw new NotFoundError();
  const revisionSelect = {
    id: true,
    revisionNumber: true,
    status: true,
    submittedAt: true,
    sellerReference: true,
    brand: true,
    modelName: true,
    modelYear: true,
    condition: true,
    description: true,
    knownDefects: true,
    priceAmountMinor: true,
    currencyCode: true,
    locationCity: true,
    locationCountryCode: true,
    currency: { select: { minorUnitDigits: true } },
    attributeValues: {
      select: {
        dataType: true,
        valueText: true,
        valueInteger: true,
        valueDecimal: true,
        valueBoolean: true,
        option: { select: { labels: true } },
        definition: { select: { code: true, labels: true, unit: true } },
      },
    },
    media: { orderBy: [{ kind: "asc" as const }, { position: "asc" as const }], select: { kind: true, fileId: true, file: { select: { originalName: true } } } },
    moderationDecision: { select: { outcome: true, reason: true, createdAt: true, reviewer: { select: { fullName: true } } } },
  };
  const revision = await getDb().listingRevision.findUnique({
    where: { id: revisionId },
    select: {
      ...revisionSelect,
      vehicle: {
        select: {
          id: true,
          reference: true,
          identifier: true,
          identifierType: true,
          publicationStatus: true,
          currentRevisionId: true,
          sellerCompanyId: true,
          category: { select: { labels: true, code: true } },
          sellerCompany: { select: { legalName: true, tradeName: true, status: true } },
        },
      },
    },
  });
  if (!revision) throw new NotFoundError();
  const approved = revision.vehicle.currentRevisionId && revision.vehicle.currentRevisionId !== revision.id
    ? await getDb().listingRevision.findUnique({ where: { id: revision.vehicle.currentRevisionId }, select: revisionSelect })
    : null;
  return { revision, approved, sharedIdentifier: await sharedIdentifier(revision.vehicle) };
}

const OUTCOMES: Record<string, ModerationOutcome> = { approve: "APPROVED", request_changes: "CHANGES_REQUESTED", reject: "REJECTED" };

/**
 * Decides on a submitted revision. Approving makes it the public version.
 * Asking for changes opens a new draft for the seller, from what was
 * submitted. Rejecting a first version archives the vehicle; rejecting a
 * change leaves the approved version public. Each decision is permanent,
 * written in the history and the audit, and e-mailed to the seller.
 */
export async function decideListingRevision(
  principal: Principal,
  revisionId: string,
  input: { decision: string; reason?: string },
  now: Date = new Date(),
): Promise<void> {
  assertAdministrator(principal);
  const outcome = OUTCOMES[input.decision];
  if (!outcome) throw new ValidationError("Action inconnue.");
  const reason = (input.reason ?? "").trim();
  if (outcome !== "APPROVED" && !reason) {
    throw new ValidationError(undefined, { reason: [outcome === "REJECTED" ? "Indiquez le motif du refus." : "Indiquez les corrections attendues."] });
  }
  if (reason.length > 2000) throw new ValidationError(undefined, { reason: ["Le texte ne peut pas dépasser 2000 caractères."] });

  await withTransaction(async (tx) => {
    const revision = await tx.listingRevision.findUnique({
      where: { id: revisionId },
      select: { id: true, vehicleId: true, createdById: true, vehicle: { select: { currentRevisionId: true, publicationStatus: true, sellerCompanyId: true } } },
    });
    if (!revision) throw new NotFoundError();
    const decided = await tx.listingRevision.updateMany({ where: { id: revisionId, status: "SUBMITTED" }, data: { status: outcome } });
    if (decided.count !== 1) throw new ConflictError("Cette version a déjà été examinée. Rechargez la page.");
    await tx.moderationDecision.create({ data: { listingRevisionId: revisionId, outcome, reason: reason || null, reviewerId: principal.userId, createdAt: now } });
    await tx.statusTransition.create({
      data: { entityType: "LISTING_REVISION", entityId: revisionId, fromStatus: "SUBMITTED", toStatus: outcome, actorId: principal.userId, reason: reason || null },
    });

    const firstVersion = !revision.vehicle.currentRevisionId;
    const vehicleStatus = revision.vehicle.publicationStatus;
    let nextStatus: "APPROVED" | "DRAFT" | "ARCHIVED" | null = null;
    if (outcome === "APPROVED") {
      // A listing the seller hid stays hidden; its approved content is simply updated.
      nextStatus = vehicleStatus === "HIDDEN" ? null : "APPROVED";
      await tx.vehicle.update({ where: { id: revision.vehicleId }, data: { currentRevisionId: revisionId, ...(nextStatus ? { publicationStatus: nextStatus } : {}) } });
    } else if (outcome === "CHANGES_REQUESTED") {
      await copyIntoDraft(tx, revisionId, revision.vehicleId, revision.createdById);
      if (firstVersion) nextStatus = "DRAFT";
    } else if (firstVersion) {
      nextStatus = "ARCHIVED";
    }
    if (nextStatus && nextStatus !== vehicleStatus) {
      if (outcome !== "APPROVED") await tx.vehicle.update({ where: { id: revision.vehicleId }, data: { publicationStatus: nextStatus } });
      await tx.statusTransition.create({
        data: { entityType: "VEHICLE_PUBLICATION", entityId: revision.vehicleId, fromStatus: vehicleStatus, toStatus: nextStatus, actorId: principal.userId, reason: reason || null },
      });
    }
    await recordAudit(tx, {
      actorId: principal.userId,
      action: `catalog.listing.${input.decision}`,
      entityType: "vehicle",
      entityId: revision.vehicleId,
      reason: reason || undefined,
      metadata: { revisionId },
    });
    const type = { APPROVED: LISTING_EVENTS.approved, CHANGES_REQUESTED: LISTING_EVENTS.changesRequested, REJECTED: LISTING_EVENTS.rejected }[outcome];
    await enqueueEvent(tx, {
      type,
      aggregateType: "vehicle",
      aggregateId: revision.vehicleId,
      payload: { revisionId },
      dedupeKey: `${type}:${revisionId}`,
    });
  });
}

export type { ListingMediaKind };
