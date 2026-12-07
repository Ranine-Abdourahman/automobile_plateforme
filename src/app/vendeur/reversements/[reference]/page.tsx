import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSeller } from "@/app/_auth/session";
import { DocumentList } from "@/app/_commerce/document-list";
import { PayoutHistory, PayoutLines, PayoutStatusBadge, PayoutSummary } from "@/app/_commerce/payout-view";
import { fill, getI18n } from "@/app/_i18n/locale";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { formatPrice } from "@/app/_ui/format";
import { NotFoundError } from "@/core/errors/app-error";
import { listPayoutDocuments } from "@/modules/documents";
import { getPayout } from "@/modules/finance";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.payouts.title };
}

/** One payout of the seller (lot 17): amount, destination, transfer and proof, lines and history; its statement (lot 20). */
export default async function SellerPayoutPage({ params }: { params: Promise<{ reference: string }> }) {
  const principal = await requireSeller();
  const { reference } = await params;
  const { locale, t } = await getI18n();
  let payout;
  try {
    payout = await getPayout(principal, reference);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
  const words = t.payouts;
  const statements = payout.status === "EXECUTED" ? await listPayoutDocuments(principal, payout.reference) : [];
  const money = (amountMinor: bigint) => formatPrice({ amountMinor, currencyCode: payout.currencyCode, minorUnitDigits: payout.currency.minorUnitDigits }, locale);

  return (
    <AccountShell space="seller" active="payouts" title={fill(words.payoutTitle, { reference: payout.reference })}>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/vendeur/reversements" className="text-link text-sm">
          {words.back}
        </Link>
        <PayoutStatusBadge status={payout.status} t={t} />
      </div>
      {(payout.status === "FAILED" || payout.status === "NOT_ELIGIBLE") && (
        <p role="note" className="rounded-xl border-2 border-brand-navy bg-brand-orange-tint p-3 text-sm font-semibold">
          {words.releasedNote}
        </p>
      )}

      <Panel id="resume" title={words.summaryTitle}>
        <PayoutSummary payout={payout} money={money} locale={locale} t={t} />
      </Panel>

      {payout.status === "EXECUTED" && (
        <Panel id="releve" title={t.documents.statementTitle}>
          <DocumentList documents={statements} locale={locale} t={t} />
          {statements.length === 0 && <p className="text-xs text-ink-soft">{t.documents.pending}</p>}
        </Panel>
      )}

      <Panel id="ecritures" title={words.linesTitle}>
        <PayoutLines lines={payout.lines} minorUnitDigits={payout.currency.minorUnitDigits} locale={locale} t={t} orderHref={(order) => `/vendeur/ventes/${order}`} />
      </Panel>

      <Panel id="historique" title={words.historyTitle}>
        <PayoutHistory history={payout.history} locale={locale} t={t} showReasons={false} />
      </Panel>
    </AccountShell>
  );
}
