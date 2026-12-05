import type { Metadata } from "next";
import Link from "next/link";
import { requireAdministrator } from "@/app/_auth/session";
import { DeliveryStatusBadge, snapshotSeller, snapshotText, snapshotVehicle } from "@/app/_commerce/delivery-view";
import { getI18n } from "@/app/_i18n/locale";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { ActionButton } from "@/app/_ui/action-button";
import { Icon } from "@/app/_ui/icons";
import { Badge } from "@/app/_ui/vehicle-card";
import { formatDateTime } from "@/core/time/display-time";
import type { DeliveryStatus } from "@/generated/prisma/client";
import { listDeliveries } from "@/modules/sales";
import { openDeliveryAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.admin.deliveriesAdmin.title };
}

const STATUSES: DeliveryStatus[] = ["TO_COLLECT", "COLLECTED", "IN_TRANSIT", "ARRIVED", "DELIVERY_SCHEDULED", "INCIDENT", "DELIVERED"];
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * Deliveries for the team (lot 18): the paid orders whose delivery is to open,
 * then the deliveries with their step, their estimate and the seller's answer.
 */
export default async function AdminDeliveriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const principal = await requireAdministrator();
  const { locale, t } = await getI18n();
  const words = t.admin.deliveriesAdmin;
  const columns = t.deliveries.columns;
  const requested = first((await searchParams).etape);
  const status = STATUSES.find((value) => value === requested);
  const { toOpen, deliveries } = await listDeliveries(principal, { status });
  const common = { pending: t.common.pending, cancel: t.form.cancel, errorPrefix: t.common.errorPrefix };

  return (
    <AccountShell space="admin" active="deliveries" title={words.title} lead={words.lead}>
      <Panel id="a-ouvrir" title={words.toOpenTitle}>
        {toOpen.length === 0 ? (
          <p className="text-sm">{words.toOpenEmpty}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[48rem] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-soft">
                  <th scope="col" className="py-2 pr-4 font-semibold">{columns.order}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{columns.vehicle}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{columns.seller}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{columns.customer}</th>
                  <th scope="col" className="py-2 font-semibold">
                    <span className="sr-only">{words.open}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {toOpen.map((order) => (
                  <tr key={order.reference} className="border-b border-line align-top last:border-b-0">
                    <th scope="row" className="py-3 pr-4 font-normal">
                      <Link href={`/admin/commandes/${order.reference}`} className="text-link font-mono font-bold">
                        {order.reference}
                      </Link>
                      <span className="block text-ink-soft">{formatDateTime(order.createdAt, locale)}</span>
                    </th>
                    <td className="py-3 pr-4">{snapshotVehicle(order.vehicleSnapshot, t.seller.untitled)}</td>
                    <td className="py-3 pr-4">{snapshotSeller(order.sellerSnapshot)}</td>
                    <td className="py-3 pr-4">{snapshotText(order.customerSnapshot, "fullName") ?? "—"}</td>
                    <td className="py-3">
                      <ActionButton
                        action={openDeliveryAction.bind(null, order.reference)}
                        label={words.open}
                        tone="primary"
                        confirm={{ title: words.openConfirmTitle, body: words.openConfirmBody, confirmLabel: words.openLabel }}
                        words={common}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <form method="get" action="/admin/livraisons" className="card flex flex-wrap items-end gap-3 p-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="etape" className="field-label">
            {words.filterStatus}
          </label>
          <select id="etape" name="etape" defaultValue={status ?? ""} className="field-input">
            <option value="">{words.all}</option>
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {t.deliveries.statuses[value]}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn btn-secondary">
          {words.filter}
        </button>
      </form>

      <section aria-label={words.listTitle} className="card flex flex-col gap-4 p-5">
        <h2 className="text-lg font-bold">{words.listTitle}</h2>
        {deliveries.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line bg-surface-muted p-8 text-center">
            <Icon name="truck" className="size-8" />
            <p className="font-semibold">{words.empty}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[56rem] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-soft">
                  <th scope="col" className="py-2 pr-4 font-semibold">{columns.order}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{columns.vehicle}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{columns.customer}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{columns.status}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{columns.estimate}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{columns.sellerReady}</th>
                  <th scope="col" className="py-2 font-semibold">{columns.updated}</th>
                </tr>
              </thead>
              <tbody>
                {deliveries.map((delivery) => {
                  const when = delivery.deliveredAt ?? delivery.scheduledDeliveryAt ?? delivery.estimatedDeliveryAt;
                  return (
                    <tr key={delivery.order.reference} className="border-b border-line align-top last:border-b-0">
                      <th scope="row" className="py-3 pr-4 font-normal">
                        <Link href={`/admin/livraisons/${delivery.order.reference}`} className="text-link font-mono font-bold">
                          {delivery.order.reference}
                        </Link>
                      </th>
                      <td className="py-3 pr-4">
                        {snapshotVehicle(delivery.order.vehicleSnapshot, t.seller.untitled)}
                        <span className="block text-ink-soft">{snapshotSeller(delivery.order.sellerSnapshot)}</span>
                      </td>
                      <td className="py-3 pr-4">{snapshotText(delivery.order.customerSnapshot, "fullName") ?? "—"}</td>
                      <td className="py-3 pr-4">
                        <DeliveryStatusBadge status={delivery.status} t={t} />
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4">{when ? formatDateTime(when, locale) : "—"}</td>
                      <td className="py-3 pr-4">
                        {delivery.sellerReadyAt ? <Badge tone="blue">{words.sellerReadyYes}</Badge> : <Badge tone="orange">{words.sellerReadyNo}</Badge>}
                      </td>
                      <td className="whitespace-nowrap py-3">{formatDateTime(delivery.updatedAt, locale)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AccountShell>
  );
}
