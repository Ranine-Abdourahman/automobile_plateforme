import type { Metadata } from "next";
import Link from "next/link";
import { requireAdministrator } from "@/app/_auth/session";
import { ClaimStatusBadge } from "@/app/_commerce/claim-view";
import { snapshotSeller, snapshotText, snapshotVehicle } from "@/app/_commerce/delivery-view";
import { fill, getI18n } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";
import { Icon } from "@/app/_ui/icons";
import { formatDateTime } from "@/core/time/display-time";
import type { ClaimStatus } from "@/generated/prisma/client";
import { listClaims } from "@/modules/aftersales";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.admin.claimsAdmin.title };
}

const STATUSES: ClaimStatus[] = ["OPEN", "IN_REVIEW", "AWAITING_REPLY", "RESOLVED", "CLOSED"];
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** The claims for the team (lot 19), the latest moved first. */
export default async function AdminClaimsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const principal = await requireAdministrator();
  const { locale, t } = await getI18n();
  const words = t.admin.claimsAdmin;
  const columns = t.claims.columns;
  const requested = first((await searchParams).etat);
  const status = STATUSES.find((value) => value === requested);
  const claims = await listClaims(principal, { status });

  return (
    <AccountShell space="admin" active="claims" title={words.title} lead={words.lead}>
      <form method="get" action="/admin/reclamations" className="card flex flex-wrap items-end gap-3 p-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="etat" className="field-label">
            {words.filterStatus}
          </label>
          <select id="etat" name="etat" defaultValue={status ?? ""} className="field-input">
            <option value="">{words.all}</option>
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {t.claims.statuses[value]}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn btn-secondary">
          {words.filter}
        </button>
      </form>

      <section aria-label={words.title} className="card flex flex-col gap-4 p-5">
        {claims.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line bg-surface-muted p-8 text-center">
            <Icon name="flag" className="size-8" />
            <p className="font-semibold">{words.empty}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[56rem] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-soft">
                  <th scope="col" className="py-2 pr-4 font-semibold">{columns.claim}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{columns.order}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{columns.vehicle}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{columns.customer}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{columns.reason}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{columns.status}</th>
                  <th scope="col" className="py-2 font-semibold">{columns.updated}</th>
                </tr>
              </thead>
              <tbody>
                {claims.map((claim) => (
                  <tr key={claim.reference} className="border-b border-line align-top last:border-b-0">
                    <th scope="row" className="py-3 pr-4 font-normal">
                      <Link href={`/admin/reclamations/${claim.reference}`} className="text-link font-mono font-bold">
                        {claim.reference}
                      </Link>
                    </th>
                    <td className="py-3 pr-4 font-mono">{claim.order.reference}</td>
                    <td className="py-3 pr-4">
                      {snapshotVehicle(claim.order.vehicleSnapshot, t.seller.untitled)}
                      <span className="block text-ink-soft">{snapshotSeller(claim.order.sellerSnapshot)}</span>
                    </td>
                    <td className="py-3 pr-4">{snapshotText(claim.order.customerSnapshot, "fullName") ?? "—"}</td>
                    <td className="py-3 pr-4">{t.claims.reasons[claim.reason as keyof typeof t.claims.reasons] ?? claim.reason}</td>
                    <td className="py-3 pr-4">
                      <ClaimStatusBadge status={claim.status} t={t} />
                      {claim.awaitingParty && <span className="block text-ink-soft">{fill(words.awaiting, { party: t.claims.channels[claim.awaitingParty] })}</span>}
                    </td>
                    <td className="py-3">{formatDateTime(claim.updatedAt, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AccountShell>
  );
}
