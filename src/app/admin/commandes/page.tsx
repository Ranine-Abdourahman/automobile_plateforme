import type { Metadata } from "next";
import Link from "next/link";
import { requireAdministrator } from "@/app/_auth/session";
import { orderTitle } from "@/app/_commerce/order-view";
import { getI18n } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";
import { formatPrice } from "@/app/_ui/format";
import { Icon } from "@/app/_ui/icons";
import { Badge } from "@/app/_ui/vehicle-card";
import { formatDateTime } from "@/core/time/display-time";
import { listOrders } from "@/modules/sales";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.admin.ordersAdmin.title };
}

/** The orders (lot 14), most recent first, with the end of the hold of those waiting for their payment. */
export default async function AdminOrdersPage() {
  const principal = await requireAdministrator();
  const { locale, t } = await getI18n();
  const words = t.admin.ordersAdmin;
  const orders = await listOrders(principal);

  return (
    <AccountShell space="admin" active="orders" title={words.title} lead={words.lead}>
      <section aria-label={words.title} className="card flex flex-col gap-4 p-5">
        {orders.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line bg-surface-muted p-8 text-center">
            <Icon name="package" className="size-8" />
            <p className="font-semibold">{words.empty}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[48rem] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-soft">
                  <th scope="col" className="py-2 pr-4 font-semibold">{t.orders.columns.reference}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{t.orders.columns.vehicle}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.customer}</th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">{t.orders.columns.total}</th>
                  <th scope="col" className="py-2 font-semibold">{t.orders.columns.status}</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => {
                  const customer = order.customerSnapshot as Record<string, unknown>;
                  return (
                    <tr key={order.reference} className="border-b border-line align-top last:border-b-0">
                      <th scope="row" className="py-3 pr-4 font-normal">
                        <Link href={`/admin/commandes/${order.reference}`} className="text-link font-mono font-bold">
                          {order.reference}
                        </Link>
                        <span className="block text-ink-soft">{formatDateTime(order.createdAt, locale)}</span>
                      </th>
                      <td className="py-3 pr-4">{orderTitle(order, t.seller.untitled)}</td>
                      <td className="py-3 pr-4">{typeof customer.fullName === "string" ? customer.fullName : "—"}</td>
                      <td className="whitespace-nowrap py-3 pr-4 text-right font-semibold">
                        {formatPrice({ amountMinor: order.totalMinor, currencyCode: order.currencyCode, minorUnitDigits: order.currency.minorUnitDigits }, locale)}
                      </td>
                      <td className="py-3">
                        <Badge tone={order.status === "AWAITING_PAYMENT" ? "orange" : order.status === "CANCELLED" ? "neutral" : "blue"}>{t.orders.statuses[order.status]}</Badge>
                        {order.holdUntil && <span className="mt-1 block text-xs text-ink-soft">{formatDateTime(order.holdUntil, locale)}</span>}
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
