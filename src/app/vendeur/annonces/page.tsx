import type { Metadata } from "next";
import Link from "next/link";
import { requireSeller } from "@/app/_auth/session";
import { getI18n, pickLabel } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";
import { formatPrice, listingTitle } from "@/app/_ui/format";
import { Badge } from "@/app/_ui/vehicle-card";
import { listSellerVehicles } from "@/modules/catalog";
import { can, sellerAccessFor } from "@/modules/identity";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.seller.listingsTitle };
}

/** The seller's own vehicles. Drafts are created and edited here (lot 10); submission and photos arrive with lot 11. */
export default async function SellerListingsPage() {
  const principal = await requireSeller();
  const { locale, t } = await getI18n();
  const words = t.seller;

  if (!sellerAccessFor(principal.companyStatus).viewOperations) {
    return (
      <AccountShell space="seller" active="listings" title={words.listingsTitle}>
        <p className="card p-8 text-center font-medium">{words.listingsDenied}</p>
      </AccountShell>
    );
  }

  // The company comes from the session, never from the address (PER-03).
  const vehicles = await listSellerVehicles(principal.sellerCompanyId);

  return (
    <AccountShell space="seller" active="listings" title={words.listingsTitle} lead={words.listingsLead}>
      {can.publishVehicle(principal) && (
        <Link href="/vendeur/annonces/nouvelle" className="btn btn-accent self-start">
          {words.newListing}
        </Link>
      )}
      {vehicles.length === 0 ? (
        <p className="card p-8 text-center text-ink-soft">{words.listingsEmpty}</p>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[44rem] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line bg-surface-muted text-xs uppercase tracking-wide text-ink-soft">
                <th scope="col" className="px-4 py-3 font-semibold">
                  {words.table.vehicle}
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  {words.table.category}
                </th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">
                  {words.table.price}
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  {words.table.publication}
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  {words.table.commercial}
                </th>
              </tr>
            </thead>
            <tbody>
              {vehicles.map((vehicle) => (
                <tr key={vehicle.reference} className="border-b border-line last:border-b-0">
                  <th scope="row" className="px-4 py-3 font-normal">
                    <span className="flex flex-col gap-0.5">
                      <span className="font-bold">
                        {listingTitle(vehicle, words.untitled)}
                        {vehicle.modelYear ? ` · ${vehicle.modelYear}` : ""}
                      </span>
                      <span className="font-mono text-xs text-ink-soft">{vehicle.reference}</span>
                      {vehicle.publicationStatus === "APPROVED" && (
                        <Link href={`/vehicules/${vehicle.reference}`} className="text-link text-xs">
                          {words.viewPublic}
                        </Link>
                      )}
                      {vehicle.publicationStatus === "DRAFT" && (
                        <Link href={`/vendeur/annonces/${vehicle.reference}`} className="text-link text-xs">
                          {words.editDraft}
                        </Link>
                      )}
                    </span>
                  </th>
                  <td className="px-4 py-3">{pickLabel(vehicle.categoryLabels, locale)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-semibold">
                    {vehicle.price ? formatPrice(vehicle.price, locale) : t.space.emptyValue}
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={vehicle.publicationStatus === "APPROVED" ? "blue" : "neutral"}>{words.publication[vehicle.publicationStatus]}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={vehicle.commercialStatus === "AVAILABLE" ? "neutral" : "orange"}>{t.vehicle.commercial[vehicle.commercialStatus]}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AccountShell>
  );
}
