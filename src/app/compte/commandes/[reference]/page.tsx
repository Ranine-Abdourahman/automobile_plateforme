import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCustomer } from "@/app/_auth/session";
import { OrderConditions, orderTitle } from "@/app/_commerce/order-view";
import { fill, getI18n } from "@/app/_i18n/locale";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { Icon } from "@/app/_ui/icons";
import { Badge } from "@/app/_ui/vehicle-card";
import { NotFoundError } from "@/core/errors/app-error";
import { formatDateTime } from "@/core/time/display-time";
import { getOwnOrder } from "@/modules/sales";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.orders.title };
}

/** One order of the customer (lot 14): its state, the end of the hold, and what it froze. */
export default async function CustomerOrderPage({ params }: { params: Promise<{ reference: string }> }) {
  const principal = await requireCustomer();
  const { reference } = await params;
  const { locale, t } = await getI18n();
  let order;
  try {
    order = await getOwnOrder(principal, reference);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
  const words = t.orders;

  return (
    <AccountShell space="customer" active="orders" title={orderTitle(order, t.seller.untitled)}>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/compte/commandes" className="text-link text-sm">
          {words.back}
        </Link>
        <span className="font-mono text-xs text-ink-soft">{order.reference}</span>
        <Badge tone={order.status === "CANCELLED" ? "neutral" : order.status === "AWAITING_PAYMENT" ? "orange" : "blue"}>{words.statuses[order.status]}</Badge>
        {order.quote?.request && (
          <Link href={`/compte/demandes/${order.quote.request.reference}`} className="text-link text-sm">
            {words.request}
          </Link>
        )}
      </div>

      {order.status === "AWAITING_PAYMENT" && order.holdUntil && (
        <section role="note" className="flex flex-col gap-2 rounded-2xl border-2 border-brand-navy bg-brand-orange-tint p-5 text-sm">
          <p className="flex items-start gap-2 font-semibold">
            <Icon name="calendar" className="mt-0.5 size-4" />
            {fill(words.holdUntil, { date: formatDateTime(order.holdUntil, locale) })}
          </p>
          <p>{words.paymentSoon}</p>
        </section>
      )}

      <Panel id="conditions" title={t.orders.amountsTitle}>
        <OrderConditions order={order} locale={locale} t={t} showSeller customerTitle={t.orders.customerTitle} />
      </Panel>
    </AccountShell>
  );
}
