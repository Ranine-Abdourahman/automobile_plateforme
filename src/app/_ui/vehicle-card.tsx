import Link from "next/link";
import { type Dictionary, type Locale, pickLabel } from "@/app/_i18n/locale";
import type { PublicListing } from "@/modules/catalog";
import { formatLocation, formatPrice, listingTitle } from "./format";
import { Icon, categoryIcon } from "./icons";

/**
 * Stands where a photo will be. No photo exists yet (uploads arrive with lot
 * 11), so the category is drawn instead of borrowing a picture of another vehicle.
 */
export function VehicleVisual({ categoryCode, className = "" }: { categoryCode: string; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`glow-card relative flex items-center justify-center overflow-hidden bg-brand-navy text-surface ${className}`}
    >
      <Icon name={categoryIcon(categoryCode)} className="size-2/5 opacity-90" />
    </div>
  );
}

/** A label that names a state; the text carries the meaning, the colour only helps. */
export function Badge({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "blue" | "orange" | "navy" }) {
  const tones = {
    neutral: "bg-surface-muted text-brand-navy border-line",
    blue: "bg-brand-blue-tint text-brand-navy border-brand-blue/40",
    orange: "bg-brand-orange-tint text-brand-navy border-brand-orange/60",
    navy: "bg-brand-navy text-surface border-brand-navy",
  };
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${tones[tone]}`}>{children}</span>;
}

export function VehicleCard({ listing, locale, t, href }: { listing: PublicListing; locale: Locale; t: Dictionary; href?: string }) {
  const title = listingTitle(listing, pickLabel(listing.categoryLabels, locale));
  const location = formatLocation(listing.locationCity, listing.locationCountryCode, locale);

  return (
    <article className="card group relative flex flex-col overflow-hidden shadow-card transition-transform hover:-translate-y-0.5">
      {listing.photoIds[0] ? (
        // The cover photo of the approved version, served by /api/files (public for this version only).
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/files/${listing.photoIds[0]}`} alt="" loading="lazy" className="aspect-[16/10] w-full bg-surface-muted object-cover" />
      ) : (
        <VehicleVisual categoryCode={listing.categoryCode} className="aspect-[16/10]" />
      )}
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="blue">{pickLabel(listing.categoryLabels, locale)}</Badge>
          {listing.condition && <Badge>{t.vehicle.condition[listing.condition]}</Badge>}
          {listing.commercialStatus !== "AVAILABLE" && <Badge tone="orange">{t.vehicle.commercial[listing.commercialStatus]}</Badge>}
        </div>
        <h3 className="text-lg font-bold leading-snug">
          <Link href={href ?? `/vehicules/${listing.reference}`} className="after:absolute after:inset-0">
            {title}
          </Link>
        </h3>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-soft">
          {listing.modelYear && (
            <li className="flex items-center gap-1.5">
              <Icon name="calendar" className="size-4" />
              <span className="sr-only">{t.vehicle.year} : </span>
              {listing.modelYear}
            </li>
          )}
          {location && (
            <li className="flex items-center gap-1.5">
              <Icon name="pin" className="size-4" />
              <span className="sr-only">{t.vehicle.location} : </span>
              {location}
            </li>
          )}
        </ul>
        <p className="mt-auto flex items-baseline justify-between gap-3 border-t border-line pt-3">
          <span className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{t.vehicle.price}</span>
          <span className="font-display text-xl font-bold">{listing.price ? formatPrice(listing.price, locale) : t.space.emptyValue}</span>
        </p>
      </div>
    </article>
  );
}
