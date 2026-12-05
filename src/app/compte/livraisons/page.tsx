import type { Metadata } from "next";
import Link from "next/link";
import { requireCustomer } from "@/app/_auth/session";
import { DeliveryStatusBadge } from "@/app/_commerce/delivery-view";
import { orderTitle } from "@/app/_commerce/order-view";
import { getI18n } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";
import { Icon } from "@/app/_ui/icons";
import { formatDateTime } from "@/core/time/display-time";
import { listOwnOrders } from "@/modules/sales";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.deliveries.title };
}

/** The deliveries of the customer's orders (lot 18), with their step and their estimate or appointment. */
export default async function CustomerDeliveriesPage() {
  const principal = await requireCustomer();
  const { locale, t } = await getI18n();
  const words = t.deliveries;
  const orders = (await listOwnOrders(principal)).filter((order) => order.delivery);

  return (
    <AccountShell space="customer" active="deliveries" title={words.title} lead={words.lead}>
      {orders.length === 0 ? (
        <div className="card flex flex-col items-center gap-3 p-10 text-center">
          <Icon name="truck" className="size-8" />
          <p className="font-semibold">{words.listEmpty}</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {orders.map((order) => {
            const delivery = order.delivery;
            if (!delivery) return null;
            const line = delivery.deliveredAt
              ? `${words.deliveredAt} : ${formatDateTime(delivery.deliveredAt, locale)}`
              : delivery.scheduledDeliveryAt
                ? `${words.appointment} : ${formatDateTime(delivery.scheduledDeliveryAt, locale)}`
                : delivery.estimatedDeliveryAt
                  ? `${words.estimate} : ${formatDateTime(delivery.estimatedDeliveryAt, locale)}`
                  : null;
            return (
              <li key={order.reference} className="card flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="flex min-w-0 flex-col gap-1">
                  <Link href={`/compte/commandes/${order.reference}#livraison`} className="text-link font-bold">
                    {orderTitle(order, t.seller.untitled)}
                  </Link>
                  <span className="text-sm text-ink-soft">
                    <span className="font-mono">{order.reference}</span>
                    {line && ` · ${line}`}
                  </span>
                </div>
                <DeliveryStatusBadge status={delivery.status} t={t} />
              </li>
            );
          })}
        </ul>
      )}
    </AccountShell>
  );
}
