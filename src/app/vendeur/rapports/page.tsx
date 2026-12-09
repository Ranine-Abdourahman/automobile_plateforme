import type { Metadata } from "next";
import { ReportView } from "@/app/_commerce/report-view";
import { requireSeller } from "@/app/_auth/session";
import { getI18n } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";
import { sellerAccessFor } from "@/modules/identity";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.reports.sellerTitle };
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** The seller's dashboard (lot 22, RAP-02): their own company only, whatever the address says. */
export default async function SellerReportsPage({ searchParams }: { searchParams: SearchParams }) {
  const principal = await requireSeller();
  const { locale, t } = await getI18n();
  return (
    <AccountShell space="seller" active="reports" title={t.reports.sellerTitle} lead={t.reports.sellerLead}>
      {sellerAccessFor(principal.companyStatus).viewOperations ? (
        <ReportView principal={principal} basePath="/vendeur/rapports" params={await searchParams} locale={locale} t={t} />
      ) : (
        <p className="card p-6 text-ink-soft">{t.reports.sellerDenied}</p>
      )}
    </AccountShell>
  );
}
