import { getDb } from "@/core/db/client";
import { ServiceUnavailableError } from "@/core/errors/app-error";
import type { MailCategory } from "@/generated/prisma/client";
import { type MailMessage, type MailTransport, MailDeliveryError } from "./mail-transport";

export type OutgoingMail = {
  /** Identifies this e-mail: whatever the retries, a key is sent once. See `mailKey`. */
  key: string;
  /** The outbox event that sends it; none for a message sent at once (password reset). */
  eventId?: string | null;
  category: MailCategory;
  /** What it is about, e.g. "sales.order.created.customer". Kept in the log. */
  template: string;
  /** The account it goes to, when there is one. */
  recipientId?: string | null;
  /** Sent, never stored: only the address is kept. */
  message: MailMessage;
};

export type DeliveryOutcome = "sent" | "already_sent";

const MAX_ERROR_LENGTH = 500;

/** The key of one e-mail of one event to one address. */
export function mailKey(eventId: string, template: string, address: string): string {
  return `${eventId}:${template}:${address.trim().toLowerCase()}`;
}

/**
 * What the log keeps of a failure. A provider refusal is already described
 * without the message (`MailDeliveryError`); anything else keeps its kind and
 * its first words, never the e-mail.
 */
export function describeMailFailure(error: unknown): string {
  if (error instanceof ServiceUnavailableError) return "No e-mail service is configured (MAIL_TRANSPORT=disabled).";
  if (error instanceof MailDeliveryError) return error.message.slice(0, MAX_ERROR_LENGTH);
  if (error instanceof Error) return `${error.name}: ${error.message}`.slice(0, MAX_ERROR_LENGTH);
  return "Unknown failure.";
}

/**
 * Sends one e-mail at most once and records it in the delivery log (lot 21).
 *
 * The line is written before the attempt and settled after it: SENT with the
 * identifier of the provider, or FAILED with what the provider answered, and
 * the error is thrown again so that the event that sends it is retried. A
 * retry finds a SENT line and sends nothing. Only if the process dies between
 * the provider's acceptance and the line's update can a retry send it again.
 */
export async function deliverMail(transport: MailTransport, mail: OutgoingMail): Promise<DeliveryOutcome> {
  const db = getDb();
  await db.emailDelivery.createMany({
    data: [
      {
        dedupeKey: mail.key,
        eventId: mail.eventId ?? null,
        category: mail.category,
        template: mail.template,
        recipientId: mail.recipientId ?? null,
        recipientEmail: mail.message.to.trim(),
      },
    ],
    skipDuplicates: true,
  });
  const line = await db.emailDelivery.findUniqueOrThrow({ where: { dedupeKey: mail.key }, select: { id: true, status: true } });
  if (line.status === "SENT") return "already_sent";

  await db.emailDelivery.update({ where: { id: line.id }, data: { attempts: { increment: 1 }, lastAttemptAt: new Date() } });
  let messageId: string;
  try {
    ({ messageId } = await transport.send(mail.message));
  } catch (error) {
    await db.emailDelivery.update({ where: { id: line.id }, data: { status: "FAILED", lastError: describeMailFailure(error) } });
    throw error;
  }
  await db.emailDelivery.update({
    where: { id: line.id },
    data: { status: "SENT", sentAt: new Date(), providerMessageId: messageId || null, lastError: null },
  });
  return "sent";
}
