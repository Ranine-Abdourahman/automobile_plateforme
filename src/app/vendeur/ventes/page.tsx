import type { Metadata } from "next";
import { requireSeller } from "@/app/_auth/session";
import { fill, getI18n } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";
import { formatPrice, listingTitle } from "@/app/_ui/format";
import { Icon } from "@/app/_ui/icons";
import { Badge } from "@/app/_ui/vehicle-card";
import { formatDate } from "@/core/time/display-time";
import { can } from "@/modules/identity";
import { listSellerSales } from "@/modules/sales";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.sales.title };
}

/**
 * The sales of the seller (lot 15): only the state of each sale. No customer
 * detail, no proof; the platform receives and checks the payment.
 */
export default async function SellerSalesPage() {
  const principal = await requireSeller();
  const { locale, t } = await getI18n();
  const words = t.sales;
  const allowed = can.viewSellerResource(principal, principal.sellerCompanyId);
  const sales = allowed ? await listSellerSales(principal) : [];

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
        <div className="card overflow-x-auto p-5">
          <table className="w-full min-w-[40rem] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-soft">
                <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.order}</th>
                <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.vehicle}</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">{words.columns.price}</th>
                <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.status}</th>
                <th scope="col" className="py-2 font-semibold">{words.columns.paid}</th>
              </tr>
            </thead>
            <tbody>
              {sales.map((sale) => {
                const vehicle = sale.vehicleSnapshot as Record<string, unknown>;
                const text = (key: string) => (typeof vehicle[key] === "string" ? (vehicle[key] as string) : null);
                return (
                  <tr key={sale.reference} className="border-b border-line align-top last:border-b-0">
                    <th scope="row" className="py-3 pr-4 font-normal">
                      <span className="block font-mono font-bold">{sale.reference}</span>
                      <span className="block text-ink-soft">{formatDate(sale.createdAt, locale)}</span>
                    </th>
                    <td className="py-3 pr-4">
                      <span className="block">{listingTitle({ brand: text("brand"), modelName: text("modelName") }, t.seller.untitled)}</span>
                      <span className="block font-mono text-xs text-ink-soft">{sale.vehicle.reference}</span>
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4 text-right font-semibold">
                      {formatPrice(
                        { amountMinor: sale.vehiclePriceAmountMinor - sale.discountAmountMinor, currencyCode: sale.currencyCode, minorUnitDigits: sale.currency.minorUnitDigits },
                        locale,
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      <Badge tone={sale.status === "CANCELLED" ? "neutral" : sale.status === "AWAITING_PAYMENT" ? "orange" : "blue"}>{t.orders.statuses[sale.status]}</Badge>
                    </td>
                    <td className="py-3">{sale.paidAt ? fill(words.paid, { date: formatDate(sale.paidAt, locale) }) : sale.status === "CANCELLED" ? "—" : words.notPaid}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </AccountShell>
  );
}
