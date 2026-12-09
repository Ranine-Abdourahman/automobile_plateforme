import type { Metadata } from "next";
import Link from "next/link";
import { requireCustomer } from "@/app/_auth/session";
import { fill, getI18n } from "@/app/_i18n/locale";
import { AccountShell, Panel, StatCard } from "@/app/_ui/account-shell";
import { formatPrice, listingTitle } from "@/app/_ui/format";
import { Icon } from "@/app/_ui/icons";
import { formatDateTime } from "@/core/time/display-time";
import { getCustomerAccount } from "@/modules/customers";
import { getCustomerDashboard } from "@/modules/sales";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.customer.title };
}

/** The dashboard of the customer (CLI-12): what waits for an answer first, then the figures. */
export default async function CustomerHomePage() {
  const principal = await requireCustomer();
  const { locale, t } = await getI18n();
  const words = t.customer;
  const [account, dashboard] = await Promise.all([getCustomerAccount(principal), getCustomerDashboard(principal)]);
  const toPay = dashboard.activeOrders.filter((order) => order.status === "AWAITING_PAYMENT");
  const nothing = dashboard.quotesToAnswer.length === 0 && dashboard.activeOrders.length === 0 && dashboard.openRequests === 0;

  return (
    <AccountShell space="customer" active="overview" title={words.title} lead={words.lead}>
      {!account.emailVerifiedAt && (
        <section role="note" className="flex flex-col items-start gap-3 rounded-2xl border-2 border-brand-navy bg-brand-orange-tint p-5">
          <p className="flex items-center gap-2 font-bold">
            <Icon name="alert" className="size-5" />
            {words.verifyTitle}
          </p>
          <p className="text-sm">{fill(words.verifyBody, { email: account.email })}</p>
          <Link href="/compte/verification" className="btn btn-primary">
            {words.verifyCta}
          </Link>
        </section>
      )}

      {/* RAP-03: what is in progress, what remains to pay and what is still open, from the orders themselves. */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-3">
        <StatCard label={words.cards.quotes} icon="file" value={dashboard.quotesToAnswer.length} />
        <StatCard label={words.cards.orders} icon="package" value={dashboard.activeOrders.length} />
        <StatCard label={words.cards.requests} icon="inbox" value={dashboard.openRequests} />
        <StatCard label={words.cards.deliveries} icon="truck" value={dashboard.activeOrders.filter((order) => order.delivery && order.delivery.status !== "DELIVERED").length} />
        <StatCard
          label={words.cards.due}
          icon="wallet"
          value={dashboard.amountDue.length ? dashboard.amountDue.map((due) => formatPrice(due, locale)).join(" · ") : 0}
        />
        <StatCard label={words.cards.claims} icon="flag" value={dashboard.openClaims} />
      </div>

      {nothing ? (
        <div className="card flex flex-col items-center gap-3 p-10 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-brand-blue-tint">
            <Icon name="inbox" className="size-6" />
          </span>
          <p className="text-lg font-bold">{words.emptyTitle}</p>
          <p className="max-w-prose text-ink-soft">{words.emptyBody}</p>
          <Link href="/vehicules" className="btn btn-primary mt-2">
            {words.browse}
            <Icon name="arrow-right" className="size-4" />
          </Link>
        </div>
      ) : (
        <Panel id="attentes" title={words.actionsTitle}>
          {dashboard.quotesToAnswer.length === 0 && toPay.length === 0 ? (
            <p className="text-sm text-ink-soft">{words.noActions}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line text-sm">
              {toPay.map((order) => (
                <li key={order.reference} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <span>{fill(words.orderToPay, { reference: order.reference, date: order.holdUntil ? formatDateTime(order.holdUntil, locale) : "—" })}</span>
                  <Link href={`/compte/commandes/${order.reference}`} className="btn btn-secondary">
                    {words.open}
                  </Link>
                </li>
              ))}
              {dashboard.quotesToAnswer.map((quote) => (
                <li key={`${quote.quote.request?.reference}-${quote.versionNumber}`} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <span>
                    {fill(words.quoteToAnswer, {
                      vehicle: listingTitle(quote.quote.vehicle.currentRevision ?? { brand: null, modelName: null }, t.seller.untitled),
                      date: quote.validUntil ? formatDateTime(quote.validUntil, locale) : "—",
                    })}
                  </span>
                  {quote.quote.request && (
                    <Link href={`/compte/demandes/${quote.quote.request.reference}`} className="btn btn-secondary">
                      {words.open}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
    </AccountShell>
  );
}
