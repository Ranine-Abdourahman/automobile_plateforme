import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSeller } from "@/app/_auth/session";
import { DeliveryHistory, DeliveryStatusBadge } from "@/app/_commerce/delivery-view";
import { LedgerLines } from "@/app/_commerce/ledger-view";
import { fill, getI18n } from "@/app/_i18n/locale";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { FieldsForm } from "@/app/_ui/fields-form";
import { formatPrice, formatRate, listingTitle } from "@/app/_ui/format";
import { Badge } from "@/app/_ui/vehicle-card";
import { NotFoundError } from "@/core/errors/app-error";
import { formatDate, formatDateTime } from "@/core/time/display-time";
import { getSellerSale } from "@/modules/finance";
import { getSellerDelivery } from "@/modules/sales";
import { confirmReadyAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.sales.title };
}

/**
 * One sale of the seller (lot 16): the price, the discount, the base, the
 * rate applied, the commission withheld and the net, as frozen when the
 * payment was confirmed; the collection and delivery (lot 18), where the
 * seller confirms the vehicle is available; then the lines of the account.
 */
export default async function SellerSalePage({ params }: { params: Promise<{ reference: string }> }) {
  const principal = await requireSeller();
  const { reference } = await params;
  const { locale, t } = await getI18n();
  let sale;
  try {
    sale = await getSellerSale(principal, reference);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
  const words = t.sales;
  const delivery = await getSellerDelivery(principal, sale.reference);
  const d = t.deliveries;
  const common = { pending: t.common.pending, cancel: t.form.cancel, errorPrefix: t.common.errorPrefix };
  const money = (amountMinor: bigint) => formatPrice({ amountMinor, currencyCode: sale.currencyCode, minorUnitDigits: sale.currency.minorUnitDigits }, locale);
  const vehicle = sale.vehicleSnapshot as Record<string, unknown>;
  const text = (key: string) => (typeof vehicle[key] === "string" ? (vehicle[key] as string) : null);
  const rows: [string, string, boolean?][] = sale.commission
    ? [
        [words.calc.price, money(sale.vehiclePriceAmountMinor)],
        [words.calc.discount, money(-sale.discountAmountMinor)],
        [words.calc.sale, money(sale.saleMinor)],
        [words.calc.base, money(sale.commission.baseAmountMinor)],
        [words.calc.rate, `${formatRate(sale.commission.rate, locale)} %`],
        [words.calc.commission, money(-sale.commission.commissionAmountMinor)],
        [words.calc.net, money(sale.saleMinor - sale.commission.commissionAmountMinor), true],
      ]
    : [];

  return (
    <AccountShell space="seller" active="sales" title={fill(words.saleTitle, { reference: sale.reference })} lead={listingTitle({ brand: text("brand"), modelName: text("modelName") }, t.seller.untitled)}>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/vendeur/ventes" className="text-link text-sm">
          {words.back}
        </Link>
        <span className="font-mono text-xs text-ink-soft">{sale.vehicle.reference}</span>
        <Badge tone={sale.status === "CANCELLED" ? "neutral" : sale.status === "AWAITING_PAYMENT" ? "orange" : "blue"}>{t.orders.statuses[sale.status]}</Badge>
        <span className="text-sm">{sale.paidAt ? fill(words.paid, { date: formatDate(sale.paidAt, locale) }) : sale.status === "CANCELLED" ? "" : words.notPaid}</span>
      </div>

      <Panel id="calcul" title={words.calcTitle}>
        {sale.commission ? (
          <>
            <dl className="grid max-w-xl gap-x-6 gap-y-1 text-sm sm:grid-cols-[1fr_auto]">
              {rows.map(([label, value, strong]) => (
                <div key={label} className="contents">
                  <dt className={strong ? "border-t border-line pt-1 font-bold" : ""}>{label}</dt>
                  <dd className={`text-right tabular-nums ${strong ? "border-t border-line pt-1 font-bold" : ""}`}>{value}</dd>
                </div>
              ))}
            </dl>
            <p className="text-sm text-ink-soft">{words.calc.terms}</p>
            {sale.feesMinor > 0n && (
              <p className="text-sm text-ink-soft">
                {words.calc.fees} : {money(sale.feesMinor)}
              </p>
            )}
            <p className="text-sm text-ink-soft">{fill(words.calc.frozen, { date: formatDateTime(sale.commission.createdAt, locale) })}</p>
            <p className="text-sm">{words.totalsLead}</p>
          </>
        ) : (
          <p className="text-sm">{sale.status === "CANCELLED" ? "—" : sale.paidAt ? words.calcMissing : words.calcPending}</p>
        )}
      </Panel>

      {sale.status !== "CANCELLED" && (
        <Panel id="livraison" title={d.sellerTitle}>
          {!delivery ? (
            <p className="text-sm">{d.sellerNotOpen}</p>
          ) : (
            <>
              <p className="text-sm text-ink-soft">{d.sellerLead}</p>
              <div className="flex flex-wrap items-center gap-3">
                <DeliveryStatusBadge status={delivery.status} t={t} />
                {delivery.deliveredAt && <span className="text-sm">{d.deliveredAt} : {formatDateTime(delivery.deliveredAt, locale)}</span>}
              </div>
              {delivery.sellerReadyAt ? (
                <p className="text-sm font-semibold">{fill(d.readyDone, { date: formatDateTime(delivery.sellerReadyAt, locale), name: delivery.sellerReadyBy?.fullName ?? "—" })}</p>
              ) : (
                delivery.status === "TO_COLLECT" && (
                  <section className="flex flex-col gap-3 border-t border-line pt-4">
                    <h3 className="font-bold">{d.readyTitle}</h3>
                    <p className="text-sm">{d.readyLead}</p>
                    <FieldsForm
                      action={confirmReadyAction.bind(null, sale.reference)}
                      fields={[
                        { name: "pickupAddress", label: d.pickupAddress, kind: "textarea", maxLength: 500, defaultValue: delivery.pickupAddress ?? "", width: "full" },
                        { name: "pickupContactName", label: d.pickupContactName, maxLength: 120, defaultValue: delivery.pickupContactName ?? "" },
                        { name: "pickupContactPhone", label: d.pickupContactPhone, hint: d.phoneHint, maxLength: 20, defaultValue: delivery.pickupContactPhone ?? "" },
                        { name: "pickupConditions", label: d.pickupConditions, kind: "textarea", maxLength: 1000, defaultValue: delivery.pickupConditions ?? "", width: "full" },
                      ]}
                      submitLabel={d.confirmReady}
                      confirm={{ title: d.readyConfirmTitle, body: d.readyConfirmBody, confirmLabel: d.readyConfirmLabel }}
                      words={common}
                    />
                  </section>
                )
              )}
              {(delivery.pickupAddress || delivery.pickupScheduledAt) && (
                <dl className="grid max-w-2xl gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
                  {delivery.pickupAddress && (
                    <>
                      <dt className="text-ink-soft">{d.pickupAddress}</dt>
                      <dd className="whitespace-pre-line">{delivery.pickupAddress}</dd>
                    </>
                  )}
                  {delivery.pickupContactName && (
                    <>
                      <dt className="text-ink-soft">{d.pickupContactName}</dt>
                      <dd>{[delivery.pickupContactName, delivery.pickupContactPhone].filter(Boolean).join(" · ")}</dd>
                    </>
                  )}
                  {delivery.pickupScheduledAt && (
                    <>
                      <dt className="text-ink-soft">{d.pickupScheduledAt}</dt>
                      <dd>{formatDateTime(delivery.pickupScheduledAt, locale)}</dd>
                    </>
                  )}
                  {delivery.pickupConditions && (
                    <>
                      <dt className="text-ink-soft">{d.pickupConditions}</dt>
                      <dd className="whitespace-pre-line">{delivery.pickupConditions}</dd>
                    </>
                  )}
                </dl>
              )}
              {delivery.events.length > 0 && (
                <section className="flex flex-col gap-3 border-t border-line pt-4">
                  <h3 className="font-bold">{d.historyTitle}</h3>
                  <DeliveryHistory events={delivery.events} locale={locale} t={t} />
                </section>
              )}
            </>
          )}
        </Panel>
      )}

      {sale.lines.length > 0 && (
        <Panel id="ecritures" title={words.linesTitle}>
          <LedgerLines lines={[...sale.lines].reverse()} minorUnitDigits={{ [sale.currencyCode]: sale.currency.minorUnitDigits }} locale={locale} t={t} orderHref={(ref) => `/vendeur/ventes/${ref}`} />
        </Panel>
      )}
    </AccountShell>
  );
}
