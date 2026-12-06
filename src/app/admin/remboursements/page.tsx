import type { Metadata } from "next";
import Link from "next/link";
import { requireAdministrator } from "@/app/_auth/session";
import { RefundStatusBadge } from "@/app/_commerce/claim-view";
import { snapshotText } from "@/app/_commerce/delivery-view";
import { getI18n } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";
import { formatPrice } from "@/app/_ui/format";
import { Icon } from "@/app/_ui/icons";
import { formatDateTime } from "@/core/time/display-time";
import type { RefundStatus } from "@/generated/prisma/client";
import { listRefunds } from "@/modules/aftersales";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.admin.refundsAdmin.title };
}

const STATUSES: RefundStatus[] = ["REQUESTED", "IN_REVIEW", "APPROVED", "EXECUTED", "REJECTED"];
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** The refunds for the team (lot 19), the latest moved first. */
export default async function AdminRefundsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const principal = await requireAdministrator();
  const { locale, t } = await getI18n();
  const words = t.admin.refundsAdmin;
  const requested = first((await searchParams).etat);
  const status = STATUSES.find((value) => value === requested);
  const refunds = await listRefunds(principal, { status });

  return (
    <AccountShell space="admin" active="refunds" title={words.title} lead={words.lead}>
      <form method="get" action="/admin/remboursements" className="card flex flex-wrap items-end gap-3 p-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="etat" className="field-label">
            {words.filterStatus}
          </label>
          <select id="etat" name="etat" defaultValue={status ?? ""} className="field-input">
            <option value="">{words.all}</option>
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {t.refunds.statuses[value]}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn btn-secondary">
          {words.filter}
        </button>
      </form>

      <section aria-label={words.title} className="card flex flex-col gap-4 p-5">
        {refunds.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line bg-surface-muted p-8 text-center">
            <Icon name="wallet" className="size-8" />
            <p className="font-semibold">{words.empty}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[48rem] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-soft">
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.refund}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.order}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.customer}</th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">{words.columns.amount}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.status}</th>
                  <th scope="col" className="py-2 font-semibold">{words.columns.date}</th>
                </tr>
              </thead>
              <tbody>
                {refunds.map((refund) => {
                  const order = refund.payment.order;
                  return (
                    <tr key={refund.reference} className="border-b border-line align-top last:border-b-0">
                      <th scope="row" className="py-3 pr-4 font-normal">
                        <Link href={`/admin/remboursements/${refund.reference}`} className="text-link font-mono font-bold">
                          {refund.reference}
                        </Link>
                        {refund.claim && <span className="block font-mono text-xs text-ink-soft">{refund.claim.reference}</span>}
                      </th>
                      <td className="py-3 pr-4 font-mono">{order.reference}</td>
                      <td className="py-3 pr-4">{snapshotText(order.customerSnapshot, "fullName") ?? "—"}</td>
                      <td className="py-3 pr-4 text-right font-semibold tabular-nums">
                        {formatPrice({ amountMinor: refund.amountMinor, currencyCode: refund.currencyCode, minorUnitDigits: order.currency.minorUnitDigits }, locale)}
                      </td>
                      <td className="py-3 pr-4">
                        <RefundStatusBadge status={refund.status} t={t} team />
                      </td>
                      <td className="py-3">{formatDateTime(refund.createdAt, locale)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AccountShell>
  );
}
