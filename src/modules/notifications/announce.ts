import { getDb } from "@/core/db/client";
import type { OutboxEventEnvelope } from "@/core/events/outbox";
import { deliverMail, describeMailFailure, mailKey } from "@/core/mail/deliveries";
import type { MailTransport } from "@/core/mail/mail-transport";
import type { MailCategory } from "@/generated/prisma/client";

/** Someone an event concerns: an account (with its id), or an address with no account yet. */
export type Recipient = { userId?: string | null; email: string; fullName?: string; locale: string | null };

export type AnnouncedMail = {
  /** Who the e-mail is written for, appended to the type in the log: "customer", "seller"… */
  audience: string;
  to: Recipient;
  message: { subject: string; text: string };
};

export type Announcement = {
  /** The notification type, read by the interface in the reader's language; also the base of the e-mail template. */
  type: string;
  /** Identifiers and references only, never a secret: the interface builds the text and the link from them. */
  params: Record<string, string>;
  /** Accounts that see it in their notification centre. */
  users?: string[];
  /** What makes the notification unique for each reader: the event, unless said otherwise. */
  notificationKey?: string;
  mails?: AnnouncedMail[];
  /** SECURITY for a message that carries a code or a link to an account; such a message is never in the notification centre. */
  category?: MailCategory;
};

/** The active administrators: they read the notifications of the team. */
export async function administratorIds(): Promise<string[]> {
  const admins = await getDb().user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
  return admins.map((admin) => admin.id);
}

/**
 * Puts a notification in the centre of each reader, once. A second call for
 * the same key adds nothing (the unique key of `notifications`).
 */
export async function notifyUsers(userIds: string[], type: string, params: Record<string, string>, key: string): Promise<void> {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return;
  await getDb().notification.createMany({
    data: unique.map((recipientId) => ({ recipientId, type, params, dedupeKey: `${type}:${key}` })),
    skipDuplicates: true,
  });
}

/**
 * Tells the people an event concerns (lot 21): first the notification centre,
 * which needs no outside service, then each e-mail through the delivery log.
 *
 * Every e-mail is tried even when another one fails, and each address gets
 * each e-mail of the event once: a retry sends only what has not left yet.
 * When one failed, the error is thrown at the end so that the event is retried
 * with its limits; the business change it reports is already committed and
 * stays as it is.
 */
export async function announce(transport: MailTransport, event: Pick<OutboxEventEnvelope, "id">, announcement: Announcement): Promise<void> {
  const category = announcement.category ?? "OPERATIONAL";
  if (category === "OPERATIONAL" && announcement.users?.length) {
    await notifyUsers(announcement.users, announcement.type, announcement.params, announcement.notificationKey ?? event.id);
  }

  const failures: unknown[] = [];
  for (const mail of announcement.mails ?? []) {
    const template = `${announcement.type}.${mail.audience}`;
    try {
      await deliverMail(transport, {
        key: mailKey(event.id, template, mail.to.email),
        eventId: event.id,
        category,
        template,
        recipientId: mail.to.userId ?? null,
        message: { to: mail.to.email, ...mail.message },
      });
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length === 1) throw failures[0];
  if (failures.length > 1) throw new Error(`${failures.length} e-mails failed; the first one: ${describeMailFailure(failures[0])}`);
}
