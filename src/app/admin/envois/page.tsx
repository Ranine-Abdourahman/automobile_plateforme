import type { Metadata } from "next";
import Link from "next/link";
import { requireAdministrator } from "@/app/_auth/session";
import { fill, getI18n } from "@/app/_i18n/locale";
import { ActionButton } from "@/app/_ui/action-button";
import { AccountShell, Panel, StatCard } from "@/app/_ui/account-shell";
import { Badge } from "@/app/_ui/vehicle-card";
import { getEnv } from "@/core/config/env";
import { paginationSchema } from "@/core/pagination/pagination";
import { formatDateTime } from "@/core/time/display-time";
import type { EmailDeliveryStatus } from "@/generated/prisma/client";
import { getDeliveryOverview, listEmailDeliveries, listFailedEvents } from "@/modules/notifications";
import { retryEventAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.sending.title };
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const EMAIL_STATUSES: EmailDeliveryStatus[] = ["FAILED", "PENDING", "SENT"];

/**
 * Sending and background tasks (lot 21): the state of the outbox, the failed
 * events with their last error and a retry, and the delivery log of the
 * e-mails. No payload and no text of an e-mail is shown: none is kept.
 */
export default async function SendingPage({ searchParams }: { searchParams: SearchParams }) {
  const principal = await requireAdministrator();
  const { locale, t } = await getI18n();
  const words = t.sending;
  const params = await searchParams;
  const statusParam = first(params.etat);
  const status = EMAIL_STATUSES.find((value) => value === statusParam);
  const parsedPage = paginationSchema.safeParse({ page: first(params.page) ?? 1, pageSize: 30 });
  const pagination = parsedPage.success ? parsedPage.data : { page: 1, pageSize: 30 };

  const [overview, failed, log] = await Promise.all([
    getDeliveryOverview(principal),
    listFailedEvents(principal, { page: 1, pageSize: 50 }),
    listEmailDeliveries(principal, pagination, status),
  ]);
  const hrefFor = (next: { status?: EmailDeliveryStatus | null; page?: number }) => {
    const query = new URLSearchParams();
    const chosen = next.status === undefined ? status : next.status;
    if (chosen) query.set("etat", chosen);
    if (next.page && next.page > 1) query.set("page", String(next.page));
    const text = query.toString();
    return text ? `/admin/envois?${text}#journal` : "/admin/envois#journal";
  };
  const actionWords = { pending: t.common.pending, cancel: t.form.cancel, errorPrefix: t.common.errorPrefix };

  return (
    <AccountShell space="admin" active="sending" title={words.title} lead={words.lead}>
      <p className={`rounded-xl border p-3 text-sm font-semibold ${getEnv().MAIL_TRANSPORT === "smtp" ? "border-brand-blue bg-brand-blue-tint" : "border-brand-navy bg-brand-orange-tint"}`}>
        {getEnv().MAIL_TRANSPORT === "smtp" ? words.mailOn : words.mailOff}
      </p>

      <Panel title={words.eventsTitle} id="evenements">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label={words.eventStatuses.PENDING} value={overview.events.PENDING} icon="inbox" />
          <StatCard label={words.eventStatuses.PROCESSING} value={overview.events.PROCESSING} icon="send" />
          <StatCard label={words.eventStatuses.DONE} value={overview.events.DONE} icon="list" />
          <StatCard label={words.eventStatuses.FAILED} value={overview.events.FAILED} icon="alert" />
        </div>
        <p className="text-sm">{overview.oldestPendingSince ? fill(words.oldestPending, { date: formatDateTime(overview.oldestPendingSince, locale) }) : words.nonePending}</p>
        {overview.staleLocks > 0 && <p className="text-sm font-semibold">{fill(words.staleLocks, { count: overview.staleLocks })}</p>}
      </Panel>

      <Panel title={words.failedTitle} id="echecs">
        <p className="text-sm text-ink-soft">{words.failedLead}</p>
        {failed.items.length === 0 ? (
          <p className="text-sm">{words.noFailed}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {failed.items.map((event) => (
              <li key={event.id} className="flex flex-col gap-2 rounded-xl border border-line p-3 text-sm">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-mono font-semibold [overflow-wrap:anywhere]">{event.type}</span>
                  <Badge tone="orange">{fill(words.attempts, { count: event.attempts })}</Badge>
                  <span className="text-ink-soft">{fill(words.createdOn, { date: formatDateTime(event.createdAt, locale) })}</span>
                </div>
                {event.lastError && (
                  <p className="text-ink-soft [overflow-wrap:anywhere]">
                    <span className="font-semibold text-brand-navy">{words.lastError} </span>
                    <span className="font-mono text-xs">{event.lastError}</span>
                  </p>
                )}
                <ActionButton
                  action={retryEventAction.bind(null, event.id)}
                  label={words.retry}
                  confirm={{ title: words.retry, body: words.retryNote, confirmLabel: words.retry }}
                  words={actionWords}
                />
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title={words.logTitle} id="journal">
        <p className="text-sm text-ink-soft">{words.logLead}</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard label={words.emailStatuses.SENT} value={overview.emails.SENT} icon="check" />
          <StatCard label={words.emailStatuses.FAILED} value={overview.emails.FAILED} icon="alert" />
          <StatCard label={words.emailStatuses.PENDING} value={overview.emails.PENDING} icon="inbox" />
        </div>
        <nav aria-label={words.logTitle} className="flex flex-wrap gap-2">
          {[null, ...EMAIL_STATUSES].map((value) => {
            const current = (value ?? undefined) === status;
            return (
              <Link
                key={value ?? "all"}
                href={hrefFor({ status: value, page: 1 })}
                aria-current={current ? "page" : undefined}
                className={`flex min-h-10 items-center rounded-full px-4 text-sm font-semibold ${current ? "bg-brand-navy text-surface" : "border border-line bg-surface text-brand-navy hover:bg-brand-blue-tint"}`}
              >
                {value ? words.emailStatuses[value] : words.filterAll}
              </Link>
            );
          })}
        </nav>
        {log.items.length === 0 ? (
          <p className="text-sm">{words.noLog}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {log.items.map((line) => (
              <li key={line.id} className="flex flex-col gap-1 rounded-xl border border-line p-3 text-sm">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Badge tone={line.status === "SENT" ? "blue" : line.status === "FAILED" ? "orange" : "neutral"}>{words.emailStatuses[line.status]}</Badge>
                  <Badge tone={line.category === "SECURITY" ? "navy" : "neutral"}>{words.categories[line.category]}</Badge>
                  <span className="font-mono text-xs [overflow-wrap:anywhere]">{line.template}</span>
                </div>
                <p className="[overflow-wrap:anywhere]">
                  <span className="font-semibold">{words.recipient} </span>
                  {line.recipientEmail}
                </p>
                <p className="text-ink-soft">
                  {line.sentAt
                    ? fill(words.sentOn, { date: formatDateTime(line.sentAt, locale) })
                    : line.lastAttemptAt
                      ? fill(words.attemptedOn, { date: formatDateTime(line.lastAttemptAt, locale) })
                      : formatDateTime(line.createdAt, locale)}
                  {" · "}
                  {fill(words.attempts, { count: line.attempts })}
                  {line.status !== "SENT" && line.eventStatus === "PENDING" && ` · ${words.eventPending}`}
                  {line.status !== "SENT" && line.eventStatus === "FAILED" && ` · ${words.eventFailed}`}
                </p>
                {line.lastError && line.status !== "SENT" && <p className="font-mono text-xs text-ink-soft [overflow-wrap:anywhere]">{line.lastError}</p>}
              </li>
            ))}
          </ul>
        )}
        {log.pageCount > 1 && (
          <nav aria-label={fill(t.notifications.pageOf, { page: log.page, count: log.pageCount })} className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-sm">
            <span>{fill(t.notifications.pageOf, { page: log.page, count: log.pageCount })}</span>
            <span className="flex gap-2">
              {log.page > 1 && (
                <Link href={hrefFor({ page: log.page - 1 })} className="btn btn-secondary">
                  {t.notifications.previous}
                </Link>
              )}
              {log.page < log.pageCount && (
                <Link href={hrefFor({ page: log.page + 1 })} className="btn btn-secondary">
                  {t.notifications.next}
                </Link>
              )}
            </span>
          </nav>
        )}
      </Panel>
    </AccountShell>
  );
}
