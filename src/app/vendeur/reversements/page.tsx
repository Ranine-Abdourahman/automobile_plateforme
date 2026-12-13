import type { Metadata } from "next";
import { requireSeller } from "@/app/_auth/session";
import { PayoutLines, PayoutStatement, PayoutTable } from "@/app/_commerce/payout-view";
import { fill, getI18n } from "@/app/_i18n/locale";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { FieldsForm } from "@/app/_ui/fields-form";
import { formatDateTime } from "@/core/time/display-time";
import { getOwnPayoutDetails } from "@/modules/admissions";
import { getSellerPayouts } from "@/modules/finance";
import { can, sellerAccessFor } from "@/modules/identity";
import { requestPayoutDetailsAction } from "./actions";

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
  // Only an active seller may ask for a change (BD-07: a suspended seller reads, and changes nothing).
  const details = sellerAccessFor(principal.companyStatus).sell ? await getOwnPayoutDetails(principal) : null;
  const pd = t.operations.payoutDetails;
  const describe = (row: { accountHolderName: string; institutionName: string; accountIdentifier: string; additionalDetails: string | null }) => (
    <dl className="grid gap-1 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-6">
      <dt className="font-semibold text-ink-soft">{pd.holder}</dt>
      <dd>{row.accountHolderName}</dd>
      <dt className="font-semibold text-ink-soft">{pd.institution}</dt>
      <dd>{row.institutionName}</dd>
      <dt className="font-semibold text-ink-soft">{pd.identifier}</dt>
      <dd className="break-all">{row.accountIdentifier}</dd>
      {row.additionalDetails && (
        <>
          <dt className="font-semibold text-ink-soft">{pd.additional}</dt>
          <dd>{row.additionalDetails}</dd>
        </>
      )}
    </dl>
  );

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

      {details && (
        <Panel id="coordonnees" title={pd.title}>
          <p className="text-sm text-ink-soft">{pd.lead}</p>
          <div className="flex flex-col gap-2 rounded-xl border border-line p-4">
            <h3 className="font-bold">{pd.current}</h3>
            {details.validated ? describe(details.validated) : <p className="text-sm">{pd.none}</p>}
          </div>
          {details.pending && (
            <div className="flex flex-col gap-2 rounded-xl border border-brand-orange bg-brand-orange-tint p-4">
              <h3 className="font-bold">{fill(pd.pending, { date: formatDateTime(details.pending.createdAt, locale) })}</h3>
              {describe(details.pending)}
            </div>
          )}
          <section className="flex flex-col gap-3 border-t border-line pt-4">
            <h3 className="font-bold">{pd.changeTitle}</h3>
            <FieldsForm
              action={requestPayoutDetailsAction}
              fields={[
                { name: "accountHolderName", label: pd.holder, maxLength: 200 },
                { name: "institutionName", label: pd.institution, maxLength: 200 },
                { name: "accountIdentifier", label: pd.identifier, maxLength: 100 },
                { name: "additionalDetails", label: pd.additional, kind: "textarea", maxLength: 500 },
              ]}
              submitLabel={pd.submit}
              confirm={{ title: pd.confirmTitle, body: pd.confirmBody, confirmLabel: pd.submit }}
              words={{ pending: t.common.pending, cancel: t.form.cancel, errorPrefix: t.common.errorPrefix }}
            />
          </section>
        </Panel>
      )}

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
