import Link from "next/link";
import { countLabel, getI18n, pickLabel } from "@/app/_i18n/locale";
import { Icon, type IconName, categoryIcon } from "@/app/_ui/icons";
import { VehicleCard } from "@/app/_ui/vehicle-card";
import { getPublicCatalogFigures, listPublicCategories, searchPublicListings } from "@/modules/catalog";

const TRUST_ICONS: IconName[] = ["shield", "check", "wallet", "truck"];

export default async function HomePage() {
  const { locale, t } = await getI18n();
  const [figures, categories, latest] = await Promise.all([
    getPublicCatalogFigures(),
    listPublicCategories(),
    searchPublicListings({ sort: "recent" }, { page: 1, pageSize: 6 }),
  ]);
  const number = new Intl.NumberFormat(locale);
  const stats = [
    { value: figures.listings, label: t.home.stats.vehicles },
    { value: figures.categories, label: t.home.stats.categories },
    { value: figures.sellers, label: t.home.stats.sellers },
  ];

  return (
    <>
      <section
        className="bg-brand-navy text-surface"
        style={{
          backgroundImage:
            "radial-gradient(ellipse at 95% 0%, rgb(1 135 206 / 0.55), transparent 55%), radial-gradient(circle at 0% 110%, rgb(221 124 2 / 0.28), transparent 40%)",
        }}
      >
        <div className="page-width grid gap-10 py-14 sm:py-20 lg:grid-cols-[1.25fr_1fr] lg:items-end">
          <div className="flex flex-col gap-6">
            <p className="eyebrow text-brand-orange">{t.home.eyebrow}</p>
            <h1 className="max-w-2xl text-4xl font-bold leading-[1.05] sm:text-5xl lg:text-6xl">{t.home.title}</h1>
            <p className="max-w-xl text-lg leading-relaxed text-surface/85">{t.home.lead}</p>

            <form action="/vehicules" role="search" className="mt-2 flex max-w-xl flex-col gap-2 rounded-2xl bg-surface p-2 sm:flex-row">
              <label htmlFor="recherche-accueil" className="sr-only">
                {t.home.searchLabel}
              </label>
              <div className="flex flex-1 items-center gap-2 px-3 text-brand-navy">
                <Icon name="search" className="size-5 text-ink-soft" />
                <input
                  id="recherche-accueil"
                  name="q"
                  type="search"
                  placeholder={t.home.searchPlaceholder}
                  className="min-h-11 w-full bg-transparent text-base placeholder:text-ink-soft focus:outline-none"
                />
              </div>
              <button type="submit" className="btn btn-accent">
                {t.home.searchSubmit}
              </button>
            </form>
            <p>
              <Link href="/vehicules" className="inline-flex items-center gap-2 font-semibold underline underline-offset-4 hover:text-brand-orange">
                {t.home.browseAll}
                <Icon name="arrow-right" className="size-4" />
              </Link>
            </p>
          </div>

          <dl className="grid grid-cols-3 gap-3 lg:grid-cols-1 lg:gap-4">
            {stats.map((stat) => (
              <div key={stat.label} className="flex flex-col-reverse gap-1 rounded-2xl border border-surface/15 bg-brand-navy-raised/70 p-4 lg:flex-row-reverse lg:items-baseline lg:justify-end lg:gap-4 lg:p-5">
                <dt className="text-sm text-surface/80">{stat.label}</dt>
                <dd className="font-display text-3xl font-bold lg:text-4xl">{number.format(stat.value)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section aria-labelledby="categories" className="page-width flex flex-col gap-8 py-14">
        <div className="flex flex-col gap-2">
          <h2 id="categories" className="text-3xl font-bold">
            {t.home.categoriesTitle}
          </h2>
          <p className="text-ink-soft">{t.home.categoriesLead}</p>
        </div>
        <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-6">
          {categories.map((category) => (
            <li key={category.code}>
              <Link
                href={`/vehicules?categorie=${encodeURIComponent(category.code)}`}
                className="card group flex h-full flex-col gap-4 p-4 transition-colors hover:border-brand-navy"
              >
                <span className="flex size-12 items-center justify-center rounded-xl bg-brand-blue-tint text-brand-navy transition-colors group-hover:bg-brand-navy group-hover:text-surface">
                  <Icon name={categoryIcon(category.code)} className="size-7" />
                </span>
                <span className="flex flex-col gap-0.5">
                  <span className="font-bold leading-snug">{pickLabel(category.labels, locale, category.code)}</span>
                  <span className="text-sm text-ink-soft">{countLabel(category.listingCount, t.home.vehicleCount, locale)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="dernieres" className="bg-surface-muted">
        <div className="page-width flex flex-col gap-8 py-14">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-col gap-2">
              <h2 id="dernieres" className="text-3xl font-bold">
                {t.home.latestTitle}
              </h2>
              <p className="text-ink-soft">{t.home.latestLead}</p>
            </div>
            <Link href="/vehicules" className="btn btn-secondary">
              {t.home.browseAll}
              <Icon name="arrow-right" className="size-4" />
            </Link>
          </div>
          {latest.items.length === 0 ? (
            <p className="card p-8 text-center text-ink-soft">{t.home.emptyLatest}</p>
          ) : (
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {latest.items.map((listing) => (
                <li key={listing.reference} className="flex">
                  <div className="w-full [&>article]:h-full">
                    <VehicleCard listing={listing} locale={locale} t={t} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section aria-labelledby="confiance" className="page-width flex flex-col gap-8 py-14">
        <h2 id="confiance" className="max-w-xl text-3xl font-bold">
          {t.home.trustTitle}
        </h2>
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {t.home.trust.map((item, index) => (
            <li key={item.title} className="card flex flex-col gap-3 p-5">
              <span className="flex size-11 items-center justify-center rounded-xl bg-brand-navy text-brand-orange">
                <Icon name={TRUST_ICONS[index] ?? "check"} className="size-6" />
              </span>
              <h3 className="text-lg font-bold">{item.title}</h3>
              <p className="text-sm leading-relaxed text-ink-soft">{item.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="vendre" className="page-width pb-16">
        <div className="flex flex-col gap-6 rounded-3xl bg-brand-orange p-8 text-brand-navy sm:p-10 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex max-w-2xl flex-col gap-2">
            <h2 id="vendre" className="text-3xl font-bold">
              {t.home.sellerTitle}
            </h2>
            <p className="text-base font-medium leading-relaxed">{t.home.sellerBody}</p>
          </div>
          <Link href="/devenir-vendeur" className="btn btn-primary shrink-0">
            {t.home.sellerCta}
            <Icon name="arrow-right" className="size-4" />
          </Link>
        </div>
      </section>
    </>
  );
}
