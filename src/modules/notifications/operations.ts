import { recordAudit } from "@/core/audit/audit-log";
import { getDb } from "@/core/db/client";
import { withTransaction } from "@/core/db/transaction";
import { ConflictError, NotFoundError } from "@/core/errors/app-error";
import { type Page, type Pagination, buildPage, toSkipTake } from "@/core/pagination/pagination";
import type { EmailDeliveryStatus, MailCategory, OutboxStatus } from "@/generated/prisma/client";
import { type Principal, assertAdministrator } from "@/modules/identity";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A lock older than this belongs to a worker that stopped; the next worker takes the event over (see the outbox). */
const STALE_LOCK_SECONDS = 300;

export type DeliveryOverview = {
  events: Record<OutboxStatus, number>;
  /** When the oldest event waiting to leave was due; null when none waits. */
  oldestPendingSince: Date | null;
  /** Events held by a worker that stopped before finishing them: they will be taken over. */
  staleLocks: number;
  emails: Record<EmailDeliveryStatus, number>;
};

/**
 * What the team sees of the background work (lot 21): how many events wait,
 * run, are done or failed, how late the oldest is, and how the e-mails fared.
 * Counts only: no payload, no address.
 */
export async function getDeliveryOverview(principal: Principal, now: Date = new Date()): Promise<DeliveryOverview> {
  assertAdministrator(principal);
  const db = getDb();
  const [eventGroups, emailGroups, oldest, staleLocks] = await Promise.all([
    db.outboxEvent.groupBy({ by: ["status"], _count: { _all: true } }),
    db.emailDelivery.groupBy({ by: ["status"], _count: { _all: true } }),
    db.outboxEvent.findFirst({ where: { status: "PENDING" }, orderBy: { availableAt: "asc" }, select: { availableAt: true } }),
    db.outboxEvent.count({ where: { status: "PROCESSING", lockedAt: { lt: new Date(now.getTime() - STALE_LOCK_SECONDS * 1000) } } }),
  ]);
  const events: Record<OutboxStatus, number> = { PENDING: 0, PROCESSING: 0, DONE: 0, FAILED: 0 };
  for (const group of eventGroups) events[group.status] = group._count._all;
  const emails: Record<EmailDeliveryStatus, number> = { PENDING: 0, SENT: 0, FAILED: 0 };
  for (const group of emailGroups) emails[group.status] = group._count._all;
  return { events, oldestPendingSince: oldest?.availableAt ?? null, staleLocks, emails };
}

export type FailedEventItem = {
  id: string;
  type: string;
  aggregateType: string;
  aggregateId: string;
  attempts: number;
  lastError: string | null;
  createdAt: Date;
  availableAt: Date;
};

/** The events that stopped after their last attempt, the latest first. Never their payload: it may hold a sealed secret. */
export async function listFailedEvents(principal: Principal, pagination: Pagination): Promise<Page<FailedEventItem>> {
  assertAdministrator(principal);
  const where = { status: "FAILED" as const };
  const [items, total] = await Promise.all([
    getDb().outboxEvent.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      ...toSkipTake(pagination),
      select: { id: true, type: true, aggregateType: true, aggregateId: true, attempts: true, lastError: true, createdAt: true, availableAt: true },
    }),
    getDb().outboxEvent.count({ where }),
  ]);
  return buildPage(items, total, pagination);
}

export type EmailDeliveryItem = {
  id: string;
  category: MailCategory;
  template: string;
  recipientEmail: string;
  status: EmailDeliveryStatus;
  attempts: number;
  lastError: string | null;
  createdAt: Date;
  lastAttemptAt: Date | null;
  sentAt: Date | null;
  eventId: string | null;
  /** The state of the event that sends it: a FAILED e-mail of a PENDING event will be tried again. */
  eventStatus: OutboxStatus | null;
};

/** The delivery log, the latest first: to whom, why, what happened. Never the subject or the text. */
export async function listEmailDeliveries(principal: Principal, pagination: Pagination, status?: EmailDeliveryStatus): Promise<Page<EmailDeliveryItem>> {
  assertAdministrator(principal);
  const where = status ? { status } : {};
  const [rows, total] = await Promise.all([
    getDb().emailDelivery.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      ...toSkipTake(pagination),
      select: {
        id: true,
        category: true,
        template: true,
        recipientEmail: true,
        status: true,
        attempts: true,
        lastError: true,
        createdAt: true,
        lastAttemptAt: true,
        sentAt: true,
        eventId: true,
        event: { select: { status: true } },
      },
    }),
    getDb().emailDelivery.count({ where }),
  ]);
  return buildPage(
    rows.map(({ event, ...row }) => ({ ...row, eventStatus: event?.status ?? null })),
    total,
    pagination,
  );
}

/**
 * Starts a failed event again, on an administrator's decision, with a fresh
 * count of attempts. Its handler is idempotent: what already happened
 * (document, notification, e-mail already sent) is not done twice. The
 * decision is audited with the event's last error.
 */
export async function retryFailedEvent(principal: Principal, eventId: string, now: Date = new Date()): Promise<void> {
  assertAdministrator(principal);
  if (!UUID.test(eventId)) throw new NotFoundError();
  await withTransaction(async (tx) => {
    const event = await tx.outboxEvent.findUnique({ where: { id: eventId }, select: { id: true, type: true, status: true, attempts: true, lastError: true } });
    if (!event) throw new NotFoundError();
    const { count } = await tx.outboxEvent.updateMany({
      where: { id: event.id, status: "FAILED" },
      data: { status: "PENDING", attempts: 0, availableAt: now, lockedAt: null },
    });
    if (count !== 1) throw new ConflictError("Cet événement n’est plus en échec. Rechargez la page.");
    await recordAudit(tx, {
      actorId: principal.userId,
      action: "notifications.event.retried",
      entityType: "outbox_event",
      entityId: event.id,
      metadata: { type: event.type, attempts: event.attempts, lastError: event.lastError ?? "" },
    });
  });
}
