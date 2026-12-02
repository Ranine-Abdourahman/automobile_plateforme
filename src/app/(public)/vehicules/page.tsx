import type { Metadata } from "next";
import Link from "next/link";
import { countLabel, getI18n, pickLabel } from "@/app/_i18n/locale";
import { Icon } from "@/app/_ui/icons";
import { VehicleCard } from "@/app/_ui/vehicle-card";
import { LISTING_SORTS, type ListingSort, listPublicCategories, searchPublicListings } from "@/modules/catalog";

const PAGE_SIZE = 12;
/** Values of the `etat` parameter, as written in the address. */
const CONDITIONS = { neuf: "NEW", occasion: "USED" } as const;

type RawParams = Record<string, string | string[] | undefined>;

const one = (value: string | string[] | undefined): string => (typeof value === "string" ? value.trim() : "");

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.catalog.title };
}

export default async function CatalogPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const { locale, t } = await getI18n();
  const raw = await searchParams;

  // Everything below comes from the address bar: only known values are used.
  const query = one(raw.q).slice(0, 80);
  const categories = await listPublicCategories();
  const categoryCode = categories.some((category) => category.code === one(raw.categorie)) ? one(raw.categorie) : "";
  const conditionKey = Object.hasOwn(CONDITIONS, one(raw.etat)) ? (one(raw.etat) as keyof typeof CONDITIONS) : "";
  const sort: ListingSort = (LISTING_SORTS as readonly string[]).includes(one(raw.tri)) ? (one(raw.tri) as ListingSort) : "recent";
  const requestedPage = Number.parseInt(one(raw.page), 10);
  const page = Number.isInteger(requestedPage) && requestedPage >= 1 && requestedPage <= 10_000 ? requestedPage : 1;

  const result = await searchPublicListings(
    { query, categoryCode: categoryCode || undefined, condition: conditionKey ? CONDITIONS[conditionKey] : undefined, sort },
    { page, pageSize: PAGE_SIZE },
  );

  const hrefOfPage = (target: number): string => {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (categoryCode) params.set("categorie", categoryCode);
    if (conditionKey) params.set("etat", conditionKey);
    if (sort !== "recent") params.set("tri", sort);
    if (target > 1) params.set("page", String(target));
    const text = params.toString();
    return text ? `/vehicules?${text}` : "/vehicules";
  };
  const hasFilter = Boolean(query || categoryCode || conditionKey || sort !== "recent");

  return (
    <>
      <section className="border-b border-line bg-surface-muted">
        <div className="page-width flex flex-col gap-2 py-10">
          <h1 className="text-4xl font-bold">{t.catalog.title}</h1>
          <p className="max-w-prose text-ink-soft">{t.catalog.lead}</p>
        </div>
      </section>

      <div className="page-width grid gap-8 py-10 lg:grid-cols-[17rem_1fr]">
        <form action="/vehicules" role="search" aria-labelledby="filtres" className="card flex h-fit flex-col gap-4 p-5 lg:sticky lg:top-24">
          <h2 id="filtres" className="text-lg font-bold">
            {t.catalog.filters}
          </h2>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="q" className="field-label">
              {t.catalog.search}
            </label>
            <input id="q" name="q" type="search" defaultValue={query} placeholder={t.catalog.searchPlaceholder} maxLength={80} className="field-input" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="categorie" className="field-label">
              {t.catalog.category}
            </label>
            <select id="categorie" name="categorie" defaultValue={categoryCode} className="field-input">
              <option value="">{t.catalog.allCategories}</option>
              {categories.map((category) => (
                <option key={category.code} value={category.code}>
                  {pickLabel(category.labels, locale, category.code)} ({category.listingCount})
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="etat" className="field-label">
              {t.catalog.condition}
            </label>
            <select id="etat" name="etat" defaultValue={conditionKey} className="field-input">
              <option value="">{t.catalog.anyCondition}</option>
              <option value="neuf">{t.vehicle.condition.NEW}</option>
              <option value="occasion">{t.vehicle.condition.USED}</option>
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="tri" className="field-label">
              {t.catalog.sort}
            </label>
            <select id="tri" name="tri" defaultValue={sort} className="field-input">
              {LISTING_SORTS.map((value) => (
                <option key={value} value={value}>
                  {t.catalog.sortOptions[value]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="submit" className="btn btn-primary flex-1">
              <Icon name="search" className="size-4" />
              {t.catalog.apply}
            </button>
            {hasFilter && (
              <Link href="/vehicules" className="btn btn-secondary">
                {t.catalog.reset}
              </Link>
            )}
          </div>
        </form>

        <section aria-labelledby="resultats" className="flex min-w-0 flex-col gap-6">
          <h2 id="resultats" className="text-lg font-bold" aria-live="polite">
            {countLabel(result.total, t.catalog.results, locale)}
          </h2>

          {result.items.length === 0 ? (
            <div className="card flex flex-col items-center gap-3 p-10 text-center">
              <span className="flex size-12 items-center justify-center rounded-full bg-brand-blue-tint">
                <Icon name="search" className="size-6" />
              </span>
              <p className="text-lg font-bold">{t.catalog.emptyTitle}</p>
              <p className="text-ink-soft">{t.catalog.emptyBody}</p>
              <Link href="/vehicules" className="btn btn-secondary mt-2">
                {t.catalog.reset}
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
            <nav aria-label={t.catalog.pagination} className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
              {page > 1 ? (
                <Link href={hrefOfPage(page - 1)} rel="prev" className="btn btn-secondary">
                  <Icon name="arrow-left" className="size-4" />
                  {t.catalog.previous}
                </Link>
              ) : (
                <span />
              )}
              <p className="text-sm font-semibold text-ink-soft">{t.catalog.pageOf(Math.min(page, result.pageCount), result.pageCount)}</p>
              {page < result.pageCount ? (
                <Link href={hrefOfPage(page + 1)} rel="next" className="btn btn-secondary">
                  {t.catalog.next}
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
