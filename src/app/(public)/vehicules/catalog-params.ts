import { parseDecimalAmount } from "@/core/money/money";
import type { ListingSearch } from "@/modules/catalog";

/**
 * Reads the filters of the catalogue from the address bar. Everything there is
 * typed by anyone: only known values and sane ranges are kept, the rest is
 * ignored rather than refused (a wrong link still shows the catalogue).
 */
export type RawParams = Record<string, string | string[] | undefined>;

export const one = (value: string | string[] | undefined): string => (typeof value === "string" ? value.trim() : "");

/** Values of the `etat` and `dispo` parameters, as written in the address. */
export const CONDITIONS = { neuf: "NEW", occasion: "USED" } as const;
export const AVAILABILITIES = { disponible: "AVAILABLE", reserve: "RESERVED" } as const;
/** A characteristic of the category is filtered with `f_<code>=<option>`. */
export const OPTION_PREFIX = "f_";
const CODE = /^[a-z0-9_-]{1,64}$/;

function year(text: string): number | undefined {
  if (!/^\d{4}$/.test(text)) return undefined;
  const value = Number(text);
  return value >= 1900 && value <= 2100 ? value : undefined;
}

export type CatalogParams = {
  query: string;
  categoryCode: string;
  conditionKey: keyof typeof CONDITIONS | "";
  availabilityKey: keyof typeof AVAILABILITIES | "";
  yearMin?: number;
  yearMax?: number;
  city: string;
  currencyCode: string;
  priceMin: string;
  priceMax: string;
  options: Record<string, string>;
};

export function readCatalogParams(raw: RawParams): CatalogParams {
  const conditionKey = one(raw.etat);
  const availabilityKey = one(raw.dispo);
  const options: Record<string, string> = {};
  for (const [name, value] of Object.entries(raw)) {
    const code = name.slice(OPTION_PREFIX.length);
    const option = one(value);
    if (name.startsWith(OPTION_PREFIX) && CODE.test(code) && CODE.test(option)) options[code] = option;
  }
  let [yearMin, yearMax] = [year(one(raw.annee_min)), year(one(raw.annee_max))];
  if (yearMin && yearMax && yearMin > yearMax) [yearMin, yearMax] = [yearMax, yearMin];
  return {
    query: one(raw.q).slice(0, 80),
    categoryCode: one(raw.categorie).slice(0, 64),
    conditionKey: Object.hasOwn(CONDITIONS, conditionKey) ? (conditionKey as keyof typeof CONDITIONS) : "",
    availabilityKey: Object.hasOwn(AVAILABILITIES, availabilityKey) ? (availabilityKey as keyof typeof AVAILABILITIES) : "",
    yearMin,
    yearMax,
    city: one(raw.ville).slice(0, 80),
    currencyCode: /^[A-Z]{3}$/.test(one(raw.devise)) ? one(raw.devise) : "",
    priceMin: one(raw.prix_min).slice(0, 20),
    priceMax: one(raw.prix_max).slice(0, 20),
    options,
  };
}

/** An amount of the chosen currency in minor units, or nothing when it cannot be read. */
function amount(text: string, currency: { code: string; minorUnitDigits: number } | undefined): bigint | undefined {
  if (!text || !currency) return undefined;
  try {
    return parseDecimalAmount(text, currency).amountMinor;
  } catch {
    return undefined;
  }
}

/** The search the module runs, from the parameters and what the filters allow. */
export function toListingSearch(params: CatalogParams, currencies: { code: string; minorUnitDigits: number }[]): ListingSearch {
  const currency = currencies.find((candidate) => candidate.code === params.currencyCode);
  let [priceMinMinor, priceMaxMinor] = [amount(params.priceMin, currency), amount(params.priceMax, currency)];
  if (priceMinMinor != null && priceMaxMinor != null && priceMinMinor > priceMaxMinor) [priceMinMinor, priceMaxMinor] = [priceMaxMinor, priceMinMinor];
  return {
    query: params.query || undefined,
    categoryCode: params.categoryCode || undefined,
    condition: params.conditionKey ? CONDITIONS[params.conditionKey] : undefined,
    availability: params.availabilityKey ? AVAILABILITIES[params.availabilityKey] : undefined,
    yearMin: params.yearMin,
    yearMax: params.yearMax,
    city: params.city || undefined,
    currencyCode: currency?.code,
    priceMinMinor,
    priceMaxMinor,
    options: params.options,
  };
}

/** The address of the catalogue with the same filters, for the pages and the sort. */
export function catalogHref(params: CatalogParams, sort: string, page: number): string {
  const query = new URLSearchParams();
  if (params.query) query.set("q", params.query);
  if (params.categoryCode) query.set("categorie", params.categoryCode);
  if (params.conditionKey) query.set("etat", params.conditionKey);
  if (params.availabilityKey) query.set("dispo", params.availabilityKey);
  if (params.yearMin) query.set("annee_min", String(params.yearMin));
  if (params.yearMax) query.set("annee_max", String(params.yearMax));
  if (params.city) query.set("ville", params.city);
  if (params.currencyCode) query.set("devise", params.currencyCode);
  if (params.priceMin) query.set("prix_min", params.priceMin);
  if (params.priceMax) query.set("prix_max", params.priceMax);
  for (const [code, option] of Object.entries(params.options)) query.set(`${OPTION_PREFIX}${code}`, option);
  if (sort !== "recent") query.set("tri", sort);
  if (page > 1) query.set("page", String(page));
  const text = query.toString();
  return text ? `/vehicules?${text}` : "/vehicules";
}
