import type { Metadata } from "next";
import Link from "next/link";
import { countLabel, getI18n, pickLabel } from "@/app/_i18n/locale";
import { Icon } from "@/app/_ui/icons";
import { VehicleCard } from "@/app/_ui/vehicle-card";
import { LISTING_SORTS, type ListingSort, getCatalogFilters, listCatalogCurrencies, listPublicCategories, searchPublicListings } from "@/modules/catalog";
import { OPTION_PREFIX, type RawParams, catalogHref, one, readCatalogParams, toListingSearch } from "./catalog-params";

const PAGE_SIZE = 12;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.catalog.title, description: t.catalog.lead, alternates: { canonical: "/vehicules" } };
}

/**
 * The public catalogue with its filters (lot 12): a sidebar of filters with
 * counters. A plain form sent by GET: the filters work without script and
 * every result page has its own address.
 */
export default async function CatalogPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const { locale, t } = await getI18n();
  const raw = await searchParams;
  const words = t.catalog;

  // Everything below comes from the address bar: only known values are used.
  const params = readCatalogParams(raw);
  const [categories, currencies] = await Promise.all([listPublicCategories(), listCatalogCurrencies()]);
  if (!categories.some((category) => category.code === params.categoryCode)) params.categoryCode = "";
  const sort: ListingSort = (LISTING_SORTS as readonly string[]).includes(one(raw.tri)) ? (one(raw.tri) as ListingSort) : "recent";
  const requestedPage = Number.parseInt(one(raw.page), 10);
  const page = Number.isInteger(requestedPage) && requestedPage >= 1 && requestedPage <= 10_000 ? requestedPage : 1;

  // The filters first, counted on the other filters; then only the options they know are kept.
  if (!currencies.some((currency) => currency.code === params.currencyCode)) params.currencyCode = "";
  const filters = await getCatalogFilters(toListingSearch(params, currencies));
  params.options = Object.fromEntries(
    Object.entries(params.options).filter(([code, option]) =>
      filters.options.some((field) => field.code === code && field.values.some((value) => value.code === option)),
    ),
  );
  const result = await searchPublicListings({ ...toListingSearch(params, currencies), sort }, { page, pageSize: PAGE_SIZE });

  const hasFilter =
    Boolean(params.query || params.categoryCode || params.conditionKey || params.availabilityKey || params.yearMin || params.yearMax || params.city) ||
    Boolean(params.currencyCode || params.priceMin || params.priceMax || Object.keys(params.options).length || sort !== "recent");
  const priceIgnored = Boolean((params.priceMin || params.priceMax) && !params.currencyCode);

  return (
    <>
      <section className="border-b border-line bg-surface-muted">
        <div className="page-width flex flex-col gap-2 py-10">
          <h1 className="text-4xl font-bold">{words.title}</h1>
          <p className="max-w-prose text-ink-soft">{words.lead}</p>
        </div>
      </section>

      <div className="page-width grid gap-8 py-10 lg:grid-cols-[17rem_1fr]">
        <form action="/vehicules" role="search" aria-labelledby="filtres" className="card flex h-fit flex-col gap-4 p-5 lg:sticky lg:top-24">
          <h2 id="filtres" className="text-lg font-bold">
            {words.filters}
          </h2>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="q" className="field-label">
              {words.search}
            </label>
            <input id="q" name="q" type="search" defaultValue={params.query} placeholder={words.searchPlaceholder} maxLength={80} className="field-input" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="categorie" className="field-label">
              {words.category}
            </label>
            <select id="categorie" name="categorie" defaultValue={params.categoryCode} className="field-input">
              <option value="">{words.allCategories}</option>
              {categories.map((category) => (
                <option key={category.code} value={category.code}>
                  {pickLabel(category.labels, locale, category.code)} ({category.listingCount})
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="etat" className="field-label">
              {words.condition}
            </label>
            <select id="etat" name="etat" defaultValue={params.conditionKey} className="field-input">
              <option value="">{words.anyCondition}</option>
              <option value="neuf">{t.vehicle.condition.NEW}</option>
              <option value="occasion">{t.vehicle.condition.USED}</option>
            </select>
          </div>

          <fieldset className="flex flex-col">
            <legend className="field-label mb-1.5">{words.year}</legend>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-xs text-ink-soft">
                {words.yearMin}
                <input name="annee_min" type="number" inputMode="numeric" min={1900} max={2100} defaultValue={params.yearMin ?? ""} className="field-input" />
              </label>
              <label className="flex flex-col gap-1 text-xs text-ink-soft">
                {words.yearMax}
                <input name="annee_max" type="number" inputMode="numeric" min={1900} max={2100} defaultValue={params.yearMax ?? ""} className="field-input" />
              </label>
            </div>
          </fieldset>

          {currencies.length > 0 && (
            <fieldset className="flex flex-col gap-2">
              <legend className="field-label mb-1.5">{words.price}</legend>
              <label className="flex flex-col gap-1 text-xs text-ink-soft">
                {words.currency}
                <select name="devise" defaultValue={params.currencyCode} className="field-input">
                  <option value="">{words.anyCurrency}</option>
                  {currencies.map((currency) => (
                    <option key={currency.code} value={currency.code}>
                      {currency.code}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-xs text-ink-soft">
                  {words.priceMin}
                  <input name="prix_min" inputMode="decimal" maxLength={20} defaultValue={params.priceMin} className="field-input" />
                </label>
                <label className="flex flex-col gap-1 text-xs text-ink-soft">
                  {words.priceMax}
                  <input name="prix_max" inputMode="decimal" maxLength={20} defaultValue={params.priceMax} className="field-input" />
                </label>
              </div>
              <p className={`text-xs ${priceIgnored ? "font-semibold" : "text-ink-soft"}`}>{words.priceNeedsCurrency}</p>
            </fieldset>
          )}

          {filters.cities.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="ville" className="field-label">
                {words.city}
              </label>
              <select id="ville" name="ville" defaultValue={params.city} className="field-input">
                <option value="">{words.anyCity}</option>
                {filters.cities.map((city) => (
                  <option key={city.value} value={city.value}>
                    {city.value} ({city.count})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="dispo" className="field-label">
              {words.availability}
            </label>
            <select id="dispo" name="dispo" defaultValue={params.availabilityKey} className="field-input">
              <option value="">{words.anyAvailability}</option>
              <option value="disponible">{t.vehicle.commercial.AVAILABLE}</option>
              <option value="reserve">{t.vehicle.commercial.RESERVED}</option>
            </select>
          </div>

          {filters.options.map((field) => (
            <div key={field.code} className="flex flex-col gap-1.5">
              <label htmlFor={`${OPTION_PREFIX}${field.code}`} className="field-label">
                {pickLabel(field.labels, locale, field.code)}
              </label>
              <select
                id={`${OPTION_PREFIX}${field.code}`}
                name={`${OPTION_PREFIX}${field.code}`}
                defaultValue={params.options[field.code] ?? ""}
                className="field-input"
              >
                <option value="">{words.anyOption}</option>
                {field.values.map((value) => (
                  <option key={value.code} value={value.code}>
                    {pickLabel(value.labels, locale, value.code)} ({value.count})
                  </option>
                ))}
              </select>
            </div>
          ))}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="tri" className="field-label">
              {words.sort}
            </label>
            <select id="tri" name="tri" defaultValue={sort} className="field-input">
              {LISTING_SORTS.map((value) => (
                <option key={value} value={value}>
                  {words.sortOptions[value]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="submit" className="btn btn-primary flex-1">
              <Icon name="search" className="size-4" />
              {words.apply}
            </button>
            {hasFilter && (
              <Link href="/vehicules" className="btn btn-secondary">
                {words.reset}
              </Link>
            )}
          </div>
        </form>

        <section aria-labelledby="resultats" className="flex min-w-0 flex-col gap-6">
          <h2 id="resultats" className="text-lg font-bold" aria-live="polite">
            {countLabel(result.total, words.results, locale)}
          </h2>

          {result.items.length === 0 ? (
            <div className="card flex flex-col items-center gap-3 p-10 text-center">
              <span className="flex size-12 items-center justify-center rounded-full bg-brand-blue-tint">
                <Icon name="search" className="size-6" />
              </span>
              <p className="text-lg font-bold">{words.emptyTitle}</p>
              <p className="text-ink-soft">{words.emptyBody}</p>
              <Link href="/vehicules" className="btn btn-secondary mt-2">
                {words.reset}
              </Link>
            </div>
          ) : (
            <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {result.items.map((listing) => (
                <li key={listing.reference} className="flex">
                  <div className="w-full [&>article]:h-full">
                    <VehicleCard listing={listing} locale={locale} t={t} />
                  </div>
                </li>
              ))}
            </ul>
          )}

          {result.pageCount > 1 && (
            <nav aria-label={words.pagination} className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
              {page > 1 ? (
                <Link href={catalogHref(params, sort, page - 1)} rel="prev" className="btn btn-secondary">
                  <Icon name="arrow-left" className="size-4" />
                  {words.previous}
                </Link>
              ) : (
                <span />
              )}
              <p className="text-sm font-semibold text-ink-soft">{words.pageOf(Math.min(page, result.pageCount), result.pageCount)}</p>
              {page < result.pageCount ? (
                <Link href={catalogHref(params, sort, page + 1)} rel="next" className="btn btn-secondary">
                  {words.next}
                  <Icon name="arrow-right" className="size-4" />
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}
        </section>
      </div>
    </>
  );
}
