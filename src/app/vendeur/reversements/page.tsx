import type { Metadata } from "next";
import { requireSeller } from "@/app/_auth/session";
import { PayoutLines, PayoutStatement, PayoutTable } from "@/app/_commerce/payout-view";
import { getI18n } from "@/app/_i18n/locale";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { getSellerPayouts } from "@/modules/finance";
import { can } from "@/modules/identity";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.payouts.title };
}

/**
 * The seller's payouts (lot 17): where each sum stands, the lines not yet
 * paid and why, and the payouts with their transfer.
 */
export default async function SellerPayoutsPage() {
  const principal = await requireSeller();
  const { locale, t } = await getI18n();
  const words = t.payouts;
  if (!can.viewSellerResource(principal, principal.sellerCompanyId)) {
    return (
      <AccountShell space="seller" active="payouts" title={words.title}>
        <p className="card p-6 text-sm">{t.seller.listingsDenied}</p>
      </AccountShell>
    );
  }
  const { statement, openLines, payouts, minorUnitDigits } = await getSellerPayouts(principal);

  return (
    <AccountShell space="seller" active="payouts" title={words.title} lead={words.lead}>
      <Panel id="sommes" title={words.statementTitle}>
        <PayoutStatement statement={statement} locale={locale} t={t} />
      </Panel>

      <Panel id="a-reverser" title={words.openTitle}>
        {openLines.length === 0 ? (
          <p className="text-sm">{words.openEmpty}</p>
        ) : (
          <PayoutLines lines={openLines} minorUnitDigits={minorUnitDigits} locale={locale} t={t} orderHref={(reference) => `/vendeur/ventes/${reference}`} />
        )}
      </Panel>

      <Panel id="reversements" title={words.listTitle}>
        {payouts.length === 0 ? (
          <p className="text-sm">{words.empty}</p>
        ) : (
          <PayoutTable payouts={payouts} locale={locale} t={t} hrefOf={(reference) => `/vendeur/reversements/${reference}`} />
        )}
      </Panel>
    </AccountShell>
  );
}
