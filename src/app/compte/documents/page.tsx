import type { Metadata } from "next";
import { requireCustomer } from "@/app/_auth/session";
import { DocumentList } from "@/app/_commerce/document-list";
import { getI18n } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";
import { listCustomerDocuments } from "@/modules/documents";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.documents.title };
}

/** The customer's documents (lot 20): quotes, order confirmations, receipts and delivery notes, the latest first. */
export default async function CustomerDocumentsPage() {
  const principal = await requireCustomer();
  const { locale, t } = await getI18n();
  const documents = await listCustomerDocuments(principal);

  return (
    <AccountShell space="customer" active="documents" title={t.documents.title} lead={t.documents.customerLead}>
      <div className="card flex flex-col gap-4 p-5">
        <DocumentList documents={documents} locale={locale} t={t} />
        <p className="text-xs text-ink-soft">{t.documents.notInvoice}</p>
      </div>
    </AccountShell>
  );
}
