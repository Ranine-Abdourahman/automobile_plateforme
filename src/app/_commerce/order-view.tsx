import { type Dictionary, type Locale, fill, pickLabel } from "@/app/_i18n/locale";
import { formatLocation, formatPrice, listingTitle } from "@/app/_ui/format";
import { formatDateTime } from "@/core/time/display-time";
import type { OrderDetail } from "@/modules/sales";

type Snapshot = Record<string, unknown>;
const textOf = (snapshot: Snapshot, key: string): string | null => {
  const value = snapshot[key];
  return typeof value === "string" && value.trim() ? value : null;
};

export function orderTitle(order: OrderDetail, fallback: string): string {
  const vehicle = order.vehicleSnapshot as Snapshot;
  return listingTitle({ brand: textOf(vehicle, "brand"), modelName: textOf(vehicle, "modelName") }, fallback);
}

/**
 * What an order froze when it was placed (COM-02): the amounts, the vehicle,
 * the seller, the customer's details and the accepted terms. It reads the
 * snapshots of the order, never the catalogue or the profile of today.
 */
export function OrderConditions({ order, locale, t, showSeller, customerTitle }: { order: OrderDetail; locale: Locale; t: Dictionary; showSeller: boolean; customerTitle: string }) {
  const words = t.orders;
  const money = (amountMinor: bigint) => formatPrice({ amountMinor, currencyCode: order.currencyCode, minorUnitDigits: order.currency.minorUnitDigits }, locale);
  const vehicle = order.vehicleSnapshot as Snapshot;
  const seller = order.sellerSnapshot as Snapshot;
  const customer = order.customerSnapshot as Snapshot;
  const terms = order.termsSnapshot as Snapshot;
  const category = vehicle.category as { labels?: unknown } | undefined;
  const lines = (values: (string | null)[]) => values.filter(Boolean).join("\n");

  return (
    <div className="flex flex-col gap-6">
      <dl className="flex flex-col gap-2 text-sm">
        <div className="flex justify-between gap-4">
          <dt>{t.quotes.vehiclePrice}</dt>
          <dd className="font-semibold">{money(order.vehiclePriceAmountMinor)}</dd>
        </div>
        {order.discountAmountMinor > 0n && (
          <div className="flex justify-between gap-4">
            <dt>{t.quotes.discount}</dt>
            <dd className="font-semibold">− {money(order.discountAmountMinor)}</dd>
          </div>
        )}
        {order.fees.map((fee, index) => (
          <div key={`${fee.label}-${index}`} className="flex justify-between gap-4">
            <dt>{fee.label}</dt>
            <dd className="font-semibold">{money(fee.amountMinor)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 border-t border-line pt-2 text-base">
          <dt className="font-bold">{t.quotes.total}</dt>
          <dd className="font-display font-bold">{money(order.totalMinor)}</dd>
        </div>
      </dl>

      <div className="grid gap-5 text-sm sm:grid-cols-2">
        <section className="flex flex-col gap-1">
          <h3 className="font-bold">{words.vehicleTitle}</h3>
          <p>{orderTitle(order, t.seller.untitled)}</p>
          <p className="text-ink-soft">
            {[category ? pickLabel(category.labels, locale) : null, vehicle.modelYear ? String(vehicle.modelYear) : null, formatLocation(textOf(vehicle, "locationCity"), textOf(vehicle, "locationCountryCode"), locale)]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p className="font-mono text-xs">{textOf(vehicle, "reference")}</p>
        </section>
        {showSeller && (
          <section className="flex flex-col gap-1">
            <h3 className="font-bold">{words.sellerTitle}</h3>
            <p className="whitespace-pre-line">{lines([textOf(seller, "tradeName") ?? textOf(seller, "legalName"), textOf(seller, "city")])}</p>
          </section>
        )}
        <section className="flex flex-col gap-1">
          <h3 className="font-bold">{customerTitle}</h3>
          <p className="whitespace-pre-line">
            {lines([textOf(customer, "fullName"), textOf(customer, "email"), textOf(customer, "phone"), textOf(customer, "billingAddress"), textOf(customer, "billingCity")])}
          </p>
        </section>
      </div>

      <section className="flex flex-col gap-3 text-sm">
        <h3 className="font-bold">{fill(words.conditionsTitle, { date: formatDateTime(order.termsAcceptedAt, locale) })}</h3>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-ink-soft">{t.quotes.paymentTerms}</dt>
            <dd className="whitespace-pre-line">{textOf(terms, "paymentTerms")}</dd>
          </div>
          <div>
            <dt className="text-ink-soft">{t.quotes.deliveryTerms}</dt>
            <dd className="whitespace-pre-line">{textOf(terms, "deliveryTerms")}</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
