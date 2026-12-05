import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCustomer } from "@/app/_auth/session";
import { DeliveryHistory, DeliverySummary } from "@/app/_commerce/delivery-view";
import { OrderConditions, orderTitle } from "@/app/_commerce/order-view";
import { PaymentSummary } from "@/app/_commerce/payment-view";
import { fill, getI18n, pickLabel } from "@/app/_i18n/locale";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { formatPrice } from "@/app/_ui/format";
import { Icon } from "@/app/_ui/icons";
import { Badge } from "@/app/_ui/vehicle-card";
import { NotFoundError } from "@/core/errors/app-error";
import { formatDateTime } from "@/core/time/display-time";
import { getCustomerDelivery, getOwnOrder, listActivePaymentMethods } from "@/modules/sales";
import { declarePaymentAction } from "../../actions";
import { PaymentForm } from "./payment-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.orders.title };
}

/**
 * One order of the customer (lots 14 and 15): its state, the end of the hold,
 * its payment (declared, being checked, received), its delivery (lot 18) and
 * what it froze.
 */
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
  const canDeclare = order.status === "AWAITING_PAYMENT" && !order.livePayment;
  const methods = canDeclare ? await listActivePaymentMethods() : [];
  const delivery = await getCustomerDelivery(principal, order.reference);
  const amount = formatPrice({ amountMinor: order.dueMinor, currencyCode: order.currencyCode, minorUnitDigits: order.currency.minorUnitDigits }, locale);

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
        <p role="note" className="flex items-start gap-2 rounded-2xl border-2 border-brand-navy bg-brand-orange-tint p-4 text-sm font-semibold">
          <Icon name="calendar" className="mt-0.5 size-4" />
          {fill(words.holdUntil, { date: formatDateTime(order.holdUntil, locale) })}
        </p>
      )}

      <Panel id="paiement" title={t.payments.title}>
        <PaymentSummary order={order} locale={locale} t={t} />
        {canDeclare && (
          <section className="flex flex-col gap-3 border-t border-line pt-4">
            <h3 className="font-bold">{t.payments.howTitle}</h3>
            {methods.length === 0 ? (
              <p className="text-sm font-semibold">{t.payments.noMethod}</p>
            ) : (
              <>
                <p className="text-sm">{fill(t.payments.howLead, { amount })}</p>
                <PaymentForm
                  action={declarePaymentAction.bind(null, order.reference)}
                  methods={methods.map((method) => ({
                    code: method.code,
                    label: pickLabel(method.labels, locale, method.code),
                    instructions: method.instructions ? pickLabel(method.instructions, locale) || null : null,
                  }))}
                  words={{
                    method: t.payments.method,
                    externalReference: t.payments.externalReference,
                    externalReferenceHint: t.payments.externalReferenceHint,
                    proof: t.payments.proof,
                    proofHint: t.payments.proofHint,
                    noInstructions: t.payments.noInstructions,
                    declare: t.payments.declare,
                    pending: t.common.pending,
                    errorPrefix: t.common.errorPrefix,
                  }}
                />
              </>
            )}
          </section>
        )}
      </Panel>

      {order.status !== "CANCELLED" && order.status !== "AWAITING_CONFIRMATION" && order.status !== "AWAITING_PAYMENT" && (
        <Panel id="livraison" title={t.deliveries.panelTitle}>
          {delivery ? (
            <>
              <DeliverySummary delivery={delivery} locale={locale} t={t} />
              {delivery.events.length > 0 && (
                <section className="flex flex-col gap-3 border-t border-line pt-4">
                  <h3 className="font-bold">{t.deliveries.historyTitle}</h3>
                  <DeliveryHistory events={delivery.events} locale={locale} t={t} />
                </section>
              )}
            </>
          ) : (
            <p className="text-sm">{t.deliveries.notOpen}</p>
          )}
        </Panel>
      )}

      <Panel id="conditions" title={t.orders.amountsTitle}>
        <OrderConditions order={order} locale={locale} t={t} showSeller customerTitle={t.orders.customerTitle} />
      </Panel>
    </AccountShell>
  );
}
