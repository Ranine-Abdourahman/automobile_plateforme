import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { fill, getI18n, pickLabel } from "@/app/_i18n/locale";
import { formatAttributeValue, formatLocation, formatPrice, listingTitle } from "@/app/_ui/format";
import { Icon } from "@/app/_ui/icons";
import { Badge, VehicleCard, VehicleVisual } from "@/app/_ui/vehicle-card";
import { PUBLIC_REFERENCE_PATTERN } from "@/core/references/public-reference";
import { getPublicListing, searchPublicListings } from "@/modules/catalog";
import { getCustomerAccount } from "@/modules/customers";
import { getPrincipal } from "@/app/_auth/session";
import { createRequestAction } from "@/app/compte/actions";
import { RequestForm } from "./request-form";

type Props = { params: Promise<{ reference: string }> };

/** Read once per request, for the title and for the page. A malformed reference is not even looked up. */
const loadListing = cache(async (reference: string) => (PUBLIC_REFERENCE_PATTERN.test(reference) ? getPublicListing(reference) : null));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { reference } = await params;
  const [{ locale, t }, listing] = await Promise.all([getI18n(), loadListing(reference)]);
  if (!listing) return { title: t.common.notFoundTitle };
  const title = listingTitle(listing, pickLabel(listing.categoryLabels, locale));
  // What a search result or a shared link shows: the facts first, then the start of the description.
  const facts = [
    listing.modelYear ? String(listing.modelYear) : "",
    listing.condition ? t.vehicle.condition[listing.condition] : "",
    listing.price ? formatPrice(listing.price, locale) : "",
    formatLocation(listing.locationCity, listing.locationCountryCode, locale),
  ].filter(Boolean);
  const excerpt = listing.description?.replace(/\s+/g, " ").trim() ?? "";
  const description = [`${title}. ${facts.join(" · ")}.`, excerpt].filter(Boolean).join(" ").slice(0, 300);
  const image = listing.photoIds[0] ? `/api/files/${listing.photoIds[0]}` : undefined;
  return {
    title,
    description,
    alternates: { canonical: `/vehicules/${listing.reference}` },
    openGraph: { type: "website", title, description, images: image ? [{ url: image, alt: title }] : undefined },
  };
}

export default async function VehiclePage({ params }: Props) {
  const { reference } = await params;
  const [{ locale, t }, listing] = await Promise.all([getI18n(), loadListing(reference)]);
  // A listing that is not public answers exactly like one that does not exist (CLI-01).
  if (!listing) notFound();
  const principal = await getPrincipal();
  const verified = principal.kind === "customer" && Boolean((await getCustomerAccount(principal)).emailVerifiedAt);

  const categoryLabel = pickLabel(listing.categoryLabels, locale);
  const title = listingTitle(listing, categoryLabel);
  const location = formatLocation(listing.locationCity, listing.locationCountryCode, locale);
  const similar = (await searchPublicListings({ categoryCode: listing.categoryCode, sort: "recent" }, { page: 1, pageSize: 4 })).items
    .filter((other) => other.reference !== listing.reference)
    .slice(0, 3);

  const facts = [
    { label: t.vehicle.year, value: listing.modelYear ? String(listing.modelYear) : "" },
    { label: t.catalog.condition, value: listing.condition ? t.vehicle.condition[listing.condition] : "" },
    { label: t.vehicle.location, value: location },
    ...listing.attributes.map((attribute) => ({
      label: pickLabel(attribute.labels, locale, attribute.code),
      value: formatAttributeValue(attribute, locale, { yes: t.common.yes, no: t.common.no }),
    })),
  ].filter((fact) => fact.value);

  return (
    <div className="page-width flex flex-col gap-8 py-8">
      <p>
        <Link href="/vehicules" className="text-link inline-flex items-center gap-1.5 text-sm">
          <Icon name="arrow-left" className="size-4" />
          {t.vehicle.backToCatalog}
        </Link>
      </p>

      <div className="grid gap-8 lg:grid-cols-[1.5fr_1fr]">
        <div className="flex flex-col gap-8">
          {listing.photoIds.length > 0 ? (
            <section aria-label={t.vehicle.photos} className="flex flex-col gap-3">
              {/* Every photo of the approved version, the cover first. Plain images: no script, readable by everyone. */}
              <ul className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
                {listing.photoIds.map((fileId, index) => (
                  <li key={fileId} className="w-[85%] shrink-0 snap-start first:w-full sm:w-[48%] sm:first:w-full">
                    <a href={`/api/files/${fileId}`} target="_blank" rel="noopener" className="block">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`/api/files/${fileId}`}
                        alt={`${title} · ${fill(t.vehicle.photoAlt, { n: index + 1, count: listing.photoIds.length })}`}
                        loading={index === 0 ? "eager" : "lazy"}
                        className="aspect-[16/10] w-full rounded-2xl border border-line bg-surface-muted object-cover"
                      />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <figure className="flex flex-col gap-2">
              <VehicleVisual categoryCode={listing.categoryCode} className="aspect-[16/9] rounded-3xl" />
              <figcaption className="text-sm text-ink-soft">{t.vehicle.photoPlaceholder}</figcaption>
            </figure>
          )}

          {listing.inspectionReportIds.length > 0 && (
            <section aria-labelledby="inspection" className="flex flex-col gap-3">
              <h2 id="inspection" className="text-2xl font-bold">
                {t.vehicle.inspectionReport}
              </h2>
              <ul className="flex flex-col gap-2">
                {listing.inspectionReportIds.map((fileId, index) => (
                  <li key={fileId}>
                    <a href={`/api/files/${fileId}`} target="_blank" rel="noopener" className="text-link inline-flex min-h-11 items-center gap-2">
                      <Icon name="file" className="size-4" />
                      {fill(t.vehicle.inspectionReportOpen, { n: index + 1 })}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby="caracteristiques" className="flex flex-col gap-4">
            <h2 id="caracteristiques" className="text-2xl font-bold">
              {t.vehicle.specs}
            </h2>
            <div className="overflow-hidden rounded-2xl border border-line">
            <dl className="-mb-px grid sm:grid-cols-2">
              {facts.map((fact) => (
                <div key={fact.label} className="flex items-baseline justify-between gap-4 border-b border-line px-4 py-3 sm:odd:border-r">
                  <dt className="text-sm text-ink-soft">{fact.label}</dt>
                  <dd className="text-right font-semibold">{fact.value}</dd>
                </div>
              ))}
            </dl>
            </div>
          </section>

          {listing.description && (
            <section aria-labelledby="description" className="flex flex-col gap-3">
              <h2 id="description" className="text-2xl font-bold">
                {t.vehicle.description}
              </h2>
              <p className="max-w-prose whitespace-pre-line leading-relaxed">{listing.description}</p>
            </section>
          )}

          <section aria-labelledby="defauts" className="flex flex-col gap-3">
            <h2 id="defauts" className="text-2xl font-bold">
              {t.vehicle.knownDefects}
            </h2>
            <p className="max-w-prose whitespace-pre-line leading-relaxed">{listing.knownDefects?.trim() || t.vehicle.noDefects}</p>
          </section>
        </div>

        <aside className="flex h-fit flex-col gap-5 lg:sticky lg:top-24">
          <div className="card flex flex-col gap-5 p-6 shadow-card">
            <div className="flex flex-wrap gap-2">
              <Badge tone="blue">{categoryLabel}</Badge>
              {listing.condition && <Badge>{t.vehicle.condition[listing.condition]}</Badge>}
              <Badge tone={listing.commercialStatus === "AVAILABLE" ? "navy" : "orange"}>{t.vehicle.commercial[listing.commercialStatus]}</Badge>
            </div>
            <h1 className="text-3xl font-bold leading-tight">{title}</h1>
            <div className="flex flex-col gap-1 border-y border-line py-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{t.vehicle.price}</p>
              <p className="font-display text-4xl font-bold">{listing.price ? formatPrice(listing.price, locale) : t.space.emptyValue}</p>
              <p className="text-sm leading-relaxed text-ink-soft">{t.vehicle.priceNote}</p>
            </div>
            <dl className="flex flex-col gap-3 text-sm">
              <div className="flex items-center justify-between gap-4">
                <dt className="flex items-center gap-2 text-ink-soft">
                  <Icon name="building" className="size-4" />
                  {t.vehicle.seller}
                </dt>
                <dd className="text-right font-semibold">{listing.sellerName}</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="flex items-center gap-2 text-ink-soft">
                  <Icon name="file" className="size-4" />
                  {t.vehicle.reference}
                </dt>
                <dd className="font-mono font-semibold">{listing.reference}</dd>
              </div>
            </dl>
          </div>

          <section aria-labelledby="demande" className="card flex flex-col gap-4 p-6 shadow-card">
            <h2 id="demande" className="text-xl font-bold">
              {t.vehicle.requestTitle}
            </h2>
            <p className="text-sm leading-relaxed text-ink-soft">{t.requests.formLead}</p>
            {principal.kind === "customer" ? (
              verified ? (
                <RequestForm
                  action={createRequestAction.bind(null, listing.reference)}
                  words={{
                    kind: t.requests.kind,
                    kinds: t.requests.kinds,
                    message: t.requests.message,
                    slots: t.requests.slots,
                    slotsHint: t.requests.slotsHint,
                    submit: t.requests.submit,
                    pending: t.common.pending,
                    errorPrefix: t.common.errorPrefix,
                  }}
                />
              ) : (
                <p className="flex flex-col items-start gap-3 text-sm font-semibold">
                  {t.requests.verifyFirst}
                  <Link href="/compte/verification" className="btn btn-primary">
                    {t.customer.verifyCta}
                  </Link>
                </p>
              )
            ) : principal.kind === "anonymous" || principal.kind === "seller_onboarding" ? (
              <div className="flex flex-col gap-3 text-sm">
                <p>{t.requests.signInFirst}</p>
                <div className="flex flex-wrap gap-2">
                  <Link href="/connexion" className="btn btn-primary">
                    {t.signup.signIn}
                  </Link>
                  <Link href="/inscription" className="btn btn-secondary">
                    {t.signup.create}
                  </Link>
                </div>
              </div>
            ) : (
              <p className="text-sm text-ink-soft">{t.requests.notCustomer}</p>
            )}
          </section>
        </aside>
      </div>

      {similar.length > 0 && (
        <section aria-labelledby="similaires" className="flex flex-col gap-6 border-t border-line pt-8">
          <h2 id="similaires" className="text-2xl font-bold">
            {t.vehicle.similar}
          </h2>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {similar.map((other) => (
              <li key={other.reference}>
                <VehicleCard listing={other} locale={locale} t={t} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
