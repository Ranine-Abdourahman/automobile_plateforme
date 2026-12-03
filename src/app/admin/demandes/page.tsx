import type { Metadata } from "next";
import Link from "next/link";
import { requireAdministrator } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";
import { listingTitle } from "@/app/_ui/format";
import { Icon } from "@/app/_ui/icons";
import { Badge } from "@/app/_ui/vehicle-card";
import { formatDateTime } from "@/core/time/display-time";
import type { CustomerRequestKind, CustomerRequestStatus } from "@/generated/prisma/client";
import { listRequests } from "@/modules/customers";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.admin.requestsAdmin.title };
}

const STATUSES: CustomerRequestStatus[] = ["OPEN", "ANSWERED", "CLOSED"];
const KINDS: CustomerRequestKind[] = ["INFORMATION", "QUOTE", "VISIT"];
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** The requests of the customers, those waiting for the team first (lot 13). */
export default async function AdminRequestsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const principal = await requireAdministrator();
  const { locale, t } = await getI18n();
  const words = t.admin.requestsAdmin;
  const params = await searchParams;
  // Only known values from the address bar are used.
  const status = STATUSES.find((value) => value === first(params.etat));
  const kind = KINDS.find((value) => value === first(params.type));
  const requests = await listRequests(principal, { status, kind });

  return (
    <AccountShell space="admin" active="requests" title={words.title} lead={words.lead}>
      <form method="get" action="/admin/demandes" className="card flex flex-wrap items-end gap-3 p-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="etat" className="field-label">
            {words.filterStatus}
          </label>
          <select id="etat" name="etat" defaultValue={status ?? ""} className="field-input">
            <option value="">{words.all}</option>
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {words.statuses[value]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="type" className="field-label">
            {words.filterKind}
          </label>
          <select id="type" name="type" defaultValue={kind ?? ""} className="field-input">
            <option value="">{words.all}</option>
            {KINDS.map((value) => (
              <option key={value} value={value}>
                {t.requests.kinds[value]}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn btn-secondary">
          {words.filter}
        </button>
      </form>

      <section aria-label={words.title} className="card flex flex-col gap-4 p-5">
        {requests.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line bg-surface-muted p-8 text-center">
            <Icon name="inbox" className="size-8" />
            <p className="font-semibold">{words.empty}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[48rem] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-soft">
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.request}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.customer}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.vehicle}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.status}</th>
                  <th scope="col" className="py-2 font-semibold">{words.columns.updated}</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((request) => (
                  <tr key={request.reference} className="border-b border-line align-top last:border-b-0">
                    <th scope="row" className="py-3 pr-4 font-normal">
                      <Link href={`/admin/demandes/${request.reference}`} className="text-link font-bold">
                        {t.requests.kinds[request.kind]}
                      </Link>
                      <span className="block font-mono text-xs text-ink-soft">{request.reference}</span>
                    </th>
                    <td className="py-3 pr-4">
                      <span className="block">{request.customer.user.fullName}</span>
                      <span className="block break-all text-ink-soft">{request.customer.user.email}</span>
                    </td>
                    <td className="py-3 pr-4">
                      <span className="block">{listingTitle(request.vehicle.currentRevision ?? { brand: null, modelName: null }, t.seller.untitled)}</span>
                      <span className="block font-mono text-xs text-ink-soft">{request.vehicle.reference}</span>
                    </td>
                    <td className="py-3 pr-4">
                      <Badge tone={request.status === "OPEN" ? "orange" : "neutral"}>{words.statuses[request.status]}</Badge>
                    </td>
                    <td className="whitespace-nowrap py-3">{formatDateTime(request.updatedAt, locale)}</td>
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
