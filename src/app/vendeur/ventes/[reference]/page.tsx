import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSeller } from "@/app/_auth/session";
import { LedgerLines } from "@/app/_commerce/ledger-view";
import { fill, getI18n } from "@/app/_i18n/locale";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { formatPrice, formatRate, listingTitle } from "@/app/_ui/format";
import { Badge } from "@/app/_ui/vehicle-card";
import { NotFoundError } from "@/core/errors/app-error";
import { formatDate, formatDateTime } from "@/core/time/display-time";
import { getSellerSale } from "@/modules/finance";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.sales.title };
}

/**
 * One sale of the seller (lot 16): the price, the discount, the base, the
 * rate applied, the commission withheld and the net, as frozen when the
 * payment was confirmed; then the lines of the account about this sale.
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

      {sale.lines.length > 0 && (
        <Panel id="ecritures" title={words.linesTitle}>
          <LedgerLines lines={[...sale.lines].reverse()} minorUnitDigits={{ [sale.currencyCode]: sale.currency.minorUnitDigits }} locale={locale} t={t} orderHref={(ref) => `/vendeur/ventes/${ref}`} />
        </Panel>
      )}
    </AccountShell>
  );
}
