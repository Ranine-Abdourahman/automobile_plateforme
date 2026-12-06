import type { Metadata } from "next";
import Link from "next/link";
import { requireCustomer } from "@/app/_auth/session";
import { ClaimStatusBadge } from "@/app/_commerce/claim-view";
import { snapshotVehicle } from "@/app/_commerce/delivery-view";
import { fill, getI18n } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";
import { Icon } from "@/app/_ui/icons";
import { formatDateTime } from "@/core/time/display-time";
import { listOwnClaims } from "@/modules/aftersales";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.claims.title };
}

/** The customer's claims (lot 19), the latest first. A claim opens from the page of a paid order. */
export default async function CustomerClaimsPage() {
  const principal = await requireCustomer();
  const { locale, t } = await getI18n();
  const words = t.claims;
  const claims = await listOwnClaims(principal);

  return (
    <AccountShell space="customer" active="claims" title={words.title} lead={words.lead}>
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
                <Link href={`/compte/reclamations/${claim.reference}`} className="text-link font-bold">
                  {words.reasons[claim.reason as keyof typeof words.reasons] ?? claim.reason} · {snapshotVehicle(claim.order.vehicleSnapshot, t.seller.untitled)}
                </Link>
                <span className="text-sm text-ink-soft">
                  <span className="font-mono">{claim.reference}</span> · <span className="font-mono">{claim.order.reference}</span> · {fill(words.openedOn, { date: formatDateTime(claim.createdAt, locale) })}
                </span>
                {claim.status === "AWAITING_REPLY" && claim.awaitingParty === "CUSTOMER" && <span className="text-sm font-semibold">{words.awaitingYou}</span>}
              </div>
              <ClaimStatusBadge status={claim.status} t={t} />
            </li>
          ))}
        </ul>
      )}
    </AccountShell>
  );
}
