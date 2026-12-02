import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { ConflictError, NotFoundError, ValidationError } from "@/core/errors/app-error";
import { processOutboxBatch } from "@/core/events/outbox";
import type { MailMessage, MailTransport } from "@/core/mail/mail-transport";
import {
  addListingMedia,
  catalogEventHandlers,
  createListingDraft,
  decideListingRevision,
  getCatalogFilters,
  getListingWorkspace,
  getModerationReview,
  getPublicListing,
  installLaunchReferential,
  listModerationQueue,
  makeCoverPhoto,
  openListingChange,
  removeListingMedia,
  searchPublicListings,
  setListingHidden,
  submitListing,
  updateListingDraft,
} from "@/modules/catalog";
import { type Principal, authorizeFileRead } from "@/modules/identity";
import { createAdmin, createCurrency, createSeller } from "../fixtures";

const db = getDb();
type Seller = Extract<Principal, { kind: "seller" }>;
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
const PDF = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(64)]);
const PAGE = { page: 1, pageSize: 20 };

async function seller(): Promise<Seller> {
  const fixture = await createSeller();
  return { kind: "seller", userId: fixture.user.id, sessionId: "00000000-0000-7000-8000-000000000010", sellerCompanyId: fixture.id, companyStatus: "ACTIVE" };
}

async function admin(): Promise<Extract<Principal, { kind: "admin" }>> {
  const user = await createAdmin();
  return { kind: "admin", userId: user.id, sessionId: "00000000-0000-7000-8000-000000000011", secondFactor: "verified" };
}

const categoryId = async (code: string) => (await db.vehicleCategory.findUniqueOrThrow({ where: { code } })).id;
let vinCounter = 0;
const nextVin = () => `JTMHV05J80${String(++vinCounter).padStart(7, "0")}`;

/** A complete draft with one photo: ready to submit. */
async function readyDraft(owner: Seller, overrides: Record<string, unknown> = {}) {
  const saved = await createListingDraft(owner, {
    categoryId: await categoryId("car-suv"),
    brand: "Toyota",
    modelName: "Land Cruiser",
    modelYear: "2019",
    condition: "USED",
    price: "4500000",
    currencyCode: "DJF",
    locationCity: "Djibouti",
    locationCountryCode: "DJ",
    description: "Véhicule de test, entretenu.",
    identifier: nextVin(),
    attributes: { fuel_type: "diesel", transmission: "automatic" },
    ...overrides,
  });
  await addListingMedia(owner, saved.reference, { kind: "PHOTO", originalName: "face.png", data: PNG });
  return saved.reference;
}

const firstSubmitted = async (reference: string) =>
  (await db.listingRevision.findFirstOrThrow({ where: { vehicle: { reference }, status: "SUBMITTED" } })).id;

/** Submitted and approved: public. */
async function published(owner: Seller, moderator: Awaited<ReturnType<typeof admin>>, overrides: Record<string, unknown> = {}) {
  const reference = await readyDraft(owner, overrides);
  await submitListing(owner, reference);
  await decideListingRevision(moderator, await firstSubmitted(reference), { decision: "approve" });
  return reference;
}

function recordingMail(): MailTransport & { sent: MailMessage[] } {
  const sent: MailMessage[] = [];
  return { name: "disabled", configured: true, sent, async send(message) { sent.push(message); return { messageId: `m-${sent.length}` }; } };
}

beforeEach(async () => {
  await createCurrency("DJF", 0);
  await createCurrency("USD", 2);
  await installLaunchReferential(db);
});

describe("photos of a listing (lot 11)", () => {
  it("accepts images by their content, and refuses anything else", async () => {
    const owner = await seller();
    const saved = await createListingDraft(owner, { categoryId: await categoryId("car-suv"), brand: "Toyota" });

    const refused = (await addListingMedia(owner, saved.reference, { kind: "PHOTO", originalName: "x.jpg", data: Buffer.from("<html>") }).catch((e: unknown) => e)) as ValidationError;
    await addListingMedia(owner, saved.reference, { kind: "PHOTO", originalName: "a.png", data: PNG });
    await addListingMedia(owner, saved.reference, { kind: "INSPECTION_REPORT", originalName: "rapport.pdf", data: PDF });

    expect(refused.fieldErrors.file?.[0]).toContain("JPEG");
    expect((await getListingWorkspace(owner, saved.reference)).open?.media.map((m) => m.kind)).toEqual(["PHOTO", "INSPECTION_REPORT"]);
  });

  it("puts the chosen photo first, and takes one out", async () => {
    const owner = await seller();
    const reference = await readyDraft(owner);
    await addListingMedia(owner, reference, { kind: "PHOTO", originalName: "arriere.png", data: PNG });
    const photos = (await getListingWorkspace(owner, reference)).open!.media;

    await makeCoverPhoto(owner, reference, photos[1]!.id);
    const reordered = (await getListingWorkspace(owner, reference)).open!.media;
    await removeListingMedia(owner, reference, reordered[1]!.id);

    expect(reordered[0]!.file.originalName).toBe("arriere.png");
    expect((await getListingWorkspace(owner, reference)).open!.media.map((m) => m.file.originalName)).toEqual(["arriere.png"]);
  });

  it("are managed by their own seller only", async () => {
    const [owner, other] = [await seller(), await seller()];
    const reference = await readyDraft(owner);
    await expect(addListingMedia(other, reference, { kind: "PHOTO", originalName: "a.png", data: PNG })).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("submission and moderation (lot 11, PR-02)", () => {
  it("needs the common base and at least one photo", async () => {
    const owner = await seller();
    const saved = await createListingDraft(owner, { categoryId: await categoryId("car-suv"), brand: "Toyota" });

    const refused = (await submitListing(owner, saved.reference).catch((e: unknown) => e)) as ValidationError;

    expect(Object.keys(refused.fieldErrors)).toContain("photos");
    expect(Object.keys(refused.fieldErrors)).toContain("price");
  });

  it("keeps a submitted listing out of the public catalogue until it is approved", async () => {
    const [owner, moderator] = [await seller(), await admin()];
    const reference = await readyDraft(owner);

    await submitListing(owner, reference);
    expect((await db.vehicle.findUniqueOrThrow({ where: { reference } })).publicationStatus).toBe("IN_REVIEW");
    expect(await getPublicListing(reference)).toBeNull();
    expect((await listModerationQueue(moderator)).map((item) => item.vehicle.reference)).toEqual([reference]);

    await decideListingRevision(moderator, await firstSubmitted(reference), { decision: "approve" });
    const listing = await getPublicListing(reference);
    expect(listing?.photoIds).toHaveLength(1);
    // The photo of the approved version is public; nobody needs to sign in to see it.
    await expect(authorizeFileRead({ kind: "anonymous" }, listing!.photoIds[0]!)).resolves.toMatchObject({ isPublic: true });
  });

  it("opens the inspection report of a public listing to everyone, and closes it with the seller (CLI-04)", async () => {
    const [owner, moderator] = [await seller(), await admin()];
    const reference = await readyDraft(owner);
    await addListingMedia(owner, reference, { kind: "INSPECTION_REPORT", originalName: "rapport.pdf", data: PDF });
    const reportId = (await getListingWorkspace(owner, reference)).open!.media.find((m) => m.kind === "INSPECTION_REPORT")!.fileId;
    await expect(authorizeFileRead({ kind: "anonymous" }, reportId)).rejects.toBeInstanceOf(NotFoundError);

    await submitListing(owner, reference);
    await decideListingRevision(moderator, await firstSubmitted(reference), { decision: "approve" });
    expect((await getPublicListing(reference))?.inspectionReportIds).toEqual([reportId]);
    await expect(authorizeFileRead({ kind: "anonymous" }, reportId)).resolves.toMatchObject({ isPublic: true });

    // A suspended seller's listing leaves the catalogue, and its files with it.
    await db.sellerCompany.update({ where: { id: owner.sellerCompanyId }, data: { status: "SUSPENDED" } });
    await expect(authorizeFileRead({ kind: "anonymous" }, reportId)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("keeps the approved version public while a change is examined, then shows the change once approved", async () => {
    const [owner, moderator] = [await seller(), await admin()];
    const reference = await published(owner, moderator);

    await openListingChange(owner, reference);
    await updateListingDraft(owner, reference, {
      categoryId: await categoryId("car-suv"),
      brand: "Toyota",
      modelName: "Land Cruiser",
      modelYear: "2019",
      condition: "USED",
      price: "3900000",
      currencyCode: "DJF",
      locationCity: "Djibouti",
      locationCountryCode: "DJ",
      description: "Prix baissé.",
      identifier: (await db.vehicle.findUniqueOrThrow({ where: { reference } })).identifier!,
    });
    await submitListing(owner, reference);

    expect((await getPublicListing(reference))?.price?.amountMinor).toBe(4_500_000n);
    expect((await getModerationReview(moderator, await firstSubmitted(reference))).approved?.priceAmountMinor).toBe(4_500_000n);

    await decideListingRevision(moderator, await firstSubmitted(reference), { decision: "approve" });
    expect((await getPublicListing(reference))?.price?.amountMinor).toBe(3_900_000n);
  });

  it("allows one change at a time", async () => {
    const [owner, moderator] = [await seller(), await admin()];
    const reference = await published(owner, moderator);
    await openListingChange(owner, reference);
    await expect(openListingChange(owner, reference)).rejects.toBeInstanceOf(ConflictError);
  });

  it("asks for corrections: the seller gets a new draft with what was submitted", async () => {
    const [owner, moderator] = [await seller(), await admin()];
    const reference = await readyDraft(owner);
    await submitListing(owner, reference);

    await decideListingRevision(moderator, await firstSubmitted(reference), { decision: "request_changes", reason: "Ajoutez une photo de l’intérieur." });

    const workspace = await getListingWorkspace(owner, reference);
    expect(workspace).toMatchObject({ publicationStatus: "DRAFT", open: { status: "DRAFT" }, lastDecision: { outcome: "CHANGES_REQUESTED", reason: "Ajoutez une photo de l’intérieur." } });
    expect(workspace.open?.media).toHaveLength(1);
    await submitListing(owner, reference);
  });

  it("archives a first version rejected, and keeps the approved version when a change is rejected", async () => {
    const [owner, moderator] = [await seller(), await admin()];
    const fresh = await readyDraft(owner);
    await submitListing(owner, fresh);
    await decideListingRevision(moderator, await firstSubmitted(fresh), { decision: "reject", reason: "Véhicule hors catalogue." });

    const live = await published(owner, moderator);
    await openListingChange(owner, live);
    await submitListing(owner, live);
    await decideListingRevision(moderator, await firstSubmitted(live), { decision: "reject", reason: "Photo trompeuse." });

    expect((await db.vehicle.findUniqueOrThrow({ where: { reference: fresh } })).publicationStatus).toBe("ARCHIVED");
    expect(await getPublicListing(live)).not.toBeNull();
  });

  it("needs a reason to refuse or ask for corrections, and decides once", async () => {
    const [owner, first, second] = [await seller(), await admin(), await admin()];
    const reference = await readyDraft(owner);
    await submitListing(owner, reference);
    const revisionId = await firstSubmitted(reference);

    await expect(decideListingRevision(first, revisionId, { decision: "reject" })).rejects.toBeInstanceOf(ValidationError);
    const outcomes = await Promise.allSettled([
      decideListingRevision(first, revisionId, { decision: "approve" }),
      decideListingRevision(second, revisionId, { decision: "reject", reason: "Non." }),
    ]);

    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    expect(await db.moderationDecision.count()).toBe(1);
  });

  it("is for administrators only", async () => {
    const owner = await seller();
    const reference = await readyDraft(owner);
    await submitListing(owner, reference);
    await expect(decideListingRevision(owner, await firstSubmitted(reference), { decision: "approve" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(listModerationQueue(owner)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("e-mails the seller the decision", async () => {
    const [owner, moderator] = [await seller(), await admin()];
    await published(owner, moderator);
    const mail = recordingMail();

    await processOutboxBatch(catalogEventHandlers({ mail }), { retry: { baseSeconds: 0, maxSeconds: 0 } });

    expect(mail.sent.map((m) => m.subject)).toEqual(["Votre annonce est publiée"]);
  });
});

describe("duplicates (PR-12)", () => {
  it("submits a VIN once on the platform", async () => {
    const [first, second] = [await seller(), await seller()];
    const vin = nextVin();
    await submitListing(first, await readyDraft(first, { identifier: vin }));

    const refused = (await submitListing(second, await readyDraft(second, { identifier: vin })).catch((e: unknown) => e)) as ValidationError;

    expect(refused.fieldErrors.identifier?.[0]).toContain("déjà soumis ou publié");
  });

  it("only flags a serial number shared by two sellers", async () => {
    const [first, second, moderator] = [await seller(), await seller(), await admin()];
    const machine = { categoryId: await categoryId("machinery"), identifier: "CAT-320D-0042", attributes: {} };
    await submitListing(first, await readyDraft(first, machine));
    await submitListing(second, await readyDraft(second, machine));

    const queue = await listModerationQueue(moderator);
    expect(queue).toHaveLength(2);
    expect(queue.every((item) => item.sharedIdentifier)).toBe(true);
  });
});

describe("public catalogue (lot 12)", () => {
  it("filters by year, price in one currency, city, availability and list fields, and counts the choices", async () => {
    const [owner, moderator] = [await seller(), await admin()];
    await published(owner, moderator, { modelYear: "2015", price: "2000000", attributes: { fuel_type: "petrol" } });
    await published(owner, moderator, { modelYear: "2021", price: "6000000", locationCity: "Tadjourah", attributes: { fuel_type: "diesel" } });
    await published(owner, moderator, { modelYear: "2020", price: "15000", currencyCode: "USD", attributes: { fuel_type: "diesel" } });

    const recent = await searchPublicListings({ yearMin: 2019 }, PAGE);
    const cheapDjf = await searchPublicListings({ currencyCode: "DJF", priceMaxMinor: 3_000_000n }, PAGE);
    const diesel = await searchPublicListings({ options: { fuel_type: "diesel" } }, PAGE);
    const tadjourah = await searchPublicListings({ city: "tadjourah" }, PAGE);
    const filters = await getCatalogFilters({ categoryCode: "car-suv", options: { fuel_type: "diesel" } });

    expect(recent.total).toBe(2);
    expect(cheapDjf.total).toBe(1);
    expect(diesel.total).toBe(2);
    expect(tadjourah.total).toBe(1);
    expect(filters.options.find((o) => o.code === "fuel_type")?.values.map((v) => [v.code, v.count])).toEqual([
      ["petrol", 1],
      ["diesel", 2],
    ]);
    expect(filters.cities).toEqual([
      { value: "Djibouti", count: 1 },
      { value: "Tadjourah", count: 1 },
    ]);
  });

  it("hides a listing the seller takes out, and shows it again", async () => {
    const [owner, moderator] = [await seller(), await admin()];
    const reference = await published(owner, moderator);

    await setListingHidden(owner, reference, true);
    expect(await getPublicListing(reference)).toBeNull();
    await setListingHidden(owner, reference, false);
    expect(await getPublicListing(reference)).not.toBeNull();
  });

  it("hides every listing of a suspended seller", async () => {
    const [owner, moderator] = [await seller(), await admin()];
    const reference = await published(owner, moderator);

    await db.sellerCompany.update({ where: { id: owner.sellerCompanyId }, data: { status: "SUSPENDED" } });

    expect(await getPublicListing(reference)).toBeNull();
  });

  it("shows an inspection report only when one exists", async () => {
    const [owner, moderator] = [await seller(), await admin()];
    const without = await published(owner, moderator);
    const withReport = await readyDraft(owner);
    await addListingMedia(owner, withReport, { kind: "INSPECTION_REPORT", originalName: "rapport.pdf", data: PDF });
    await submitListing(owner, withReport);
    await decideListingRevision(moderator, await firstSubmitted(withReport), { decision: "approve" });

    expect((await getPublicListing(without))?.inspectionReportIds).toEqual([]);
    expect((await getPublicListing(withReport))?.inspectionReportIds).toHaveLength(1);
  });
});
