import type { Metadata } from "next";
import Link from "next/link";
import { requireAdministrator } from "@/app/_auth/session";
import { PayoutTable } from "@/app/_commerce/payout-view";
import { fill, getI18n } from "@/app/_i18n/locale";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { ActionButton } from "@/app/_ui/action-button";
import { formatPrice } from "@/app/_ui/format";
import { Icon } from "@/app/_ui/icons";
import { Badge } from "@/app/_ui/vehicle-card";
import type { PayoutStatus } from "@/generated/prisma/client";
import { getPayoutsOverview } from "@/modules/finance";
import { preparePayoutAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.admin.payoutsAdmin.title };
}

const STATUSES: PayoutStatus[] = ["ELIGIBLE", "HELD_FOR_REVIEW", "APPROVED", "IN_PROGRESS", "EXECUTED", "FAILED", "NOT_ELIGIBLE"];
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * Payouts for the team (lot 17): each seller's sums by currency and state,
 * a payout prepared from what is payable, and the payouts with their state.
 */
export default async function AdminPayoutsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const principal = await requireAdministrator();
  const { locale, t } = await getI18n();
  const words = t.admin.payoutsAdmin;
  const requested = first((await searchParams).etat);
  const status = STATUSES.find((value) => value === requested);
  const { sellers, payouts } = await getPayoutsOverview(principal, { status });
  const common = { pending: t.common.pending, cancel: t.form.cancel, errorPrefix: t.common.errorPrefix };

  return (
    <AccountShell space="admin" active="payouts" title={words.title} lead={words.lead}>
      <Panel id="sommes" title={words.toPayTitle}>
        {sellers.length === 0 ? (
          <p className="text-sm">{words.toPayEmpty}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[56rem] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-soft">
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.seller}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.currency}</th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">{words.columns.notEligible}</th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">{words.columns.eligible}</th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">{words.columns.inPayout}</th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">{words.columns.paid}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.details}</th>
                  <th scope="col" className="py-2 font-semibold">
                    <span className="sr-only">{words.prepare}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {sellers.map((row) => {
                  const money = (amountMinor: bigint) => formatPrice({ amountMinor, currencyCode: row.currencyCode, minorUnitDigits: row.minorUnitDigits }, locale);
                  return (
                    <tr key={`${row.sellerCompanyId}-${row.currencyCode}`} className="border-b border-line align-top last:border-b-0">
                      <th scope="row" className="py-3 pr-4 font-normal">
                        <Link href={`/admin/commissions/${row.sellerCompanyId}`} className="text-link font-semibold">
                          {row.name}
                        </Link>
                      </th>
                      <td className="py-3 pr-4">{row.currencyCode}</td>
                      <td className="whitespace-nowrap py-3 pr-4 text-right tabular-nums">{money(row.notEligibleMinor)}</td>
                      <td className="whitespace-nowrap py-3 pr-4 text-right font-semibold tabular-nums">{money(row.eligibleMinor)}</td>
                      <td className="whitespace-nowrap py-3 pr-4 text-right tabular-nums">{money(row.inPayoutMinor)}</td>
                      <td className="whitespace-nowrap py-3 pr-4 text-right tabular-nums">{money(row.paidMinor)}</td>
                      <td className="py-3 pr-4">
                        {row.hasValidatedDetails ? (
                          <Badge tone="blue">{words.detailsOk}</Badge>
                        ) : (
                          <Link href={`/admin/vendeurs/${row.sellerCompanyId}`} className="text-link">
                            {words.detailsMissing}
                          </Link>
                        )}
                      </td>
                      <td className="py-3">
                        {row.eligibleMinor > 0n && (
                          <ActionButton
                            action={preparePayoutAction.bind(null, row.sellerCompanyId, row.currencyCode)}
                            label={words.prepare}
                            tone="primary"
                            confirm={{
                              title: words.prepareConfirmTitle,
                              body: fill(words.prepareConfirmBody, { seller: row.name, currency: row.currencyCode, amount: money(row.eligibleMinor) }),
                              confirmLabel: words.prepareLabel,
                            }}
                            words={common}
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <form method="get" action="/admin/reversements" className="card flex flex-wrap items-end gap-3 p-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="etat" className="field-label">
            {words.filterStatus}
          </label>
          <select id="etat" name="etat" defaultValue={status ?? ""} className="field-input">
            <option value="">{words.all}</option>
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {t.payouts.statuses[value]}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn btn-secondary">
          {words.filter}
        </button>
      </form>

      <section aria-label={words.listTitle} className="card flex flex-col gap-4 p-5">
        <h2 className="text-lg font-bold">{words.listTitle}</h2>
        {payouts.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line bg-surface-muted p-8 text-center">
            <Icon name="wallet" className="size-8" />
            <p className="font-semibold">{words.empty}</p>
          </div>
        ) : (
          <PayoutTable payouts={payouts} locale={locale} t={t} hrefOf={(reference) => `/admin/reversements/${reference}`} showSeller />
        )}
      </section>
    </AccountShell>
  );
}
