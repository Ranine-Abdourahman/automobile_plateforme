import { type Dictionary, type Locale, fill } from "@/app/_i18n/locale";
import { listingTitle } from "@/app/_ui/format";
import { Badge } from "@/app/_ui/vehicle-card";
import { formatDateTime } from "@/core/time/display-time";
import type { DeliveryIncidentType, DeliveryStatus } from "@/generated/prisma/client";

/** A text of a frozen snapshot of the order, or null. */
export function snapshotText(snapshot: unknown, key: string): string | null {
  const value = snapshot && typeof snapshot === "object" ? (snapshot as Record<string, unknown>)[key] : null;
  return typeof value === "string" && value.trim() ? value : null;
}

/** The vehicle of an order as frozen when it was placed. */
export function snapshotVehicle(snapshot: unknown, fallback: string): string {
  return listingTitle({ brand: snapshotText(snapshot, "brand"), modelName: snapshotText(snapshot, "modelName") }, fallback);
}

/** The seller of an order as frozen when it was placed. */
export function snapshotSeller(snapshot: unknown): string {
  return snapshotText(snapshot, "tradeName") ?? snapshotText(snapshot, "legalName") ?? "—";
}

const TONES: Record<DeliveryStatus, "neutral" | "blue" | "orange" | "navy"> = {
  TO_COLLECT: "neutral",
  COLLECTED: "blue",
  IN_TRANSIT: "blue",
  ARRIVED: "blue",
  DELIVERY_SCHEDULED: "blue",
  DELIVERED: "navy",
  INCIDENT: "orange",
};

export function DeliveryStatusBadge({ status, t }: { status: DeliveryStatus; t: Dictionary }) {
  return <Badge tone={TONES[status]}>{t.deliveries.statuses[status]}</Badge>;
}

type Step = {
  id: string;
  status: DeliveryStatus;
  incidentType: DeliveryIncidentType | null;
  occurredAt: Date;
  estimatedDeliveryAt?: Date | null;
  note: string | null;
  attachmentFileId: string | null;
  recordedBy?: { fullName: string } | null;
};

/**
 * The history of a delivery (lot 18): each step with when it happened, the
 * incidents with their kind, the estimates (always written as estimates) and
 * the appointments; the notes and files each reader may see.
 */
export function DeliveryHistory({ events, locale, t }: { events: Step[]; locale: Locale; t: Dictionary }) {
  const words = t.deliveries;
  return (
    <ol className="flex flex-col gap-3 text-sm">
      {events.map((event, index) => {
        const repeated = index > 0 && events[index - 1]?.status === event.status && event.status !== "DELIVERY_SCHEDULED";
        const label =
          event.status === "INCIDENT" && event.incidentType
            ? `${words.statuses.INCIDENT} : ${words.incidents[event.incidentType]}`
            : repeated && event.estimatedDeliveryAt
              ? fill(words.newEstimate, { date: formatDateTime(event.estimatedDeliveryAt, locale) })
              : words.statuses[event.status];
        return (
          <li key={event.id} className="flex flex-col gap-0.5 border-l-2 border-line pl-3">
            <span className="flex flex-wrap gap-x-3">
              <span className="text-ink-soft">{formatDateTime(event.occurredAt, locale)}</span>
              <span className="font-semibold">{label}</span>
              {event.recordedBy && <span className="text-ink-soft">{fill(words.by, { name: event.recordedBy.fullName })}</span>}
            </span>
            {event.estimatedDeliveryAt && !repeated && (
              <span>
                {event.status === "DELIVERY_SCHEDULED"
                  ? fill(words.appointmentLine, { date: formatDateTime(event.estimatedDeliveryAt, locale) })
                  : fill(words.newEstimate, { date: formatDateTime(event.estimatedDeliveryAt, locale) })}
              </span>
            )}
            {event.note && <span className="whitespace-pre-line">{event.note}</span>}
            {event.attachmentFileId && (
              <a href={`/api/files/${event.attachmentFileId}`} target="_blank" rel="noopener" className="text-link self-start">
                {words.attachment}
              </a>
            )}
          </li>
        );
      })}
    </ol>
  );
}

type Summary = {
  status: DeliveryStatus;
  destinationAddress: string | null;
  estimatedDeliveryAt: Date | null;
  scheduledDeliveryAt: Date | null;
  deliveredAt: Date | null;
  recipientName: string | null;
  deliveryReserves: string | null;
  proofFileId: string | null;
  proofJustification: string | null;
};

/** Where a delivery stands for the customer and the team: estimate, appointment, destination, hand-over. */
export function DeliverySummary({ delivery, locale, t }: { delivery: Summary; locale: Locale; t: Dictionary }) {
  const words = t.deliveries;
  const rows: [string, React.ReactNode][] = [];
  if (delivery.destinationAddress) rows.push([words.destination, delivery.destinationAddress]);
  if (delivery.status !== "DELIVERED") {
    if (delivery.estimatedDeliveryAt) rows.push([words.estimate, formatDateTime(delivery.estimatedDeliveryAt, locale)]);
    if (delivery.scheduledDeliveryAt) rows.push([words.appointment, formatDateTime(delivery.scheduledDeliveryAt, locale)]);
  }
  if (delivery.deliveredAt) rows.push([words.deliveredAt, formatDateTime(delivery.deliveredAt, locale)]);
  if (delivery.recipientName) rows.push([words.recipient, delivery.recipientName]);
  if (delivery.deliveryReserves) rows.push([words.reserves, <span key="reserves" className="whitespace-pre-line">{delivery.deliveryReserves}</span>]);
  if (delivery.proofFileId) {
    rows.push([
      words.proof,
      <a key="proof" href={`/api/files/${delivery.proofFileId}`} target="_blank" rel="noopener" className="text-link">
        {words.proofLink}
      </a>,
    ]);
  }
  if (delivery.proofJustification) rows.push([words.justification, <span key="justification" className="whitespace-pre-line">{delivery.proofJustification}</span>]);
  return (
    <div className="flex flex-col gap-2">
      <div>
        <DeliveryStatusBadge status={delivery.status} t={t} />
      </div>
      {rows.length > 0 && (
        <dl className="grid max-w-2xl gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-ink-soft">{label}</dt>
              <dd className="font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {delivery.status !== "DELIVERED" && delivery.estimatedDeliveryAt && <p className="text-sm text-ink-soft">{words.estimateNote}</p>}
    </div>
  );
}
