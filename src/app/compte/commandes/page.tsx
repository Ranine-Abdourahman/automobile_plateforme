import type { Metadata } from "next";
import Link from "next/link";
import { requireCustomer } from "@/app/_auth/session";
import { orderTitle } from "@/app/_commerce/order-view";
import { getI18n } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";
import { formatPrice } from "@/app/_ui/format";
import { Icon } from "@/app/_ui/icons";
import { Badge } from "@/app/_ui/vehicle-card";
import { formatDate } from "@/core/time/display-time";
import { listOwnOrders } from "@/modules/sales";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.orders.title };
}

export default async function CustomerOrdersPage() {
  const principal = await requireCustomer();
  const { locale, t } = await getI18n();
  const words = t.orders;
  const orders = await listOwnOrders(principal);

  return (
    <AccountShell space="customer" active="orders" title={words.title} lead={words.lead}>
      {orders.length === 0 ? (
        <div className="card flex flex-col items-center gap-3 p-10 text-center">
          <Icon name="package" className="size-8" />
          <p className="font-semibold">{words.empty}</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {orders.map((order) => (
            <li key={order.reference} className="card flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex min-w-0 flex-col gap-1">
                <Link href={`/compte/commandes/${order.reference}`} className="text-link font-bold">
                  {orderTitle(order, t.seller.untitled)}
                </Link>
                <span className="text-sm text-ink-soft">
                  <span className="font-mono">{order.reference}</span> · {formatDate(order.createdAt, locale)}
                </span>
              </div>
              <span className="flex flex-wrap items-center gap-3">
                <span className="font-semibold">
                  {formatPrice({ amountMinor: order.totalMinor, currencyCode: order.currencyCode, minorUnitDigits: order.currency.minorUnitDigits }, locale)}
                </span>
                <Badge tone={order.status === "CANCELLED" ? "neutral" : order.status === "AWAITING_PAYMENT" ? "orange" : "blue"}>{words.statuses[order.status]}</Badge>
              </span>
            </li>
          ))}
        </ul>
      )}
    </AccountShell>
  );
}
