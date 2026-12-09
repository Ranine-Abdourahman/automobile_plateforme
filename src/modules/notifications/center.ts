import { getDb } from "@/core/db/client";
import { NotFoundError, UnauthorizedError } from "@/core/errors/app-error";
import { type Page, type Pagination, buildPage, toSkipTake } from "@/core/pagination/pagination";
import { type Principal, assertAdministrator } from "@/modules/identity";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type NotificationReader = { userId: string; space: "customer" | "seller" | "admin" };

/**
 * Who reads a notification centre: a customer, a seller (whatever the state of
 * the company: a seller waiting for validation is told about the file), or an
 * administrator who passed the second factor. Each reads only their own.
 */
export function readerOf(principal: Principal): NotificationReader {
  if (principal.kind === "customer") return { userId: principal.userId, space: "customer" };
  if (principal.kind === "seller") return { userId: principal.userId, space: "seller" };
  if (principal.kind === "anonymous") throw new UnauthorizedError();
  if (principal.kind === "admin") {
    assertAdministrator(principal);
    return { userId: principal.userId, space: "admin" };
  }
  throw new NotFoundError();
}

export type NotificationItem = {
  id: string;
  type: string;
  params: Record<string, string>;
  createdAt: Date;
  readAt: Date | null;
};

function paramsOf(value: unknown): Record<string, string> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
}

/** The number of notifications the reader has not read yet. */
export async function countUnreadNotifications(principal: Principal): Promise<number> {
  const reader = readerOf(principal);
  return getDb().notification.count({ where: { recipientId: reader.userId, readAt: null } });
}

/** The reader's notifications, the latest first. Reading the list marks nothing as read. */
export async function listNotifications(principal: Principal, pagination: Pagination, filter: "all" | "unread" = "all"): Promise<Page<NotificationItem>> {
  const reader = readerOf(principal);
  const where = { recipientId: reader.userId, ...(filter === "unread" ? { readAt: null } : {}) };
  const [rows, total] = await Promise.all([
    getDb().notification.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      ...toSkipTake(pagination),
      select: { id: true, type: true, params: true, createdAt: true, readAt: true },
    }),
    getDb().notification.count({ where }),
  ]);
  return buildPage(
    rows.map((row) => ({ ...row, params: paramsOf(row.params) })),
    total,
    pagination,
  );
}

/**
 * Marks one notification as read, for its reader only. A notification of
 * someone else is answered as one that does not exist. Reading it twice keeps
 * the first date.
 */
export async function markNotificationRead(principal: Principal, notificationId: string, now: Date = new Date()): Promise<NotificationItem> {
  const reader = readerOf(principal);
  if (!UUID.test(notificationId)) throw new NotFoundError();
  const row = await getDb().notification.findFirst({
    where: { id: notificationId, recipientId: reader.userId },
    select: { id: true, type: true, params: true, createdAt: true, readAt: true },
  });
  if (!row) throw new NotFoundError();
  if (row.readAt === null) {
    await getDb().notification.updateMany({ where: { id: row.id, recipientId: reader.userId, readAt: null }, data: { readAt: now } });
  }
  return { ...row, params: paramsOf(row.params), readAt: row.readAt ?? now };
}

/** Marks every notification of the reader as read: only when the reader asks for it. */
export async function markAllNotificationsRead(principal: Principal, now: Date = new Date()): Promise<number> {
  const reader = readerOf(principal);
  const { count } = await getDb().notification.updateMany({ where: { recipientId: reader.userId, readAt: null }, data: { readAt: now } });
  return count;
}
