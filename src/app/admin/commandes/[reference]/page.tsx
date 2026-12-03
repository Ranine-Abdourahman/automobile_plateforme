import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdministrator } from "@/app/_auth/session";
import { OrderConditions, orderTitle } from "@/app/_commerce/order-view";
import { PaymentSummary } from "@/app/_commerce/payment-view";
import { fill, getI18n } from "@/app/_i18n/locale";
import { translateServerMessage } from "@/app/_i18n/server-messages";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { ActionButton, TextActionForm } from "@/app/_ui/action-button";
import { formatPrice } from "@/app/_ui/format";
import { Badge } from "@/app/_ui/vehicle-card";
import { NotFoundError } from "@/core/errors/app-error";
import { formatDateTime } from "@/core/time/display-time";
import { getOrderForAdmin } from "@/modules/sales";
import { cancelOrderAction, confirmPaymentAction, rejectPaymentAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.admin.ordersAdmin.title };
}

/** One order for the team (lot 14): what it froze, its history, and its cancellation while it waits. */
export default async function AdminOrderPage({ params }: { params: Promise<{ reference: string }> }) {
  const principal = await requireAdministrator();
  const { reference } = await params;
  const { locale, t } = await getI18n();
  let order;
  try {
    order = await getOrderForAdmin(principal, reference);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
  const words = t.admin.ordersAdmin;
  const common = { pending: t.common.pending, cancel: t.form.cancel, errorPrefix: t.common.errorPrefix };
  const cancellable = order.status === "AWAITING_CONFIRMATION" || order.status === "AWAITING_PAYMENT";

  return (
    <AccountShell space="admin" active="orders" title={orderTitle(order, t.seller.untitled)}>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/admin/commandes" className="text-link text-sm">
          {words.back}
        </Link>
        <span className="font-mono text-xs text-ink-soft">{order.reference}</span>
        <Badge tone={order.status === "AWAITING_PAYMENT" ? "orange" : order.status === "CANCELLED" ? "neutral" : "blue"}>{t.orders.statuses[order.status]}</Badge>
        {order.quote?.request && (
          <Link href={`/admin/demandes/${order.quote.request.reference}`} className="text-link text-sm">
            {t.orders.request}
          </Link>
        )}
      </div>
      {order.holdUntil && (
        <p role="note" className="rounded-xl border-2 border-brand-navy bg-brand-orange-tint p-3 text-sm font-semibold">
          {fill(words.holdUntil, { date: formatDateTime(order.holdUntil, locale) })}
        </p>
      )}

      <Panel id="paiement" title={t.admin.paymentsAdmin.sectionTitle}>
        <PaymentSummary order={order} locale={locale} t={t} team />
        {order.livePayment?.status === "PENDING" && (
          <div className="grid gap-6 border-t border-line pt-4 lg:grid-cols-2">
            <ActionButton
              action={confirmPaymentAction.bind(null, order.livePayment.reference, order.reference)}
              label={t.admin.paymentsAdmin.confirm}
              tone="primary"
              confirm={{
                title: t.admin.paymentsAdmin.confirmTitle,
                body: fill(t.admin.paymentsAdmin.confirmBody, {
                  transaction: order.livePayment.externalReference ?? "—",
                  amount: formatPrice({ amountMinor: order.livePayment.amountMinor, currencyCode: order.currencyCode, minorUnitDigits: order.currency.minorUnitDigits }, locale),
                }),
                confirmLabel: t.admin.paymentsAdmin.confirmLabel,
              }}
              words={common}
            />
            <TextActionForm
              action={rejectPaymentAction.bind(null, order.livePayment.reference, order.reference)}
              label={t.admin.paymentsAdmin.rejectLabel}
              submitLabel={t.admin.paymentsAdmin.reject}
              tone="secondary"
              rows={2}
              confirm={{ title: t.admin.paymentsAdmin.rejectConfirmTitle, body: t.admin.paymentsAdmin.rejectConfirmBody, confirmLabel: t.admin.paymentsAdmin.reject }}
              words={common}
            />
          </div>
        )}
      </Panel>

      <Panel id="conditions" title={t.orders.amountsTitle}>
        <OrderConditions order={order} locale={locale} t={t} showSeller customerTitle={words.customerTitle} />
      </Panel>

      <Panel id="historique" title={words.historyTitle}>
        <ol className="flex flex-col gap-2 text-sm">
          {order.history.map((step, index) => (
            <li key={index} className="flex flex-wrap gap-x-3">
              <span className="text-ink-soft">{formatDateTime(step.createdAt, locale)}</span>
              <span className="font-semibold">{t.orders.statuses[step.toStatus as keyof typeof t.orders.statuses] ?? step.toStatus}</span>
              <span>{step.actor?.fullName ?? words.system}</span>
              {step.reason && <span className="w-full whitespace-pre-line text-ink-soft">{translateServerMessage(step.reason, locale)}</span>}
            </li>
          ))}
        </ol>
      </Panel>

      {cancellable && (
        <Panel id="annulation" title={words.cancelTitle}>
          <p className="text-sm text-ink-soft">{words.cancelLead}</p>
          <TextActionForm
            action={cancelOrderAction.bind(null, order.reference)}
            label={words.cancelLabel}
            submitLabel={words.cancel}
            tone="secondary"
            rows={2}
            confirm={{ title: words.cancelConfirmTitle, body: words.cancelConfirmBody, confirmLabel: words.cancelConfirm }}
            words={common}
          />
        </Panel>
      )}
    </AccountShell>
  );
}
