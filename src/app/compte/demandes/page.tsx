import type { Metadata } from "next";
import Link from "next/link";
import { requireCustomer } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";
import { listingTitle } from "@/app/_ui/format";
import { Icon } from "@/app/_ui/icons";
import { Badge } from "@/app/_ui/vehicle-card";
import { formatDate } from "@/core/time/display-time";
import { listOwnRequests } from "@/modules/customers";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.requests.title };
}

export default async function CustomerRequestsPage() {
  const principal = await requireCustomer();
  const { locale, t } = await getI18n();
  const words = t.requests;
  const requests = await listOwnRequests(principal);

  return (
    <AccountShell space="customer" active="requests" title={words.title} lead={words.lead}>
      {requests.length === 0 ? (
        <div className="card flex flex-col items-center gap-3 p-10 text-center">
          <Icon name="inbox" className="size-8" />
          <p className="font-semibold">{words.empty}</p>
          <Link href="/vehicules" className="btn btn-primary">
            {t.customer.browse}
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {requests.map((request) => (
            <li key={request.reference} className="card flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex min-w-0 flex-col gap-1">
                <Link href={`/compte/demandes/${request.reference}`} className="text-link font-bold">
                  {listingTitle(request.vehicle.currentRevision ?? { brand: null, modelName: null }, t.seller.untitled)}
                  {request.vehicle.currentRevision?.modelYear ? ` · ${request.vehicle.currentRevision.modelYear}` : ""}
                </Link>
                <span className="text-sm text-ink-soft">
                  {words.kinds[request.kind]} · <span className="font-mono">{request.reference}</span> · {formatDate(request.updatedAt, locale)}
                </span>
              </div>
              <span className="flex flex-wrap gap-2">
                {request.quoteWaiting && <Badge tone="orange">{words.quoteWaiting}</Badge>}
                {request.quoteAccepted && <Badge tone="blue">{words.quoteAccepted}</Badge>}
                <Badge tone={request.status === "ANSWERED" ? "blue" : "neutral"}>{words.statuses[request.status]}</Badge>
              </span>
            </li>
          ))}
        </ul>
      )}
    </AccountShell>
  );
}
