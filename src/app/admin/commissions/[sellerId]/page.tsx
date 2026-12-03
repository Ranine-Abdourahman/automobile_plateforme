import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdministrator } from "@/app/_auth/session";
import { LedgerLines, LedgerTotals } from "@/app/_commerce/ledger-view";
import { fill, getI18n } from "@/app/_i18n/locale";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { FieldsForm } from "@/app/_ui/fields-form";
import { NotFoundError } from "@/core/errors/app-error";
import { getSellerAccount } from "@/modules/finance";
import { adjustAccountAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.admin.commissionsAdmin.title };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One seller's account for the team (lot 16): totals by currency, lines, and the correction form. */
export default async function AdminSellerAccountPage({ params }: { params: Promise<{ sellerId: string }> }) {
  const principal = await requireAdministrator();
  const { sellerId } = await params;
  if (!UUID.test(sellerId)) notFound();
  const { locale, t } = await getI18n();
  let account;
  try {
    account = await getSellerAccount(principal, sellerId);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
  const words = t.admin.commissionsAdmin;
  const name = account.company.tradeName || account.company.legalName;

  return (
    <AccountShell space="admin" active="commissions" title={fill(words.accountTitle, { name })}>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/admin/commissions" className="text-link text-sm">
          {words.back}
        </Link>
        <Link href={`/admin/vendeurs/${account.company.id}`} className="text-link text-sm">
          {t.admin.nav.sellers}
        </Link>
      </div>

      <Panel id="soldes" title={words.totalsTitle}>
        <LedgerTotals totals={account.totals} locale={locale} t={t} netLabel={words.netOwed} />
      </Panel>

      <Panel id="ecritures" title={words.linesTitle}>
        <LedgerLines lines={account.lines} minorUnitDigits={account.minorUnitDigits} locale={locale} t={t} orderHref={(reference) => `/admin/commandes/${reference}`} showAuthor />
      </Panel>

      <Panel id="correction" title={words.adjustTitle}>
        <p className="text-sm text-ink-soft">{words.adjustLead}</p>
        <FieldsForm
          action={adjustAccountAction.bind(null, account.company.id)}
          fields={[
            { name: "currencyCode", label: words.currency, kind: "select", options: account.activeCurrencies.map((code) => ({ value: code, label: code })) },
            { name: "amount", label: words.amount, hint: words.amountHint, inputMode: "decimal", maxLength: 24 },
            { name: "direction", label: words.direction, kind: "select", options: [{ value: "credit", label: words.credit }, { value: "debit", label: words.debit }] },
            { name: "reason", label: words.reason, kind: "textarea", maxLength: 500, width: "full" },
            { name: "orderReference", label: words.order, hint: words.orderHint, maxLength: 20 },
          ]}
          submitLabel={words.adjust}
          confirm={{ title: words.adjustConfirmTitle, body: words.adjustConfirmBody, confirmLabel: words.adjustConfirmLabel }}
          words={{ pending: t.common.pending, cancel: t.form.cancel, errorPrefix: t.common.errorPrefix }}
        />
      </Panel>
    </AccountShell>
  );
}
