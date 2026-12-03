import { type Dictionary, type Locale, fill, pickLabel } from "@/app/_i18n/locale";
import { translateServerMessage } from "@/app/_i18n/server-messages";
import { formatPrice } from "@/app/_ui/format";
import { Badge } from "@/app/_ui/vehicle-card";
import { formatDateTime } from "@/core/time/display-time";
import type { OrderDetail } from "@/modules/sales";

type Order = OrderDetail & { rejections: Record<string, { reason: string | null; createdAt: Date }> };

/**
 * The money of an order, kept apart (lot 15): ordered, received (confirmed
 * payments only), refunded and still to pay; then every payment declared,
 * with its exact state. A declared payment is never shown as received.
 */
export function PaymentSummary({ order, locale, t, team = false }: { order: Order; locale: Locale; t: Dictionary; team?: boolean }) {
  const words = t.payments;
  const money = (amountMinor: bigint) => formatPrice({ amountMinor, currencyCode: order.currencyCode, minorUnitDigits: order.currency.minorUnitDigits }, locale);
  return (
    <div className="flex flex-col gap-5">
      <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
        {[
          [words.ordered, order.totalMinor],
          [words.received, order.receivedMinor],
          ...(order.refundedMinor > 0n ? [[words.refunded, order.refundedMinor] as const] : []),
          [words.due, order.dueMinor],
        ].map(([label, amount]) => (
          <div key={label as string} className="rounded-xl border border-line p-3">
            <dt className="text-ink-soft">{label as string}</dt>
            <dd className="font-display text-lg font-bold">{money(amount as bigint)}</dd>
          </div>
        ))}
      </dl>
      {order.payments.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="font-bold">{words.history}</h3>
          <ul className="flex flex-col gap-2 text-sm">
            {order.payments.map((payment) => {
              const rejection = order.rejections[payment.id];
              return (
                <li key={payment.id} className="flex flex-col gap-1 rounded-xl border border-line p-3">
                  <span className="flex flex-wrap items-center gap-2">
                    <Badge tone={payment.status === "CONFIRMED" ? "blue" : payment.status === "PENDING" ? "orange" : "neutral"}>{words.statuses[payment.status]}</Badge>
                    <span className="font-mono text-xs">{payment.reference}</span>
                    <span>{money(payment.amountMinor)}</span>
                    <span className="text-ink-soft">{pickLabel(payment.paymentMethod.labels, locale)}</span>
                  </span>
                  <span className="text-ink-soft">
                    {words.transaction} <span className="font-mono">{payment.externalReference ?? "—"}</span> · {formatDateTime(payment.createdAt, locale)}
                  </span>
                  {payment.status === "PENDING" && <span>{fill(team ? t.admin.paymentsAdmin.pendingNote : words.pendingNote, { reference: payment.reference })}</span>}
                  {payment.status === "CONFIRMED" && payment.confirmedAt && <span>{fill(words.confirmedNote, { date: formatDateTime(payment.confirmedAt, locale) })}</span>}
                  {payment.status === "REJECTED" && rejection && (
                    <span className="font-semibold">
                      {fill(words.rejectedNote, {
                        reference: payment.reference,
                        date: formatDateTime(rejection.createdAt, locale),
                        reason: translateServerMessage(rejection.reason ?? "", locale),
                      })}
                    </span>
                  )}
                  {payment.proofFileId && (
                    <a href={`/api/files/${payment.proofFileId}`} target="_blank" rel="noopener" className="text-link self-start">
                      {words.proofLink}
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
