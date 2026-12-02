import type { Metadata } from "next";
import Link from "next/link";
import { requireSeller } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";
import { can } from "@/modules/identity";
import { createListingAction } from "../_form/actions";
import { loadListingForm } from "../_form/form-data";
import { ListingForm } from "../_form/listing-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.listing.newTitle };
}

/** A new listing, as a draft (lot 10). Only an active seller may create one; the server checks it again. */
export default async function NewListingPage() {
  const principal = await requireSeller();
  const { locale, t } = await getI18n();
  if (!can.publishVehicle(principal)) {
    return (
      <AccountShell space="seller" active="listings" title={t.listing.newTitle}>
        <p className="card p-8 text-center font-medium">{t.listing.notAllowed}</p>
      </AccountShell>
    );
  }
  const form = await loadListingForm(locale, t);

  return (
    <AccountShell space="seller" active="listings" title={t.listing.newTitle} lead={t.listing.lead}>
      <Link href="/vendeur/annonces" className="text-link self-start text-sm">
        {t.listing.back}
      </Link>
      <section className="card p-5 sm:p-6">
        <ListingForm action={createListingAction} values={{}} attributes={{}} categoryLocked={false} {...form} />
      </section>
    </AccountShell>
  );
}
