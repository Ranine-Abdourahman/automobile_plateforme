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
  /** Photos of the approved revision, the cover first. Served by /api/files, public for this revision only. */
  photoIds: string[];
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
  /** Inspection reports of the approved revision. Shown only when one exists (CLI-04). */
  inspectionReportIds: string[];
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
  yearMin?: number;
  yearMax?: number;
  /** A price range only means something in one currency: amounts of two currencies are never compared. */
  currencyCode?: string;
  priceMinMinor?: bigint;
  priceMaxMinor?: bigint;
  city?: string;
  availability?: "AVAILABLE" | "RESERVED";
  /** Filterable list fields of the category: field code to option code. */
  options?: Record<string, string>;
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
      media: { orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { fileId: true, kind: true } },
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

  const media = revision?.media ?? [];
  return {
    reference: row.reference,
    photoIds: media.filter((item) => item.kind === "PHOTO").map((item) => item.fileId),
    inspectionReportIds: media.filter((item) => item.kind === "INSPECTION_REPORT").map((item) => item.fileId),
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
  if (search.yearMin || search.yearMax) revision.modelYear = { gte: search.yearMin, lte: search.yearMax };
  if (search.currencyCode) {
    revision.currencyCode = search.currencyCode;
    if (search.priceMinMinor != null || search.priceMaxMinor != null) {
      revision.priceAmountMinor = { gte: search.priceMinMinor, lte: search.priceMaxMinor };
    }
  }
  if (search.city) revision.locationCity = { equals: search.city, mode: "insensitive" };
  const optionFilters = Object.entries(search.options ?? {}).map(([code, option]) => ({
    attributeValues: { some: { definition: { code }, option: { code: option } } },
  }));

  return {
    AND: [
      PUBLIC_VEHICLE,
      search.categoryCode ? { category: { code: search.categoryCode } } : {},
      search.availability ? { commercialStatus: search.availability } : {},
      Object.keys(revision).length > 0 ? { currentRevision: { is: revision } } : {},
      ...optionFilters.map((filter) => ({ currentRevision: { is: filter } })),
    ],
  };
}

export type CatalogFilters = {
  cities: { value: string; count: number }[];
  /** Filterable list fields of the chosen category (or of every category), with how many listings each option has. */
  options: { code: string; labels: unknown; values: { code: string; labels: unknown; count: number }[] }[];
};

/**
 * What the filters of the catalogue can offer, counted on the public listings
 * that match the other filters (a field's own choice is left out of its count,
 * so that changing it never shows an empty list).
 */
export async function getCatalogFilters(search: ListingSearch): Promise<CatalogFilters> {
  const db = getDb();
  // The cities are counted with every other filter, the city itself left out.
  const rest: ListingSearch = { ...search, city: undefined };
  const [cityRows, links] = await Promise.all([
    db.listingRevision.groupBy({
      by: ["locationCity"],
      where: { currentOf: { some: searchCondition(rest) }, locationCity: { not: null } },
      _count: { _all: true },
      orderBy: { locationCity: "asc" },
    }),
    db.categoryAttribute.findMany({
      where: {
        isActive: true,
        isFilterable: true,
        category: { isActive: true, ...(search.categoryCode ? { code: search.categoryCode } : {}) },
        definition: { isActive: true, dataType: "OPTION" },
      },
      orderBy: { sortOrder: "asc" },
      select: { definition: { select: { id: true, code: true, labels: true, options: { where: { isActive: true }, orderBy: { sortOrder: "asc" }, select: { id: true, code: true, labels: true } } } } },
    }),
  ]);
  const definitions = [...new Map(links.map((link) => [link.definition.code, link.definition])).values()];
  const options = await Promise.all(
    definitions.map(async (definition) => {
      const others = Object.fromEntries(Object.entries(search.options ?? {}).filter(([code]) => code !== definition.code));
      const counts = await db.listingAttributeValue.groupBy({
        by: ["optionId"],
        where: { attributeDefinitionId: definition.id, revision: { currentOf: { some: searchCondition({ ...search, options: others }) } } },
        _count: { _all: true },
      });
      return {
        code: definition.code,
        labels: definition.labels,
        values: definition.options
          .map((option) => ({ code: option.code, labels: option.labels, count: counts.find((row) => row.optionId === option.id)?._count._all ?? 0 }))
          .filter((option) => option.count > 0 || search.options?.[definition.code] === option.code),
      };
    }),
  );
  return {
    cities: cityRows.map((row) => ({ value: row.locationCity!, count: row._count._all })),
    options: options.filter((option) => option.values.length > 0),
  };
}

/** The currencies a price filter can use: a range only means something in one currency. */
export async function listCatalogCurrencies(): Promise<{ code: string; minorUnitDigits: number }[]> {
  return getDb().currency.findMany({ orderBy: { code: "asc" }, select: { code: true, minorUnitDigits: true } });
}

/** The references of every public listing, for the sitemap when indexing is open. */
export async function listPublicReferences(): Promise<{ reference: string; updatedAt: Date }[]> {
  return getDb().vehicle.findMany({ where: PUBLIC_VEHICLE, select: { reference: true, updatedAt: true }, orderBy: { createdAt: "desc" }, take: 5000 });
}

/**
 * The vehicle behind a public listing, for a request or a purchase: `null`
 * when it is not public (the same condition as the catalogue). Inside a
 * transaction, pass it: the answer is then read in that transaction.
 */
export async function findPublicVehicle(
  reference: string,
  tx: Prisma.TransactionClient | null = null,
): Promise<{ id: string; sellerCompanyId: string; currentRevisionId: string; commercialStatus: CommercialStatus } | null> {
  const row = await (tx ?? getDb()).vehicle.findFirst({
    where: { AND: [PUBLIC_VEHICLE, { reference }] },
    select: { id: true, sellerCompanyId: true, currentRevisionId: true, commercialStatus: true },
  });
  return row?.currentRevisionId ? { ...row, currentRevisionId: row.currentRevisionId } : null;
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
