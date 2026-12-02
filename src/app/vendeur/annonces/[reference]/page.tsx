import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSeller } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";
import { Icon } from "@/app/_ui/icons";
import { Badge } from "@/app/_ui/vehicle-card";
import { NotFoundError } from "@/core/errors/app-error";
import { toDecimalString } from "@/core/money/money";
import { getListingDraft } from "@/modules/catalog";
import { can } from "@/modules/identity";
import { updateListingAction } from "../_form/actions";
import { loadListingForm } from "../_form/form-data";
import { ListingForm } from "../_form/listing-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.listing.editTitle };
}

/** The draft of one of the seller's own vehicles (lot 10). Another seller's vehicle does not exist here. */
export default async function ListingDraftPage({
  params,
  searchParams,
}: {
  params: Promise<{ reference: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const principal = await requireSeller();
  const { reference } = await params;
  const query = await searchParams;
  const { locale, t } = await getI18n();
  let listing;
  try {
    listing = await getListingDraft(principal, reference);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
  const form = await loadListingForm(locale, t);
  const draft = listing.draft;
  const values: Record<string, string> = {
    categoryId: listing.categoryId,
    identifier: listing.identifier ?? "",
    sellerReference: draft?.sellerReference ?? "",
    brand: draft?.brand ?? "",
    modelName: draft?.modelName ?? "",
    modelYear: draft?.modelYear?.toString() ?? "",
    condition: draft?.condition ?? "",
    price:
      draft?.priceAmountMinor != null && draft.currencyCode && draft.currency
        ? toDecimalString({ amountMinor: draft.priceAmountMinor, currencyCode: draft.currencyCode }, { code: draft.currencyCode, minorUnitDigits: draft.currency.minorUnitDigits })
        : "",
    currencyCode: draft?.currencyCode ?? "",
    locationCity: draft?.locationCity ?? "",
    locationCountryCode: draft?.locationCountryCode ?? "",
    description: draft?.description ?? "",
    knownDefects: draft?.knownDefects ?? "",
  };
  const missingWords = t.listing.missing as Record<string, string>;
  const editable = Boolean(draft) && can.publishVehicle(principal);

  return (
    <AccountShell space="seller" active="listings" title={t.listing.editTitle} lead={t.listing.lead}>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/vendeur/annonces" className="text-link text-sm">
          {t.listing.back}
        </Link>
        <span className="font-mono text-xs text-ink-soft">{listing.reference}</span>
        <Badge>{t.seller.publication[listing.publicationStatus]}</Badge>
      </div>

      {query.enregistre && (
        <p role="status" className="flex items-start gap-2 rounded-xl border border-brand-blue bg-brand-blue-tint p-3 text-sm font-semibold">
          <Icon name="check" className="mt-0.5 size-4" />
          {t.listing.saved} {query.doublon ? t.listing.duplicate : ""}
        </p>
      )}

      <section aria-labelledby="completude" className="card flex flex-col gap-2 p-5 text-sm">
        <h2 id="completude" className="sr-only">
          {t.listing.completenessTitle}
        </h2>
        {listing.missing.length > 0 ? (
          <>
            <p className="font-semibold">{t.listing.missingTitle}</p>
            <ul className="list-disc pl-5">
              {listing.missing.map((name) => (
                <li key={name}>{missingWords[name] ?? name}</li>
              ))}
            </ul>
          </>
        ) : (
          <p className="flex items-center gap-2 font-semibold">
            <Icon name="check" className="size-4" />
            {t.listing.complete}
          </p>
        )}
        <p className="text-ink-soft">{t.listing.submitLater}</p>
      </section>

      {editable ? (
        <section className="card p-5 sm:p-6">
          <ListingForm
            action={updateListingAction.bind(null, listing.reference)}
            values={values}
            attributes={listing.attributes}
            categoryLocked={listing.published}
            {...form}
          />
        </section>
      ) : (
        <p className="card p-6 text-sm">{t.listing.notAllowed}</p>
      )}
    </AccountShell>
  );
}
