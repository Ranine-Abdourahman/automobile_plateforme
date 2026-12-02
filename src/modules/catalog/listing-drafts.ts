import { recordAudit } from "@/core/audit/audit-log";
import { getDb } from "@/core/db/client";
import { readConstraintViolation } from "@/core/db/constraint-violation";
import { withTransaction } from "@/core/db/transaction";
import { ConflictError, NotFoundError, ValidationError } from "@/core/errors/app-error";
import { parseDecimalAmount } from "@/core/money/money";
import { generatePublicReference } from "@/core/references/public-reference";
import type { AttributeDataType, Prisma, VehicleCondition, VehicleIdentifierType } from "@/generated/prisma/client";
import { type Principal, assertActiveSeller, assertCan } from "@/modules/identity";

/**
 * Lot 10: the vehicle form of a seller, checked on the server with the same
 * rules as the page. A draft accepts partial content; every value given must
 * be valid. Completeness (decision BD-08: the common base is required, the
 * fields of the category are optional) is told by `missingForSubmission`, and
 * enforced at submission (lot 11).
 *
 * A vehicle is one physical unit (CAT-07). Its identifier is a VIN for the
 * categories that use one, a serial number otherwise (CAT-06).
 */

const VIN = /^[A-HJ-NPR-Z0-9]{17}$/;
const SERIAL = /^[A-Z0-9][A-Z0-9./-]{2,39}$/;
const SELLER_DUPLICATE_RULE = "vehicles_seller_identifier_key";
const OPEN_REVISION_RULE = "listing_revisions_open_vehicle_key";

/** The common base of a listing (CAT-05). */
export const BASE_REQUIRED = [
  "categoryId",
  "brand",
  "modelName",
  "modelYear",
  "condition",
  "price",
  "currencyCode",
  "locationCity",
  "locationCountryCode",
  "description",
  "identifier",
] as const;

export type ListingInput = {
  categoryId?: string;
  sellerReference?: string;
  brand?: string;
  modelName?: string;
  modelYear?: string;
  condition?: string;
  price?: string;
  currencyCode?: string;
  locationCity?: string;
  locationCountryCode?: string;
  description?: string;
  knownDefects?: string;
  identifier?: string;
  /** Values of the category's fields, by field code, as typed. */
  attributes?: Record<string, string>;
};

export type ListingFormCategory = {
  id: string;
  code: string;
  labels: unknown;
  identifierType: VehicleIdentifierType;
  fields: {
    code: string;
    labels: unknown;
    dataType: AttributeDataType;
    unit: string | null;
    required: boolean;
    options: { code: string; labels: unknown }[];
  }[];
};

/** What the form needs: the open categories with their active fields, and the currencies. */
export async function getListingFormReferential(): Promise<{ categories: ListingFormCategory[]; currencies: { code: string; minorUnitDigits: number }[] }> {
  const db = getDb();
  const [categories, currencies] = await Promise.all([
    db.vehicleCategory.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
      select: {
        id: true,
        code: true,
        labels: true,
        identifierType: true,
        attributes: {
          where: { isActive: true, definition: { isActive: true } },
          orderBy: { sortOrder: "asc" },
          select: {
            isRequired: true,
            definition: {
              select: {
                code: true,
                labels: true,
                dataType: true,
                unit: true,
                options: { where: { isActive: true }, orderBy: { sortOrder: "asc" }, select: { code: true, labels: true } },
              },
            },
          },
        },
      },
    }),
    db.currency.findMany({ orderBy: { code: "asc" }, select: { code: true, minorUnitDigits: true } }),
  ]);
  return {
    categories: categories.map((category) => ({
      id: category.id,
      code: category.code,
      labels: category.labels,
      identifierType: category.identifierType,
      fields: category.attributes.map((link) => ({ ...link.definition, required: link.isRequired })),
    })),
    currencies,
  };
}

type CheckedListing = {
  category: ListingFormCategory;
  data: Omit<Prisma.ListingRevisionUncheckedCreateInput, "vehicleId" | "revisionNumber" | "createdById">;
  identifier: string | null;
  values: Omit<Prisma.ListingAttributeValueUncheckedCreateInput, "listingRevisionId">[];
  /** Fields typed for another category: not kept, and said so. */
  dropped: string[];
};

const text = (value: string | undefined, max: number, field: string, errors: Record<string, string[]>) => {
  const cleaned = (value ?? "").trim().replace(/[ \t]+/g, " ");
  if (cleaned.length > max) errors[field] = [`${max} caractères au plus.`];
  return cleaned || null;
};

/** Checks every value given against the category; returns what to store. */
async function checkListing(input: ListingInput): Promise<CheckedListing> {
  const errors: Record<string, string[]> = {};
  const referential = await getListingFormReferential();
  const category = referential.categories.find((candidate) => candidate.id === input.categoryId);
  if (!category) throw new ValidationError(undefined, { categoryId: ["Choisissez une catégorie ouverte."] });

  const brand = text(input.brand, 100, "brand", errors);
  const modelName = text(input.modelName, 100, "modelName", errors);
  const sellerReference = text(input.sellerReference, 60, "sellerReference", errors);
  const description = text(input.description, 5000, "description", errors);
  const knownDefects = text(input.knownDefects, 3000, "knownDefects", errors);
  const locationCity = text(input.locationCity, 120, "locationCity", errors);

  let modelYear: number | null = null;
  if (input.modelYear?.trim()) {
    const year = Number(input.modelYear.trim());
    const latest = new Date().getUTCFullYear() + 1;
    if (!Number.isInteger(year) || year < 1950 || year > latest) errors.modelYear = [`Année entre 1950 et ${latest}.`];
    else modelYear = year;
  }

  let condition: VehicleCondition | null = null;
  if (input.condition) {
    if (input.condition === "NEW" || input.condition === "USED") condition = input.condition;
    else errors.condition = ["Choisissez neuf ou occasion."];
  }

  const countryCode = (input.locationCountryCode ?? "").trim().toUpperCase() || null;
  if (countryCode && !/^[A-Z]{2}$/.test(countryCode)) errors.locationCountryCode = ["Choisissez un pays dans la liste."];

  let priceAmountMinor: bigint | null = null;
  let currencyCode: string | null = null;
  const priceText = (input.price ?? "").trim();
  if (priceText || input.currencyCode) {
    const currency = referential.currencies.find((candidate) => candidate.code === input.currencyCode);
    if (!currency) errors.currencyCode = ["Choisissez la devise du prix."];
    if (!priceText) errors.price = ["Indiquez le prix."];
    if (currency && priceText) {
      try {
        const amount = parseDecimalAmount(priceText, currency);
        if (amount.amountMinor <= 0n) errors.price = ["Le prix doit être supérieur à zéro."];
        priceAmountMinor = amount.amountMinor;
        currencyCode = currency.code;
      } catch (error) {
        errors.price = [error instanceof ValidationError ? error.message : "Montant invalide."];
      }
    }
  }

  const identifier = (input.identifier ?? "").replace(/\s/g, "").toUpperCase() || null;
  if (identifier) {
    if (category.identifierType === "VIN" && !VIN.test(identifier)) {
      errors.identifier = ["Un VIN compte 17 caractères, lettres et chiffres, sans I, O ni Q."];
    } else if (category.identifierType === "SERIAL_NUMBER" && !SERIAL.test(identifier)) {
      errors.identifier = ["Numéro de série : 3 à 40 caractères, lettres, chiffres, point, tiret ou barre oblique."];
    }
  }

  const values: CheckedListing["values"] = [];
  const typed = input.attributes ?? {};
  const known = new Set(category.fields.map((field) => field.code));
  const dropped = Object.entries(typed)
    .filter(([code, value]) => !known.has(code) && value.trim() !== "")
    .map(([code]) => code);
  const definitions = await getDb().attributeDefinition.findMany({
    where: { code: { in: [...known] } },
    select: { id: true, code: true, options: { where: { isActive: true }, select: { id: true, code: true } } },
  });
  for (const field of category.fields) {
    const raw = (typed[field.code] ?? "").trim();
    if (!raw) continue;
    const definition = definitions.find((candidate) => candidate.code === field.code)!;
    const key = `attr:${field.code}`;
    const base = { attributeDefinitionId: definition.id, dataType: field.dataType };
    if (field.dataType === "INTEGER") {
      if (!/^\d{1,9}$/.test(raw.replace(/\s/g, ""))) errors[key] = ["Nombre entier positif attendu."];
      else values.push({ ...base, valueInteger: BigInt(raw.replace(/\s/g, "")) });
    } else if (field.dataType === "DECIMAL") {
      const number = Number(raw.replace(",", "."));
      if (!Number.isFinite(number) || number < 0) errors[key] = ["Nombre positif attendu."];
      else values.push({ ...base, valueDecimal: number.toFixed(4) });
    } else if (field.dataType === "BOOLEAN") {
      if (raw !== "true" && raw !== "false") errors[key] = ["Choisissez oui ou non."];
      else values.push({ ...base, valueBoolean: raw === "true" });
    } else if (field.dataType === "OPTION") {
      const option = definition.options.find((candidate) => candidate.code === raw);
      if (!option) errors[key] = ["Choisissez une valeur de la liste."];
      else values.push({ ...base, optionId: option.id });
    } else {
      if (raw.length > 200) errors[key] = ["200 caractères au plus."];
      else values.push({ ...base, valueText: raw });
    }
  }

  if (Object.keys(errors).length > 0) throw new ValidationError(undefined, errors);
  return {
    category,
    identifier,
    values,
    dropped,
    data: {
      sellerReference,
      brand,
      modelName,
      modelYear,
      condition,
      description,
      knownDefects,
      priceAmountMinor,
      currencyCode,
      locationCity,
      locationCountryCode: countryCode,
    },
  };
}

/** Required fields still empty in a draft (BD-08: the common base, plus any field marked required). */
export function missingForSubmission(listing: {
  categoryId: string | null;
  identifier: string | null;
  revision: Record<string, unknown> | null;
  requiredFields: string[];
  filledFields: string[];
}): string[] {
  const missing: string[] = [];
  const revision = listing.revision ?? {};
  if (!listing.categoryId) missing.push("categoryId");
  for (const name of ["brand", "modelName", "modelYear", "condition", "locationCity", "locationCountryCode", "description"]) {
    if (revision[name] == null || revision[name] === "") missing.push(name);
  }
  if (revision.priceAmountMinor == null) missing.push("price");
  if (!listing.identifier) missing.push("identifier");
  for (const code of listing.requiredFields) if (!listing.filledFields.includes(code)) missing.push(`attr:${code}`);
  return missing;
}

/** A second unit with the same identifier elsewhere on the platform: told to the seller and to the moderator, not refused (PR-12 open). */
async function duplicateElsewhere(identifierType: VehicleIdentifierType, identifier: string | null, sellerCompanyId: string): Promise<boolean> {
  if (!identifier) return false;
  const other = await getDb().vehicle.findFirst({
    where: { identifierType, identifier, sellerCompanyId: { not: sellerCompanyId }, publicationStatus: { not: "ARCHIVED" } },
    select: { id: true },
  });
  return Boolean(other);
}

function mapUniqueErrors(error: unknown): never {
  const rule = readConstraintViolation(error)?.constraint;
  if (rule === SELLER_DUPLICATE_RULE) {
    throw new ValidationError(undefined, { identifier: ["Ce véhicule figure déjà dans vos annonces : un même véhicule n’est saisi qu’une fois."] });
  }
  if (rule === OPEN_REVISION_RULE) throw new ConflictError("Une modification de cette annonce est déjà en cours. Rechargez la page.", { cause: error });
  throw error;
}

export type SavedListing = { vehicleId: string; reference: string; dropped: string[]; duplicateElsewhere: boolean };

/** Creates a draft vehicle with its first revision. Only an active seller (CAT-01). */
export async function createListingDraft(principal: Principal, input: ListingInput): Promise<SavedListing> {
  assertActiveSeller(principal);
  const checked = await checkListing(input);
  try {
    const vehicle = await withTransaction(async (tx) => {
      const created = await tx.vehicle.create({
        data: {
          reference: generatePublicReference("vehicle"),
          sellerCompanyId: principal.sellerCompanyId,
          categoryId: checked.category.id,
          identifierType: checked.category.identifierType,
          identifier: checked.identifier,
        },
        select: { id: true, reference: true },
      });
      const revision = await tx.listingRevision.create({
        data: { ...checked.data, vehicleId: created.id, revisionNumber: 1, createdById: principal.userId },
        select: { id: true },
      });
      if (checked.values.length) {
        await tx.listingAttributeValue.createMany({ data: checked.values.map((value) => ({ ...value, listingRevisionId: revision.id })) });
      }
      await recordAudit(tx, { actorId: principal.userId, action: "catalog.listing.draft_created", entityType: "vehicle", entityId: created.id });
      return created;
    });
    return {
      vehicleId: vehicle.id,
      reference: vehicle.reference,
      dropped: checked.dropped,
      duplicateElsewhere: await duplicateElsewhere(checked.category.identifierType, checked.identifier, principal.sellerCompanyId),
    };
  } catch (error) {
    mapUniqueErrors(error);
  }
}

/**
 * Saves the open draft of one of the seller's own vehicles. The category can
 * change while the vehicle was never published; the values of fields that do
 * not belong to the new category are not kept, and the answer names them.
 */
export async function updateListingDraft(principal: Principal, reference: string, input: ListingInput): Promise<SavedListing> {
  assertActiveSeller(principal);
  const vehicle = await getDb().vehicle.findUnique({
    where: { reference },
    select: { id: true, reference: true, sellerCompanyId: true, categoryId: true, currentRevisionId: true },
  });
  if (!vehicle) throw new NotFoundError();
  assertCan("manageSellerResource", principal, vehicle.sellerCompanyId);
  const checked = await checkListing(input);
  if (vehicle.currentRevisionId && checked.category.id !== vehicle.categoryId) {
    throw new ValidationError(undefined, { categoryId: ["La catégorie d’un véhicule déjà publié ne change plus."] });
  }

  try {
    await withTransaction(async (tx) => {
      const draft = await tx.listingRevision.findFirst({ where: { vehicleId: vehicle.id, status: "DRAFT" }, select: { id: true } });
      if (!draft) throw new ConflictError("Cette annonce n’a pas de brouillon modifiable.");
      await tx.vehicle.update({
        where: { id: vehicle.id },
        data: { categoryId: checked.category.id, identifierType: checked.category.identifierType, identifier: checked.identifier },
      });
      await tx.listingRevision.update({ where: { id: draft.id }, data: checked.data });
      await tx.listingAttributeValue.deleteMany({ where: { listingRevisionId: draft.id } });
      if (checked.values.length) {
        await tx.listingAttributeValue.createMany({ data: checked.values.map((value) => ({ ...value, listingRevisionId: draft.id })) });
      }
    });
  } catch (error) {
    mapUniqueErrors(error);
  }
  return {
    vehicleId: vehicle.id,
    reference: vehicle.reference,
    dropped: checked.dropped,
    duplicateElsewhere: await duplicateElsewhere(checked.category.identifierType, checked.identifier, vehicle.sellerCompanyId),
  };
}

/** The draft of one of the seller's own vehicles, as the form shows it. Another seller's vehicle does not exist. */
export async function getListingDraft(principal: Principal, reference: string) {
  const vehicle = await getDb().vehicle.findUnique({
    where: { reference },
    select: {
      id: true,
      reference: true,
      sellerCompanyId: true,
      categoryId: true,
      identifier: true,
      identifierType: true,
      publicationStatus: true,
      currentRevisionId: true,
      revisions: {
        where: { status: "DRAFT" },
        take: 1,
        select: {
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
              valueText: true,
              valueInteger: true,
              valueDecimal: true,
              valueBoolean: true,
              option: { select: { code: true } },
              definition: { select: { code: true } },
            },
          },
        },
      },
    },
  });
  if (!vehicle) throw new NotFoundError();
  assertCan("viewSellerResource", principal, vehicle.sellerCompanyId);
  const draft = vehicle.revisions[0] ?? null;
  const attributes: Record<string, string> = {};
  for (const value of draft?.attributeValues ?? []) {
    attributes[value.definition.code] =
      value.option?.code ?? value.valueText ?? value.valueInteger?.toString() ?? value.valueDecimal?.toString() ?? String(value.valueBoolean ?? "");
  }
  const category = (await getListingFormReferential()).categories.find((candidate) => candidate.id === vehicle.categoryId);
  return {
    reference: vehicle.reference,
    categoryId: vehicle.categoryId,
    identifier: vehicle.identifier,
    publicationStatus: vehicle.publicationStatus,
    published: Boolean(vehicle.currentRevisionId),
    draft,
    attributes,
    missing: missingForSubmission({
      categoryId: vehicle.categoryId,
      identifier: vehicle.identifier,
      revision: draft,
      requiredFields: category?.fields.filter((field) => field.required).map((field) => field.code) ?? [],
      filledFields: Object.keys(attributes),
    }),
  };
}
