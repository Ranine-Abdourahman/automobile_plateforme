import type { Metadata } from "next";
import { requireSeller } from "@/app/_auth/session";
import { DocumentList } from "@/app/_commerce/document-list";
import { getI18n } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";
import { listSellerDocuments } from "@/modules/documents";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.documents.title };
}

/** The seller's documents (lot 20): one statement per executed payout, the latest first. Never a customer's document. */
export default async function SellerDocumentsPage() {
  const principal = await requireSeller();
  const { locale, t } = await getI18n();
  const documents = await listSellerDocuments(principal);

  return (
    <AccountShell space="seller" active="documents" title={t.documents.title} lead={t.documents.sellerLead}>
      <div className="card flex flex-col gap-4 p-5">
        <DocumentList documents={documents} locale={locale} t={t} />
        <p className="text-xs text-ink-soft">{t.documents.notInvoice}</p>
      </div>
    </AccountShell>
  );
}
