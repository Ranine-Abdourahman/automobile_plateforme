import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdministrator } from "@/app/_auth/session";
import { RefundList, moneyOf } from "@/app/_commerce/claim-view";
import { DeliveryStatusBadge } from "@/app/_commerce/delivery-view";
import { DocumentList } from "@/app/_commerce/document-list";
import { OrderConditions, orderTitle } from "@/app/_commerce/order-view";
import { PaymentSummary } from "@/app/_commerce/payment-view";
import { fill, getI18n } from "@/app/_i18n/locale";
import { translateServerMessage } from "@/app/_i18n/server-messages";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { ActionButton, TextActionForm } from "@/app/_ui/action-button";
import { FieldsForm } from "@/app/_ui/fields-form";
import { formatPrice, formatRate } from "@/app/_ui/format";
import { Badge } from "@/app/_ui/vehicle-card";
import { NotFoundError } from "@/core/errors/app-error";
import { formatDateTime } from "@/core/time/display-time";
import { listOrderDocuments } from "@/modules/documents";
import { getOrderCommission } from "@/modules/finance";
import { getOrderForAdmin } from "@/modules/sales";
import { requestRefundAction } from "../../reclamations/actions";
import { cancelOrderAction, confirmPaymentAction, reissueDocumentAction, rejectPaymentAction, releaseVehicleAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.admin.ordersAdmin.title };
}

/**
 * One order for the team (lot 14): what it froze, its history and its
 * cancellation; its payment (lot 15), its delivery (lot 18); its refunds, the
 * cancellation of a paid order and the return of its vehicle to sale (lot 19);
 * its documents, which the team may reissue word for word (lot 20).
 */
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
  const waiting = order.status === "AWAITING_CONFIRMATION" || order.status === "AWAITING_PAYMENT";
  const paidCancellable = order.status === "CONFIRMED" || order.status === "PREPARING" || order.status === "IN_DELIVERY";
  const cancellable = waiting || paidCancellable;
  const confirmed = order.payments.filter((payment) => payment.status === "CONFIRMED");
  const refunds = confirmed.flatMap((payment) => payment.refunds);
  const refundable = confirmed.reduce(
    (sum, payment) => sum + payment.amountMinor - payment.refunds.filter((refund) => refund.status !== "REJECTED").reduce((total, refund) => total + refund.amountMinor, 0n),
    0n,
  );
  const refundWords = t.admin.refundsAdmin;
  const commission = await getOrderCommission(principal, order.id);
  const documents = await listOrderDocuments(principal, order.reference);
  // Only the latest version of a document is reissued: every version carries the same content.
  const sameDocument = (document: (typeof documents)[number]) =>
    [document.type, document.customerId, document.sellerCompanyId, document.quoteVersion?.quote.reference, document.quoteVersion?.versionNumber, document.payment?.reference, document.refund?.reference, document.payout?.reference].join("|");
  const latest = new Set(
    documents.filter((document) => !documents.some((other) => sameDocument(other) === sameDocument(document) && other.version > document.version)).map((document) => document.reference),
  );
  const money = (amountMinor: bigint) => formatPrice({ amountMinor, currencyCode: order.currencyCode, minorUnitDigits: order.currency.minorUnitDigits }, locale);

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

      {confirmed.length > 0 && (
        <Panel id="remboursements" title={words.refundsTitle}>
          {refunds.length > 0 && <RefundList refunds={refunds} money={moneyOf(order, locale)} locale={locale} t={t} team link={(refund) => `/admin/remboursements/${refund}`} />}
          <section className="flex flex-col gap-3 border-t border-line pt-4">
            <h3 className="font-bold">{refundWords.requestTitle}</h3>
            {refundable > 0n ? (
              <>
                <p className="text-sm text-ink-soft">{fill(refundWords.requestLead, { amount: money(refundable) })}</p>
                <FieldsForm
                  action={requestRefundAction.bind(null, order.reference, null, randomUUID())}
                  fields={[
                    { name: "amount", label: refundWords.amount, hint: refundWords.amountHint, inputMode: "decimal", maxLength: 24 },
                    { name: "reason", label: refundWords.reason, kind: "textarea", maxLength: 2000, width: "full" },
                  ]}
                  submitLabel={refundWords.request}
                  confirm={{ title: refundWords.requestConfirmTitle, body: refundWords.requestConfirmBody, confirmLabel: refundWords.request }}
                  words={common}
                />
              </>
            ) : (
              <p className="text-sm">{refundWords.nothingRefundable}</p>
            )}
          </section>
        </Panel>
      )}

      {(order.delivery || order.status === "CONFIRMED") && (
        <Panel id="livraison" title={t.deliveries.panelTitle}>
          {order.delivery ? (
            <div className="flex flex-wrap items-center gap-3">
              <DeliveryStatusBadge status={order.delivery.status} t={t} />
              <Link href={`/admin/livraisons/${order.reference}`} className="text-link text-sm">
                {t.admin.deliveriesAdmin.manage}
              </Link>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm">{t.admin.deliveriesAdmin.notOpen}</span>
              <Link href={`/admin/livraisons/${order.reference}`} className="text-link text-sm">
                {t.admin.deliveriesAdmin.manage}
              </Link>
            </div>
          )}
        </Panel>
      )}

      {commission && (
        <Panel id="commission" title={t.admin.commissionsAdmin.orderPanel}>
          <dl className="grid max-w-xl gap-x-6 gap-y-1 text-sm sm:grid-cols-[1fr_auto]">
            {(
              [
                [t.sales.calc.sale, money(commission.saleMinor)],
                [t.sales.calc.base, money(commission.baseMinor)],
                [t.sales.calc.rate, `${formatRate(commission.rate, locale)} %`],
                [t.sales.calc.commission, money(commission.commissionMinor)],
                [t.admin.commissionsAdmin.netOwed, money(commission.sellerNetMinor)],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="contents">
                <dt>{label}</dt>
                <dd className="text-right font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-ink-soft">{fill(t.sales.calc.frozen, { date: formatDateTime(commission.frozenAt, locale) })}</p>
          <Link href={`/admin/commissions/${order.sellerCompanyId}`} className="text-link self-start text-sm">
            {t.admin.commissionsAdmin.sellerLink}
          </Link>
        </Panel>
      )}

      <Panel id="documents" title={t.documents.orderTitle}>
        <DocumentList
          documents={documents}
          locale={locale}
          t={t}
          team
          reissue={(documentReference) => (latest.has(documentReference) ? reissueDocumentAction.bind(null, order.reference, documentReference) : null)}
        />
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
          <p className="text-sm text-ink-soft">{paidCancellable ? words.cancelPaidLead : words.cancelLead}</p>
          <TextActionForm
            action={cancelOrderAction.bind(null, order.reference)}
            label={words.cancelLabel}
            submitLabel={words.cancel}
            tone="secondary"
            rows={2}
            confirm={{ title: words.cancelConfirmTitle, body: paidCancellable ? words.cancelPaidConfirmBody : words.cancelConfirmBody, confirmLabel: words.cancelConfirm }}
            words={common}
          />
        </Panel>
      )}

      {order.status === "CANCELLED" && order.vehicle.commercialStatus === "SOLD" && (
        <Panel id="remise-en-vente" title={words.releaseTitle}>
          <p className="text-sm text-ink-soft">{words.releaseLead}</p>
          <TextActionForm
            action={releaseVehicleAction.bind(null, order.reference)}
            label={words.releaseLabel}
            submitLabel={words.release}
            tone="secondary"
            rows={2}
            confirm={{ title: words.releaseConfirmTitle, body: words.releaseConfirmBody, confirmLabel: words.release }}
            words={common}
          />
        </Panel>
      )}
    </AccountShell>
  );
}
