import type { ReactNode } from "react";
import { type Dictionary, type Locale, fill } from "@/app/_i18n/locale";
import { formatPrice } from "@/app/_ui/format";
import { Badge } from "@/app/_ui/vehicle-card";
import { formatDate, formatDateTime } from "@/core/time/display-time";
import type { RequestDetail } from "@/modules/customers";

type Version = NonNullable<RequestDetail["quote"]>["versions"][number];
type Message = RequestDetail["messages"][number];

const money = (amountMinor: bigint, version: { currencyCode: string; currency: { minorUnitDigits: number } }, locale: Locale) =>
  formatPrice({ amountMinor, currencyCode: version.currencyCode, minorUnitDigits: version.currency.minorUnitDigits }, locale);

/**
 * One version of a quote, as the customer and the team read it (CLI-07):
 * every component, the fees still to be confirmed, and a total only when
 * every fee is known. `actions` holds what may be done with it.
 */
export function QuoteVersionView({ version, locale, t, actions }: { version: Version; locale: Locale; t: Dictionary; actions?: ReactNode }) {
  const words = t.quotes;
  const status = version.expired ? "EXPIRED" : version.status;
  const live = status === "SENT";
  return (
    <article className={`flex flex-col gap-4 rounded-2xl border p-5 ${live ? "border-brand-blue bg-surface" : "border-line bg-surface-muted"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">{fill(words.version, { n: version.versionNumber })}</h3>
        <Badge tone={live ? "orange" : status === "ACCEPTED" ? "blue" : "neutral"}>{words.statuses[status]}</Badge>
      </div>
      <dl className="flex flex-col gap-2 text-sm">
        <div className="flex justify-between gap-4">
          <dt>{words.vehiclePrice}</dt>
          <dd className="font-semibold">{money(version.vehiclePriceAmountMinor, version, locale)}</dd>
        </div>
        {version.discountAmountMinor > 0n && (
          <div className="flex justify-between gap-4">
            <dt>{words.discount}</dt>
            <dd className="font-semibold">− {money(version.discountAmountMinor, version, locale)}</dd>
          </div>
        )}
        {version.fees.map((fee, index) => (
          <div key={`${fee.label}-${index}`} className="flex justify-between gap-4">
            <dt>{fee.label}</dt>
            <dd className="font-semibold">{fee.amountMinor === null ? <span className="italic">{words.toConfirm}</span> : money(fee.amountMinor, version, locale)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 border-t border-line pt-2 text-base">
          <dt className="font-bold">{words.total}</dt>
          <dd className="font-display font-bold">
            {version.totals.totalMinor === null ? "—" : money(version.totals.totalMinor, version, locale)}
          </dd>
        </div>
      </dl>
      {version.totals.totalMinor === null && (
        <p className="text-sm font-semibold">{fill(words.noTotal, { fees: version.totals.pendingFees.join(", ") })}</p>
      )}
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-ink-soft">{words.paymentTerms}</dt>
          <dd className="whitespace-pre-line">{version.paymentTerms}</dd>
        </div>
        <div>
          <dt className="text-ink-soft">{words.deliveryTerms}</dt>
          <dd className="whitespace-pre-line">{version.deliveryTerms}</dd>
        </div>
      </dl>
      {version.validUntil && <p className="text-sm text-ink-soft">{fill(words.validUntil, { date: formatDate(version.validUntil, locale) })}</p>}
      {actions}
    </article>
  );
}

/** The exchanges of a request, in order; a message about a version says which one. */
export function Thread({ messages, versions, labels, locale, t }: { messages: Message[]; versions: Version[]; labels: { customer: string; team: string }; locale: Locale; t: Dictionary }) {
  return (
    <ol className="flex flex-col gap-3">
      {messages.map((message) => {
        const about = versions.find((version) => version.id === message.quoteVersionId);
        return (
          <li key={message.id} className={`flex flex-col gap-1 rounded-2xl p-4 text-sm ${message.fromCustomer ? "bg-surface-muted" : "border border-brand-blue/40 bg-brand-blue-tint"}`}>
            <p className="flex flex-wrap gap-x-2 text-xs text-ink-soft">
              <span className="font-bold text-ink">{message.fromCustomer ? labels.customer : labels.team}</span>
              <span>{formatDateTime(message.createdAt, locale)}</span>
              {about && <span>· {fill(t.quotes.version, { n: about.versionNumber })}</span>}
            </p>
            <p className="whitespace-pre-line">{message.body}</p>
          </li>
        );
      })}
    </ol>
  );
}
