import type { Metadata } from "next";
import Link from "next/link";
import { requireAdministrator } from "@/app/_auth/session";
import { getI18n, pickLabel } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";
import { formatPrice } from "@/app/_ui/format";
import { Icon } from "@/app/_ui/icons";
import { Badge } from "@/app/_ui/vehicle-card";
import { formatDateTime } from "@/core/time/display-time";
import type { PaymentStatus } from "@/generated/prisma/client";
import { listPayments } from "@/modules/sales";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.admin.paymentsAdmin.title };
}

const STATUSES: PaymentStatus[] = ["PENDING", "CONFIRMED", "REJECTED"];
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** The reconciliation queue (lot 15): declared payments to check first, then the others. */
export default async function AdminPaymentsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const principal = await requireAdministrator();
  const { locale, t } = await getI18n();
  const words = t.admin.paymentsAdmin;
  const requested = first((await searchParams).etat);
  const status = STATUSES.find((value) => value === requested);
  const payments = await listPayments(principal, { status });

  return (
    <AccountShell space="admin" active="payments" title={words.title} lead={words.lead}>
      <form method="get" action="/admin/paiements" className="card flex flex-wrap items-end gap-3 p-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="etat" className="field-label">
            {words.filterStatus}
          </label>
          <select id="etat" name="etat" defaultValue={status ?? ""} className="field-input">
            <option value="">{words.all}</option>
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {t.payments.statuses[value]}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn btn-secondary">
          {words.filter}
        </button>
      </form>

      <section aria-label={words.title} className="card flex flex-col gap-4 p-5">
        {payments.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line bg-surface-muted p-8 text-center">
            <Icon name="wallet" className="size-8" />
            <p className="font-semibold">{words.empty}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[52rem] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-soft">
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.payment}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.order}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.customer}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.transaction}</th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">{words.columns.amount}</th>
                  <th scope="col" className="py-2 font-semibold">{words.columns.status}</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((payment) => {
                  const customer = payment.order.customerSnapshot as Record<string, unknown>;
                  return (
                    <tr key={payment.reference} className="border-b border-line align-top last:border-b-0">
                      <th scope="row" className="py-3 pr-4 font-normal">
                        <span className="block font-mono font-bold">{payment.reference}</span>
                        <span className="block text-ink-soft">{formatDateTime(payment.createdAt, locale)}</span>
                        <span className="block text-ink-soft">{pickLabel(payment.paymentMethod.labels, locale)}</span>
                      </th>
                      <td className="py-3 pr-4">
                        <Link href={`/admin/commandes/${payment.order.reference}`} className="text-link font-mono">
                          {payment.order.reference}
                        </Link>
                      </td>
                      <td className="py-3 pr-4">{typeof customer.fullName === "string" ? customer.fullName : "—"}</td>
                      <td className="py-3 pr-4 font-mono">{payment.externalReference ?? "—"}</td>
                      <td className="whitespace-nowrap py-3 pr-4 text-right font-semibold">
                        {formatPrice({ amountMinor: payment.amountMinor, currencyCode: payment.currencyCode, minorUnitDigits: payment.order.currency.minorUnitDigits }, locale)}
                      </td>
                      <td className="py-3">
                        <Badge tone={payment.status === "PENDING" ? "orange" : payment.status === "CONFIRMED" ? "blue" : "neutral"}>{t.payments.statuses[payment.status]}</Badge>
                      </td>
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
