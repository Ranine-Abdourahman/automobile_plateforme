import { type Prisma, getDb } from "@/core/db/client";
import { type Page, type Pagination, buildPage, toSkipTake } from "@/core/pagination/pagination";
import type { AttributeDataType, CommercialStatus, VehicleCondition } from "@/generated/prisma/client";

/**
 * What the public may see: a vehicle whose publication is approved, that has an
 * approved revision to show, in an active category, from a seller whose account
 * is active. Every public read goes through this one condition (CLI-01).
 */
const PUBLIC_VEHICLE: Prisma.VehicleWhereInput = {
  publicationStatus: "APPROVED",
  currentRevisionId: { not: null },
  category: { isActive: true },
  sellerCompany: { status: "ACTIVE" },
};

export type ListingPrice = { amountMinor: bigint; currencyCode: string; minorUnitDigits: number };

/** One characteristic of a listing; exactly one of the value fields is set. */
export type ListingAttribute = {
  code: string;
  /** `{ fr, en }` as stored. */
  labels: unknown;
  unit: string | null;
  dataType: AttributeDataType;
  text: string | null;
  integer: bigint | null;
  decimal: string | null;
  boolean: boolean | null;
  optionLabels: unknown;
};

export type PublicListing = {
  reference: string;
  categoryCode: string;
  categoryLabels: unknown;
  brand: string | null;
  modelName: string | null;
  modelYear: number | null;
  condition: VehicleCondition | null;
  price: ListingPrice | null;
  locationCity: string | null;
  locationCountryCode: string | null;
  commercialStatus: CommercialStatus;
  attributes: ListingAttribute[];
};

export type PublicListingDetail = PublicListing & {
  description: string | null;
  knownDefects: string | null;
  /** The trade name of the selling company, or its legal name. Nothing private. */
  sellerName: string;
};

export type PublicCategory = { code: string; labels: unknown; listingCount: number };

export const LISTING_SORTS = ["recent", "price_asc", "price_desc", "year_desc"] as const;
export type ListingSort = (typeof LISTING_SORTS)[number];

export type ListingSearch = {
  categoryCode?: string;
  /** Free text matched against the brand and the model. */
  query?: string;
  condition?: VehicleCondition;
  sort?: ListingSort;
};

const ORDER_BY: Record<ListingSort, Prisma.VehicleOrderByWithRelationInput[]> = {
  recent: [{ createdAt: "desc" }, { id: "desc" }],
  price_asc: [{ currentRevision: { priceAmountMinor: "asc" } }, { id: "asc" }],
  price_desc: [{ currentRevision: { priceAmountMinor: "desc" } }, { id: "asc" }],
  year_desc: [{ currentRevision: { modelYear: "desc" } }, { id: "asc" }],
};

const listingInclude = {
  category: { select: { code: true, labels: true } },
  sellerCompany: { select: { legalName: true, tradeName: true } },
  currentRevision: {
    include: {
      currency: { select: { minorUnitDigits: true } },
      attributeValues: {
        include: { definition: { select: { code: true, labels: true, unit: true } }, option: { select: { labels: true } } },
      },
    },
  },
} satisfies Prisma.VehicleInclude;

type VehicleRow = Prisma.VehicleGetPayload<{ include: typeof listingInclude }>;

function toListing(row: VehicleRow): PublicListingDetail {
  const revision = row.currentRevision;
  const price =
    revision?.priceAmountMinor != null && revision.currencyCode && revision.currency
      ? { amountMinor: revision.priceAmountMinor, currencyCode: revision.currencyCode, minorUnitDigits: revision.currency.minorUnitDigits }
      : null;

  return {
    reference: row.reference,
    categoryCode: row.category.code,
    categoryLabels: row.category.labels,
    brand: revision?.brand ?? null,
    modelName: revision?.modelName ?? null,
    modelYear: revision?.modelYear ?? null,
    condition: revision?.condition ?? null,
    price,
    locationCity: revision?.locationCity ?? null,
    locationCountryCode: revision?.locationCountryCode ?? null,
    commercialStatus: row.commercialStatus,
    description: revision?.description ?? null,
    knownDefects: revision?.knownDefects ?? null,
    sellerName: row.sellerCompany.tradeName?.trim() || row.sellerCompany.legalName,
    attributes: (revision?.attributeValues ?? [])
      .map((value) => ({
        code: value.definition.code,
        labels: value.definition.labels,
        unit: value.definition.unit,
        dataType: value.dataType,
        text: value.valueText,
        integer: value.valueInteger,
        decimal: value.valueDecimal?.toString() ?? null,
        boolean: value.valueBoolean,
        optionLabels: value.option?.labels ?? null,
      }))
      .sort((left, right) => left.code.localeCompare(right.code)),
  };
}

function searchCondition(search: ListingSearch): Prisma.VehicleWhereInput {
  const revision: Prisma.ListingRevisionWhereInput = {};
  const query = search.query?.trim();
  if (query) {
    revision.OR = [
      { brand: { contains: query, mode: "insensitive" } },
      { modelName: { contains: query, mode: "insensitive" } },
    ];
  }
  if (search.condition) revision.condition = search.condition;

  return {
    AND: [
      PUBLIC_VEHICLE,
      search.categoryCode ? { category: { code: search.categoryCode } } : {},
      Object.keys(revision).length > 0 ? { currentRevision: { is: revision } } : {},
    ],
  };
}

/** The public catalogue, one page at a time. */
export async function searchPublicListings(search: ListingSearch, pagination: Pagination): Promise<Page<PublicListing>> {
  const db = getDb();
  const where = searchCondition(search);
  const [rows, total] = await Promise.all([
    db.vehicle.findMany({ where, include: listingInclude, orderBy: ORDER_BY[search.sort ?? "recent"], ...toSkipTake(pagination) }),
    db.vehicle.count({ where }),
  ]);
  return buildPage(rows.map(toListing), total, pagination);
}

/** One public listing by its reference; `null` when it does not exist or is not public. */
export async function getPublicListing(reference: string): Promise<PublicListingDetail | null> {
  const row = await getDb().vehicle.findFirst({ where: { AND: [PUBLIC_VEHICLE, { reference }] }, include: listingInclude });
  return row ? toListing(row) : null;
}

/** The active categories, each with the number of listings the public can see in it. */
export async function listPublicCategories(): Promise<PublicCategory[]> {
  const categories = await getDb().vehicleCategory.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    select: { code: true, labels: true, _count: { select: { vehicles: { where: PUBLIC_VEHICLE } } } },
  });
  return categories.map((category) => ({ code: category.code, labels: category.labels, listingCount: category._count.vehicles }));
}

/** Figures of the public catalogue, shown on the home page. */
export async function getPublicCatalogFigures(): Promise<{ listings: number; categories: number; sellers: number }> {
  const db = getDb();
  const [listings, categories, sellers] = await Promise.all([
    db.vehicle.count({ where: PUBLIC_VEHICLE }),
    db.vehicleCategory.count({ where: { isActive: true } }),
    db.sellerCompany.count({ where: { status: "ACTIVE" } }),
  ]);
  return { listings, categories, sellers };
}
