import type { OutboxEventEnvelope, OutboxHandler, OutboxHandlers } from "@/core/events/outbox";
import {
  deliveryNoteDocument,
  orderConfirmationDocument,
  paymentReceiptDocument,
  quoteDocument,
  refundReceiptDocument,
  sellerStatementDocument,
} from "./content";
import { issueDocument } from "./issue";

/**
 * The events that issue a document (lot 20), each with the identifier its
 * payload carries. The names are those the other modules send.
 */
const ISSUED_ON = {
  "customers.quote.sent": { key: "versionId", draft: quoteDocument },
  "sales.order.created": { key: "orderId", draft: orderConfirmationDocument },
  "sales.payment.confirmed": { key: "paymentId", draft: paymentReceiptDocument },
  "aftersales.refund.executed": { key: "refundId", draft: refundReceiptDocument },
  "sales.delivery.delivered": { key: "deliveryId", draft: deliveryNoteDocument },
  "finance.payout.executed": { key: "payoutId", draft: sellerStatementDocument },
} as const;

export const DOCUMENT_EVENT_TYPES = Object.keys(ISSUED_ON);

function idOf(event: OutboxEventEnvelope, key: string): string {
  const value = (event.payload as Record<string, unknown> | null)?.[key];
  if (typeof value !== "string") throw new Error(`Event ${event.id} carries no ${key}.`);
  return value;
}

/** Issues the document of each event. Idempotent: a second delivery finds the document issued. */
export function documentEventHandlers(): OutboxHandlers {
  return Object.fromEntries(
    Object.entries(ISSUED_ON).map(([type, { key, draft }]) => [
      type,
      (async (event) => {
        await issueDocument(() => draft(idOf(event, key)));
      }) satisfies OutboxHandler,
    ]),
  );
}

/**
 * One handler per event type: the document first, then whatever else the
 * event triggers (the e-mail), so the e-mail can point to an issued document.
 * If the document fails, the event is retried and nothing is sent yet.
 */
export function withDocuments(handlers: OutboxHandlers, documents: OutboxHandlers = documentEventHandlers()): OutboxHandlers {
  const combined: OutboxHandlers = { ...handlers };
  for (const [type, issue] of Object.entries(documents)) {
    const next = handlers[type];
    combined[type] = async (event) => {
      await issue(event);
      if (next) await next(event);
    };
  }
  return combined;
}
