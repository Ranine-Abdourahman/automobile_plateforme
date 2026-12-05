import type { Metadata } from "next";
import Link from "next/link";
import { requireSeller } from "@/app/_auth/session";
import { DeliveryStatusBadge } from "@/app/_commerce/delivery-view";
import { LedgerLines, LedgerTotals } from "@/app/_commerce/ledger-view";
import { fill, getI18n } from "@/app/_i18n/locale";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { formatPrice, formatRate, listingTitle } from "@/app/_ui/format";
import { Icon } from "@/app/_ui/icons";
import { Badge } from "@/app/_ui/vehicle-card";
import { formatDate } from "@/core/time/display-time";
import { getSalesCommissions, getSellerAccount } from "@/modules/finance";
import { can } from "@/modules/identity";
import { listSellerSales } from "@/modules/sales";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.sales.title };
}

/**
 * The sales of the seller (lots 15 and 16): the state of each sale, its
 * commission and net once its payment is confirmed, and the account by
 * currency. No customer detail, no proof: the platform receives and checks
 * the payment.
 */
export default async function SellerSalesPage() {
  const principal = await requireSeller();
  const { locale, t } = await getI18n();
  const words = t.sales;
  const allowed = can.viewSellerResource(principal, principal.sellerCompanyId);
  const sales = allowed ? await listSellerSales(principal) : [];
  const [commissions, account]: [Awaited<ReturnType<typeof getSalesCommissions>>, Awaited<ReturnType<typeof getSellerAccount>> | null] = allowed
    ? await Promise.all([
        getSalesCommissions(principal, principal.sellerCompanyId, sales.map((sale) => sale.id)),
        getSellerAccount(principal, principal.sellerCompanyId),
      ])
    : [new Map(), null];
  const adjustments = account?.lines.filter((line) => line.entryType === "ADJUSTMENT") ?? [];

  return (
    <AccountShell space="seller" active="sales" title={words.title} lead={words.lead}>
      {!allowed ? (
        <p className="card p-6 text-sm">{t.seller.listingsDenied}</p>
      ) : sales.length === 0 ? (
        <div className="card flex flex-col items-center gap-3 p-10 text-center">
          <Icon name="package" className="size-8" />
          <p className="font-semibold">{words.empty}</p>
        </div>
      ) : (
        <>
          {account && account.totals.length > 0 && (
            <Panel id="compte" title={words.totalsTitle}>
              <p className="text-sm text-ink-soft">{words.totalsLead}</p>
              <LedgerTotals totals={account.totals} locale={locale} t={t} />
            </Panel>
          )}
          <div className="card overflow-x-auto p-5">
            <table className="w-full min-w-[64rem] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-soft">
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.order}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.vehicle}</th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">{words.columns.price}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.status}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.paid}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{t.deliveries.panelTitle}</th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">{words.commission}</th>
                  <th scope="col" className="py-2 text-right font-semibold">{words.net}</th>
                </tr>
              </thead>
              <tbody>
                {sales.map((sale) => {
                  const vehicle = sale.vehicleSnapshot as Record<string, unknown>;
                  const text = (key: string) => (typeof vehicle[key] === "string" ? (vehicle[key] as string) : null);
                  const money = (amountMinor: bigint) => formatPrice({ amountMinor, currencyCode: sale.currencyCode, minorUnitDigits: sale.currency.minorUnitDigits }, locale);
                  const commission = commissions.get(sale.id);
                  return (
                    <tr key={sale.reference} className="border-b border-line align-top last:border-b-0">
                      <th scope="row" className="py-3 pr-4 font-normal">
                        <Link href={`/vendeur/ventes/${sale.reference}`} className="text-link block font-mono font-bold">
                          {sale.reference}
                        </Link>
                        <span className="block text-ink-soft">{formatDate(sale.createdAt, locale)}</span>
                      </th>
                      <td className="py-3 pr-4">
                        <span className="block">{listingTitle({ brand: text("brand"), modelName: text("modelName") }, t.seller.untitled)}</span>
                        <span className="block font-mono text-xs text-ink-soft">{sale.vehicle.reference}</span>
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4 text-right font-semibold">{money(sale.vehiclePriceAmountMinor - sale.discountAmountMinor)}</td>
                      <td className="py-3 pr-4">
                        <Badge tone={sale.status === "CANCELLED" ? "neutral" : sale.status === "AWAITING_PAYMENT" ? "orange" : "blue"}>{t.orders.statuses[sale.status]}</Badge>
                      </td>
                      <td className="py-3 pr-4">{sale.paidAt ? fill(words.paid, { date: formatDate(sale.paidAt, locale) }) : sale.status === "CANCELLED" ? "—" : words.notPaid}</td>
                      <td className="py-3 pr-4">
                        {sale.delivery ? (
                          <span className="flex flex-col items-start gap-1">
                            <DeliveryStatusBadge status={sale.delivery.status} t={t} />
                            {sale.delivery.status === "TO_COLLECT" && !sale.delivery.sellerReadyAt && <Badge tone="orange">{t.deliveries.toConfirm}</Badge>}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4 text-right">
                        {commission ? (
                          <>
                            <span className="block">{money(-commission.commissionMinor)}</span>
                            <span className="block text-ink-soft">{commission.rate === null ? "" : `${formatRate(commission.rate, locale)} %`}</span>
                          </>
                        ) : sale.status === "CANCELLED" ? (
                          "—"
                        ) : sale.paidAt ? (
                          <span className="text-ink-soft">{words.noCommission}</span>
                        ) : (
                          <span className="text-ink-soft">{words.notFrozen}</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap py-3 text-right font-semibold">{commission ? money(commission.netMinor) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {account && (
            <Panel id="corrections" title={words.adjustmentsTitle}>
              {adjustments.length === 0 ? (
                <p className="text-sm">{words.adjustmentsEmpty}</p>
              ) : (
                <LedgerLines lines={adjustments} minorUnitDigits={account.minorUnitDigits} locale={locale} t={t} orderHref={(reference) => `/vendeur/ventes/${reference}`} />
              )}
            </Panel>
          )}
        </>
      )}
    </AccountShell>
  );
}
