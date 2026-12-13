import type { Metadata } from "next";
import Link from "next/link";
import { requireAdministrator } from "@/app/_auth/session";
import { fill, getI18n } from "@/app/_i18n/locale";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { FieldsForm } from "@/app/_ui/fields-form";
import { formatPrice, formatRate } from "@/app/_ui/format";
import { Icon } from "@/app/_ui/icons";
import { formatDate, formatDateTime } from "@/core/time/display-time";
import { getCommissionRules, getFinanceOverview } from "@/modules/finance";
import { recordRateAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.admin.commissionsAdmin.title };
}

/**
 * Commissions for the team (lot 16): the platform rate and its history, what
 * customers paid and how it splits, and each seller's account by currency.
 */
export default async function AdminCommissionsPage() {
  const principal = await requireAdministrator();
  const { locale, t } = await getI18n();
  const words = t.admin.commissionsAdmin;
  const [rules, overview] = await Promise.all([getCommissionRules(principal), getFinanceOverview(principal)]);
  const amount = (amountMinor: bigint, currencyCode: string, minorUnitDigits: number) => formatPrice({ amountMinor, currencyCode, minorUnitDigits }, locale);
  const ruleLine = (rule: (typeof rules.past)[number]) =>
    fill(words.ruleLine, { rate: formatRate(rule.rate, locale), date: formatDateTime(rule.effectiveFrom, locale), author: rule.createdBy.fullName });

  return (
    <AccountShell space="admin" active="commissions" title={words.title} lead={words.lead}>
      <Panel id="taux" title={words.rateTitle}>
        <p role="note" className={`rounded-xl border-2 p-3 text-sm font-semibold ${rules.current ? "border-line" : "border-brand-navy bg-brand-orange-tint"}`}>
          {rules.current ? fill(words.current, { rate: formatRate(rules.current.rate, locale), date: formatDate(rules.current.effectiveFrom, locale) }) : words.none}
        </p>
        <p className="text-sm text-ink-soft">{words.terms}</p>
        {rules.upcoming.length > 0 && (
          <div className="flex flex-col gap-1">
            <h3 className="font-bold">{words.upcoming}</h3>
            <ul className="list-inside list-disc text-sm">
              {rules.upcoming.map((rule) => (
                <li key={rule.id}>{ruleLine(rule)}</li>
              ))}
            </ul>
          </div>
        )}
        {rules.past.length > 0 && (
          <div className="flex flex-col gap-1">
            <h3 className="font-bold">{words.history}</h3>
            <ul className="list-inside list-disc text-sm text-ink-soft">
              {rules.past.map((rule) => (
                <li key={rule.id}>{ruleLine(rule)}</li>
              ))}
            </ul>
          </div>
        )}
        <section className="flex flex-col gap-3 border-t border-line pt-4">
          <h3 className="font-bold">{words.formTitle}</h3>
          <FieldsForm
            action={recordRateAction}
            fields={[
              { name: "ratePercent", label: words.rate, hint: words.rateHint, inputMode: "decimal", maxLength: 12 },
              { name: "effectiveFrom", label: words.from, hint: words.fromHint, kind: "date" },
              { name: "reason", label: t.operations.reason, hint: t.operations.reasonHint, kind: "textarea", maxLength: 2000 },
            ]}
            submitLabel={words.save}
            confirm={{ title: words.confirmTitle, body: words.confirmBody, confirmLabel: words.confirmLabel }}
            words={{ pending: t.common.pending, cancel: t.form.cancel, errorPrefix: t.common.errorPrefix }}
          />
        </section>
      </Panel>

      <Panel id="encaissements" title={words.platformTitle}>
        {overview.currencies.length === 0 ? (
          <p className="text-sm">{words.platformEmpty}</p>
        ) : (
          overview.currencies.map((row) => (
            <div key={row.currencyCode} className="flex flex-col gap-2">
              <h3 className="font-bold">{row.currencyCode}</h3>
              <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[1fr_auto]">
                {(
                  [
                    [words.platform.received, row.receivedMinor],
                    [words.platform.sales, row.saleMinor],
                    [words.platform.fees, row.feesMinor],
                    [words.platform.commission, row.commissionMinor],
                    [words.platform.revenue, row.platformRevenueMinor],
                    [words.platform.owed, row.netMinor],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt>{label}</dt>
                    <dd className="text-right font-semibold tabular-nums">{amount(value, row.currencyCode, row.minorUnitDigits)}</dd>
                  </div>
                ))}
              </dl>
              {row.unreconciledMinor === 0n ? (
                <p className="flex items-center gap-1.5 text-sm text-ink-soft">
                  <Icon name="check" className="size-4" />
                  {words.reconciled}
                </p>
              ) : (
                <p role="note" className="rounded-xl border-2 border-brand-navy bg-brand-orange-tint p-3 text-sm">
                  <span className="font-semibold">
                    {words.platform.unreconciled} : {amount(row.unreconciledMinor, row.currencyCode, row.minorUnitDigits)}.
                  </span>{" "}
                  {words.unreconciledNote}
                </p>
              )}
            </div>
          ))
        )}
      </Panel>

      <Panel id="vendeurs" title={words.sellersTitle}>
        {overview.sellers.length === 0 ? (
          <p className="text-sm">{words.sellersEmpty}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[48rem] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-soft">
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.seller}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.currency}</th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">{words.columns.sales}</th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">{words.columns.commission}</th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">{words.columns.adjustments}</th>
                  <th scope="col" className="py-2 text-right font-semibold">{words.columns.net}</th>
                </tr>
              </thead>
              <tbody>
                {overview.sellers.map((row) => (
                  <tr key={`${row.sellerCompanyId}-${row.currencyCode}`} className="border-b border-line last:border-b-0">
                    <th scope="row" className="py-3 pr-4 font-normal">
                      <Link href={`/admin/commissions/${row.sellerCompanyId}`} className="text-link font-semibold">
                        {row.name}
                      </Link>
                    </th>
                    <td className="py-3 pr-4">{row.currencyCode}</td>
                    <td className="whitespace-nowrap py-3 pr-4 text-right tabular-nums">{amount(row.saleMinor, row.currencyCode, row.minorUnitDigits)}</td>
                    <td className="whitespace-nowrap py-3 pr-4 text-right tabular-nums">{amount(row.commissionMinor, row.currencyCode, row.minorUnitDigits)}</td>
                    <td className="whitespace-nowrap py-3 pr-4 text-right tabular-nums">
                      {amount(row.adjustmentMinor - row.refundMinor, row.currencyCode, row.minorUnitDigits)}
                    </td>
                    <td className="whitespace-nowrap py-3 text-right font-semibold tabular-nums">{amount(row.netMinor, row.currencyCode, row.minorUnitDigits)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </AccountShell>
  );
}
