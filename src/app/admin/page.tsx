import type { Metadata } from "next";
import Link from "next/link";
import { requireAdministrator } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { AccountShell, Panel, StatCard } from "@/app/_ui/account-shell";
import { Badge } from "@/app/_ui/vehicle-card";
import { formatDate } from "@/core/time/display-time";
import { getAdmissionCounts, listRecentApplications } from "@/modules/admissions";
import { getListingCounts } from "@/modules/catalog";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.admin.title };
}

export default async function AdminHomePage() {
  // Nothing is read before the administrator and the second factor are checked.
  await requireAdministrator();
  const { locale, t } = await getI18n();
  const [admissions, listings, applications] = await Promise.all([getAdmissionCounts(), getListingCounts(), listRecentApplications(5)]);
  const cards = t.admin.cards;

  return (
    <AccountShell space="admin" active="overview" title={t.admin.title} lead={t.admin.lead}>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-5">
        <StatCard label={cards.applications} value={admissions.applicationsToReview} icon="inbox" />
        <StatCard label={cards.sellersPending} value={admissions.sellersPending} icon="building" />
        <StatCard label={cards.sellersActive} value={admissions.sellersActive} icon="shield" />
        <StatCard label={cards.listingsReview} value={listings.inReview} icon="list" />
        <StatCard label={cards.listingsPublished} value={listings.published} icon="car" />
      </div>

      <Panel id="candidatures" title={t.admin.recentApplications}>
        {applications.length === 0 ? (
          <p className="text-ink-soft">{t.admin.noApplications}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[30rem] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-soft">
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    {t.admin.table.company}
                  </th>
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    {t.admin.table.status}
                  </th>
                  <th scope="col" className="py-2 font-semibold">
                    {t.admin.table.received}
                  </th>
                </tr>
              </thead>
              <tbody>
                {applications.map((application) => (
                  <tr key={application.id} className="border-b border-line last:border-b-0">
                    <th scope="row" className="py-3 pr-4 font-bold">
                      <Link href={`/admin/candidatures/${application.id}`} className="text-link">
                        {application.companyName}
                      </Link>
                    </th>
                    <td className="py-3 pr-4">
                      <Badge tone={application.status === "RECEIVED" ? "orange" : "neutral"}>{t.admin.applicationStatus[application.status]}</Badge>
                    </td>
                    <td className="whitespace-nowrap py-3">{formatDate(application.createdAt, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Link href="/admin/candidatures" className="text-link self-start text-sm">
          {t.admin.seeAllApplications}
        </Link>
      </Panel>

      <Panel id="files" title={t.admin.queuesTitle}>
        <p className="max-w-prose text-sm leading-relaxed text-ink-soft">{t.admin.queuesBody}</p>
      </Panel>
    </AccountShell>
  );
}
