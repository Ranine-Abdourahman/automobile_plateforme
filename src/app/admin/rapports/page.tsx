import type { Metadata } from "next";
import { ReportView } from "@/app/_commerce/report-view";
import { requireAdministrator } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.reports.adminTitle };
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** The team's dashboard (lot 22, RAP-01): every seller, or one, over a period. */
export default async function AdminReportsPage({ searchParams }: { searchParams: SearchParams }) {
  const principal = await requireAdministrator();
  const { locale, t } = await getI18n();
  return (
    <AccountShell space="admin" active="reports" title={t.reports.adminTitle} lead={t.reports.adminLead}>
      <ReportView principal={principal} basePath="/admin/rapports" params={await searchParams} locale={locale} t={t} />
    </AccountShell>
  );
}
