import type { Metadata } from "next";
import Link from "next/link";
import { requireSeller } from "@/app/_auth/session";
import { ClaimStatusBadge } from "@/app/_commerce/claim-view";
import { snapshotVehicle } from "@/app/_commerce/delivery-view";
import { fill, getI18n } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";
import { Icon } from "@/app/_ui/icons";
import { formatDateTime } from "@/core/time/display-time";
import { listSellerClaims } from "@/modules/aftersales";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.claims.title };
}

/** The claims about the seller's sales (lot 19), the latest first. */
export default async function SellerClaimsPage() {
  const principal = await requireSeller();
  const { locale, t } = await getI18n();
  const words = t.claims;
  const claims = await listSellerClaims(principal);

  return (
    <AccountShell space="seller" active="claims" title={words.title} lead={words.sellerLead}>
      {claims.length === 0 ? (
        <div className="card flex flex-col items-center gap-3 p-10 text-center">
          <Icon name="flag" className="size-8" />
          <p className="font-semibold">{words.empty}</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {claims.map((claim) => (
            <li key={claim.reference} className="card flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex min-w-0 flex-col gap-1">
                <Link href={`/vendeur/reclamations/${claim.reference}`} className="text-link font-bold">
                  {words.reasons[claim.reason as keyof typeof words.reasons] ?? claim.reason} · {snapshotVehicle(claim.order.vehicleSnapshot, t.seller.untitled)}
                </Link>
                <span className="text-sm text-ink-soft">
                  <span className="font-mono">{claim.reference}</span> · <span className="font-mono">{claim.order.reference}</span> · {fill(words.openedOn, { date: formatDateTime(claim.createdAt, locale) })}
                </span>
                {claim.status === "AWAITING_REPLY" && claim.awaitingParty === "SELLER" && <span className="text-sm font-semibold">{words.awaitingYou}</span>}
              </div>
              <ClaimStatusBadge status={claim.status} t={t} />
            </li>
          ))}
        </ul>
      )}
    </AccountShell>
  );
}
