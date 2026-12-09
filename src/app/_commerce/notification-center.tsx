import Link from "next/link";
import { type Dictionary, type Locale, fill } from "@/app/_i18n/locale";
import type { Space } from "@/app/_ui/account-shell";
import { Icon } from "@/app/_ui/icons";
import { NOTIFICATIONS_PATH, describeNotification } from "@/app/_ui/notification-text";
import { Badge } from "@/app/_ui/vehicle-card";
import { paginationSchema } from "@/core/pagination/pagination";
import { formatDateTime } from "@/core/time/display-time";
import type { Principal } from "@/modules/identity";
import { countUnreadNotifications, listNotifications } from "@/modules/notifications";
import { markAllNotificationsReadAction, markNotificationReadAction, openNotificationAction } from "./notification-actions";

export type NotificationSearch = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const UNREAD_FILTER = "non-lues";

/**
 * The notification centre of a space (lot 21): the reader's notifications,
 * the latest first, unread ones marked in words. Showing the list marks
 * nothing as read: a notification is read when it is opened or marked, and
 * all of them only on request. Every action is a plain form and works without
 * scripts.
 */
export async function NotificationCenter({
  principal,
  space,
  search,
  locale,
  t,
}: {
  principal: Principal;
  space: Space;
  search: NotificationSearch;
  locale: Locale;
  t: Dictionary;
}) {
  const words = t.notifications;
  const filter = first(search.filtre) === UNREAD_FILTER ? "unread" : "all";
  const parsedPage = paginationSchema.safeParse({ page: first(search.page) ?? 1, pageSize: 20 });
  const pagination = parsedPage.success ? parsedPage.data : { page: 1, pageSize: 20 };
  const [page, unread] = await Promise.all([listNotifications(principal, pagination, filter), countUnreadNotifications(principal)]);

  const base = NOTIFICATIONS_PATH[space];
  const hrefFor = (next: { filter?: "all" | "unread"; page?: number }) => {
    const query = new URLSearchParams();
    if ((next.filter ?? filter) === "unread") query.set("filtre", UNREAD_FILTER);
    if (next.page && next.page > 1) query.set("page", String(next.page));
    const text = query.toString();
    return text ? `${base}?${text}` : base;
  };
  const tab = (value: "all" | "unread", label: string) => (
    <Link
      href={hrefFor({ filter: value })}
      aria-current={filter === value ? "page" : undefined}
      className={`flex min-h-10 items-center rounded-full px-4 text-sm font-semibold ${filter === value ? "bg-brand-navy text-surface" : "border border-line bg-surface text-brand-navy hover:bg-brand-blue-tint"}`}
    >
      {label}
    </Link>
  );

  return (
    <section aria-label={words.title} className="card flex flex-col gap-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label={words.filterLabel} className="flex flex-wrap gap-2">
          {tab("all", words.filterAll)}
          {tab("unread", `${words.filterUnread} (${unread})`)}
        </nav>
        {unread > 0 && (
          <form action={markAllNotificationsReadAction}>
            <button type="submit" className="btn btn-secondary min-h-10 px-3 py-1.5 text-sm">
              {words.markAllRead}
            </button>
          </form>
        )}
      </div>

      {page.items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line bg-surface-muted p-8 text-center">
          <Icon name="bell" className="size-8" />
          <p className="font-semibold">{filter === "unread" ? words.emptyUnread : words.empty}</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {page.items.map((notification) => {
            const { text } = describeNotification(space, notification, t);
            const isUnread = notification.readAt === null;
            return (
              <li
                key={notification.id}
                className={`flex flex-col gap-2 rounded-xl border p-3 text-sm sm:flex-row sm:items-center sm:justify-between ${isUnread ? "border-brand-blue bg-brand-blue-tint" : "border-line"}`}
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {isUnread && <Badge tone="orange">{words.unread}</Badge>}
                    <span className="text-xs text-ink-soft">{formatDateTime(notification.createdAt, locale)}</span>
                  </div>
                  <form action={openNotificationAction.bind(null, notification.id)}>
                    <button type="submit" className={`text-link text-left [overflow-wrap:anywhere] ${isUnread ? "font-bold" : "font-semibold"}`}>
                      {text}
                    </button>
                  </form>
                </div>
                {isUnread && (
                  <form action={markNotificationReadAction.bind(null, notification.id)} className="shrink-0">
                    <button type="submit" className="btn btn-secondary min-h-10 px-3 py-1.5 text-sm">
                      {words.markRead}
                    </button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {page.pageCount > 1 && (
        <nav aria-label={fill(words.pageOf, { page: page.page, count: page.pageCount })} className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-sm">
          <span>{fill(words.pageOf, { page: page.page, count: page.pageCount })}</span>
          <span className="flex gap-2">
            {page.page > 1 && (
              <Link href={hrefFor({ page: page.page - 1 })} className="btn btn-secondary">
                {words.previous}
              </Link>
            )}
            {page.page < page.pageCount && (
              <Link href={hrefFor({ page: page.page + 1 })} className="btn btn-secondary">
                {words.next}
              </Link>
            )}
          </span>
        </nav>
      )}
    </section>
  );
}
