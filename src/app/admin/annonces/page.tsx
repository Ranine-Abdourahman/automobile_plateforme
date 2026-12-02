import type { Metadata } from "next";
import Link from "next/link";
import { requireAdministrator } from "@/app/_auth/session";
import { getI18n, pickLabel } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";
import { listingTitle } from "@/app/_ui/format";
import { Icon } from "@/app/_ui/icons";
import { Badge } from "@/app/_ui/vehicle-card";
import { formatDateTime } from "@/core/time/display-time";
import { listModerationQueue } from "@/modules/catalog";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.admin.moderation.title };
}

/** The listings waiting for examination, oldest first (lot 11, decision PR-02: everything is examined). */
export default async function ModerationQueuePage() {
  const principal = await requireAdministrator();
  const { locale, t } = await getI18n();
  const words = t.admin.moderation;
  const queue = await listModerationQueue(principal);

  return (
    <AccountShell space="admin" active="listings" title={words.title} lead={words.lead}>
      <section aria-label={words.title} className="card flex flex-col gap-4 p-5">
        {queue.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line bg-surface-muted p-8 text-center">
            <Icon name="inbox" className="size-8" />
            <p className="font-semibold">{words.empty}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-soft">
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.vehicle}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.seller}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.kind}</th>
                  <th scope="col" className="py-2 font-semibold">{words.columns.submitted}</th>
                </tr>
              </thead>
              <tbody>
                {queue.map((item) => (
                  <tr key={item.id} className="border-b border-line last:border-b-0">
                    <th scope="row" className="py-3 pr-4 font-normal">
                      <Link href={`/admin/annonces/${item.id}`} className="text-link font-bold">
                        {listingTitle(item, pickLabel(item.vehicle.category.labels, locale))}
                        {item.modelYear ? ` · ${item.modelYear}` : ""}
                      </Link>
                      <span className="block font-mono text-xs text-ink-soft">{item.vehicle.reference}</span>
                    </th>
                    <td className="py-3 pr-4">{item.vehicle.sellerCompany.tradeName?.trim() || item.vehicle.sellerCompany.legalName}</td>
                    <td className="py-3 pr-4">
                      <span className="flex flex-wrap gap-1.5">
                        <Badge tone={item.isChange ? "neutral" : "blue"}>{item.isChange ? words.kindChange : words.kindNew}</Badge>
                        {item.sharedIdentifier && (
                          <Badge tone="orange">
                            <Icon name="alert" className="size-3.5" />
                            {words.sharedIdentifier}
                          </Badge>
                        )}
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-3">{item.submittedAt ? formatDateTime(item.submittedAt, locale) : t.space.emptyValue}</td>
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
