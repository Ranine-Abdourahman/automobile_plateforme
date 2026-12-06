import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdministrator } from "@/app/_auth/session";
import { DeliveryHistory, DeliverySummary, snapshotSeller, snapshotText, snapshotVehicle } from "@/app/_commerce/delivery-view";
import { fill, getI18n } from "@/app/_i18n/locale";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { ActionButton } from "@/app/_ui/action-button";
import { FieldsForm } from "@/app/_ui/fields-form";
import { NotFoundError } from "@/core/errors/app-error";
import { formatDateTime, toDisplayDateTimeInput } from "@/core/time/display-time";
import { DELIVERY_STEPS, INCIDENT_TYPES, getDeliveryForAdmin } from "@/modules/sales";
import { confirmDeliveryAction, openDeliveryAction, planDeliveryAction, recordStepAction, reportIncidentAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.admin.deliveriesAdmin.title };
}

const FILE_TYPES = "image/jpeg,image/png,application/pdf";

/**
 * One delivery for the team (lot 18): the seller's answer and the customer's
 * contact, the collection and the destination, the steps and incidents, and
 * the hand-over with its proof, which only the team confirms.
 */
export default async function AdminDeliveryPage({ params }: { params: Promise<{ reference: string }> }) {
  const principal = await requireAdministrator();
  const { reference } = await params;
  const { locale, t } = await getI18n();
  let order;
  try {
    order = await getDeliveryForAdmin(principal, reference);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
  const words = t.admin.deliveriesAdmin;
  const common = { pending: t.common.pending, cancel: t.form.cancel, errorPrefix: t.common.errorPrefix };
  const delivery = order.delivery;
  const customer = order.customerSnapshot;
  const terms = snapshotText(order.termsSnapshot, "deliveryTerms");
  const contact = [
    snapshotText(customer, "fullName"),
    snapshotText(customer, "phone"),
    snapshotText(customer, "email"),
    [snapshotText(customer, "deliveryAddress"), snapshotText(customer, "deliveryCity")].filter(Boolean).join(", ") || null,
  ].filter(Boolean);
  const input = (instant: Date | null) => (instant ? toDisplayDateTimeInput(instant) : "");
  const now = toDisplayDateTimeInput(new Date());
  // A delivered order no longer changes; nor does the delivery of a cancelled order, which is stopped (lot 19).
  const cancelled = order.status === "CANCELLED";
  const final = delivery?.status === "DELIVERED" || cancelled;
  const steps = DELIVERY_STEPS.map((value) => ({ value, label: t.deliveries.statuses[value] }));
  const incidents = INCIDENT_TYPES.map((value) => ({ value, label: t.deliveries.incidents[value] }));

  return (
    <AccountShell space="admin" active="deliveries" title={`${snapshotVehicle(order.vehicleSnapshot, t.seller.untitled)} · ${order.reference}`}>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/admin/livraisons" className="text-link text-sm">
          {words.back}
        </Link>
        <span className="font-mono text-xs text-ink-soft">{order.reference}</span>
        <Link href={`/admin/commandes/${order.reference}`} className="text-link text-sm">
          {words.orderLink}
        </Link>
      </div>

      <Panel id="parties" title={words.partiesTitle}>
        <dl className="grid max-w-3xl gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-ink-soft">{t.deliveries.columns.seller}</dt>
          <dd>
            <span className="font-semibold">{snapshotSeller(order.sellerSnapshot)}</span>
            <span className="block">
              {delivery?.sellerReadyAt
                ? fill(words.sellerReady, { date: formatDateTime(delivery.sellerReadyAt, locale), name: delivery.sellerReadyBy?.fullName ?? "—" })
                : words.sellerNotReady}
            </span>
          </dd>
          <dt className="text-ink-soft">{words.customerContact}</dt>
          <dd className="whitespace-pre-line">{contact.join("\n") || "—"}</dd>
          {terms && (
            <>
              <dt className="text-ink-soft">{words.deliveryTerms}</dt>
              <dd className="whitespace-pre-line">{terms}</dd>
            </>
          )}
        </dl>
      </Panel>

      {!delivery ? (
        <Panel id="livraison" title={t.deliveries.panelTitle}>
          <p className="text-sm">{words.notOpen}</p>
          {!order.paid && <p className="text-sm text-ink-soft">{words.unpaidNote}</p>}
          {order.status === "CONFIRMED" && order.paid && (
            <ActionButton
              action={openDeliveryAction.bind(null, order.reference)}
              label={words.open}
              tone="primary"
              confirm={{ title: words.openConfirmTitle, body: words.openConfirmBody, confirmLabel: words.openLabel }}
              words={common}
            />
          )}
        </Panel>
      ) : (
        <>
          <Panel id="livraison" title={t.deliveries.panelTitle}>
            <DeliverySummary delivery={delivery} locale={locale} t={t} />
            {final && <p className="text-sm text-ink-soft">{cancelled ? words.cancelledNote : words.finalNote}</p>}
          </Panel>

          {!final && (
            <Panel id="enlevement" title={words.planTitle}>
              <p className="text-sm text-ink-soft">{words.planLead}</p>
              <FieldsForm
                action={planDeliveryAction.bind(null, order.reference)}
                fields={[
                  { name: "pickupAddress", label: t.deliveries.pickupAddress, kind: "textarea", maxLength: 500, defaultValue: delivery.pickupAddress ?? "", width: "full" },
                  { name: "pickupContactName", label: t.deliveries.pickupContactName, maxLength: 120, defaultValue: delivery.pickupContactName ?? "" },
                  { name: "pickupContactPhone", label: t.deliveries.pickupContactPhone, hint: t.deliveries.phoneHint, maxLength: 20, defaultValue: delivery.pickupContactPhone ?? "" },
                  { name: "pickupScheduledAt", label: words.pickupScheduledAt, kind: "datetime", defaultValue: input(delivery.pickupScheduledAt) },
                  { name: "pickupConditions", label: t.deliveries.pickupConditions, kind: "textarea", maxLength: 1000, defaultValue: delivery.pickupConditions ?? "", width: "full" },
                  { name: "destinationAddress", label: words.destinationAddress, kind: "textarea", maxLength: 500, defaultValue: delivery.destinationAddress ?? "", width: "full" },
                  { name: "estimatedDeliveryAt", label: words.estimatedDeliveryAt, hint: words.estimateHint, kind: "datetime", defaultValue: input(delivery.estimatedDeliveryAt) },
                ]}
                submitLabel={words.savePlan}
                words={common}
              />
            </Panel>
          )}

          {!final && (
            <Panel id="etapes" title={words.stepTitle}>
              <p className="text-sm text-ink-soft">{words.stepLead}</p>
              <FieldsForm
                action={recordStepAction.bind(null, order.reference)}
                fields={[
                  { name: "status", label: words.step, kind: "select", options: steps },
                  { name: "occurredAt", label: words.occurredAt, hint: words.occurredHint, kind: "datetime", defaultValue: now },
                  { name: "note", label: words.note, hint: words.noteHint, kind: "textarea", maxLength: 2000, width: "full" },
                  { name: "scheduledDeliveryAt", label: words.scheduledDeliveryAt, hint: words.scheduledHint, kind: "datetime" },
                  { name: "estimatedDeliveryAt", label: words.newEstimate, hint: words.estimateHint, kind: "datetime" },
                  { name: "attachment", label: words.attachment, hint: words.attachmentHint, kind: "file", accept: FILE_TYPES },
                ]}
                submitLabel={words.recordStep}
                words={common}
              />
            </Panel>
          )}

          {!final && (
            <Panel id="incident" title={words.incidentTitle}>
              <FieldsForm
                action={reportIncidentAction.bind(null, order.reference)}
                fields={[
                  { name: "incidentType", label: words.incidentType, kind: "select", options: incidents },
                  { name: "occurredAt", label: words.occurredAt, hint: words.occurredHint, kind: "datetime", defaultValue: now },
                  { name: "note", label: words.note, hint: words.incidentNoteHint, kind: "textarea", maxLength: 2000, width: "full" },
                  { name: "estimatedDeliveryAt", label: words.newEstimate, hint: words.estimateHint, kind: "datetime" },
                  { name: "attachment", label: words.attachment, hint: words.attachmentHint, kind: "file", accept: FILE_TYPES },
                ]}
                submitLabel={words.recordIncident}
                words={common}
              />
            </Panel>
          )}

          {!final && (
            <Panel id="remise" title={words.handOverTitle}>
              <p className="text-sm text-ink-soft">{words.handOverLead}</p>
              {!order.paid ? (
                <p role="note" className="rounded-xl border-2 border-brand-navy bg-brand-orange-tint p-3 text-sm font-semibold">
                  {words.unpaidNote}
                </p>
              ) : delivery.status === "TO_COLLECT" ? (
                <p className="text-sm font-semibold">{words.notCollectedNote}</p>
              ) : (
                <FieldsForm
                  action={confirmDeliveryAction.bind(null, order.reference)}
                  fields={[
                    { name: "deliveredAt", label: words.deliveredAt, hint: words.occurredHint, kind: "datetime", defaultValue: now },
                    { name: "recipientName", label: words.recipientName, maxLength: 120, defaultValue: snapshotText(customer, "fullName") ?? "" },
                    { name: "reserves", label: words.reserves, kind: "textarea", maxLength: 2000, width: "full" },
                    { name: "proof", label: words.proof, hint: words.proofHint, kind: "file", accept: FILE_TYPES },
                    { name: "justification", label: words.justification, hint: words.justificationHint, kind: "textarea", maxLength: 2000, width: "full" },
                  ]}
                  submitLabel={words.confirm}
                  confirm={{ title: words.confirmTitle, body: words.confirmBody, confirmLabel: words.confirmLabel }}
                  words={common}
                />
              )}
            </Panel>
          )}

          <Panel id="historique" title={t.deliveries.historyTitle}>
            <DeliveryHistory events={delivery.events} locale={locale} t={t} />
          </Panel>
        </>
      )}
    </AccountShell>
  );
}
