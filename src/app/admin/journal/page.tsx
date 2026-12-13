import type { Metadata } from "next";
import Link from "next/link";
import { requireAdministrator } from "@/app/_auth/session";
import { fill, getI18n } from "@/app/_i18n/locale";
import { translateServerMessage } from "@/app/_i18n/server-messages";
import { AccountShell, Panel } from "@/app/_ui/account-shell";
import { ValidationError } from "@/core/errors/app-error";
import { paginationSchema } from "@/core/pagination/pagination";
import { formatDateTime } from "@/core/time/display-time";
import { AUDIT_EXPORT_LIMIT, listAuditEntityTypes, listAuditEntries } from "@/modules/operations";
import { readJournalParams } from "./params";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.operations.journal.title };
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const PAGE_SIZE = 50;

/**
 * The audit log (lot 23): every sensitive action with its author, its object,
 * its date and its reason, filtered by period, action, object and author,
 * and exported with the same criteria. Read only.
 */
export default async function AuditJournalPage({ searchParams }: { searchParams: SearchParams }) {
  const principal = await requireAdministrator();
  const { locale, t } = await getI18n();
  const words = t.operations.journal;
  const params = await searchParams;

  let read;
  try {
    read = readJournalParams(params);
  } catch (error) {
    if (!(error instanceof ValidationError)) throw error;
    return (
      <AccountShell space="admin" active="audit" title={words.title} lead={words.lead}>
        <p role="alert" className="rounded-xl border border-brand-orange bg-brand-orange-tint p-3 text-sm font-semibold">
          {words.invalid} {translateServerMessage(error.message, locale)}
        </p>
        <Link href="/admin/journal" className="text-link text-sm">
          {words.reset}
        </Link>
      </AccountShell>
    );
  }
  const pageParam = Array.isArray(params.page) ? params.page[0] : params.page;
  const parsedPage = paginationSchema.safeParse({ page: pageParam ?? 1, pageSize: PAGE_SIZE });
  const pagination = parsedPage.success ? parsedPage.data : { page: 1, pageSize: PAGE_SIZE };
  const [page, entityTypes] = await Promise.all([listAuditEntries(principal, read.period, read.filters, pagination), listAuditEntityTypes(principal)]);
  const pages = Math.max(1, Math.ceil(page.total / PAGE_SIZE));
  const hrefFor = (number: number) => {
    const query = new URLSearchParams(read.query);
    if (number > 1) query.set("page", String(number));
    const text = query.toString();
    return text ? `/admin/journal?${text}` : "/admin/journal";
  };
  const exportQuery = read.query.toString();

  return (
    <AccountShell space="admin" active="audit" title={words.title} lead={words.lead}>
      <Panel id="criteres" title={words.apply}>
        <form method="get" action="/admin/journal" className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="du" className="field-label">
                {words.from}
              </label>
              <input id="du" name="du" type="date" defaultValue={read.period.firstDay} className="field-input" />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="au" className="field-label">
                {words.to}
              </label>
              <input id="au" name="au" type="date" defaultValue={read.period.lastDay} className="field-input" />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="objet" className="field-label">
                {words.entityType}
              </label>
              <select id="objet" name="objet" defaultValue={read.filters.entityType ?? ""} className="field-input">
                <option value="">{words.allTypes}</option>
                {entityTypes.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="action" className="field-label">
                {words.action}
              </label>
              <input id="action" name="action" maxLength={100} defaultValue={read.filters.action ?? ""} aria-describedby="action-aide" className="field-input" />
              <p id="action-aide" className="text-xs text-ink-soft">
                {words.actionHint}
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="id" className="field-label">
                {words.entityId}
              </label>
              <input id="id" name="id" maxLength={100} defaultValue={read.filters.entityId ?? ""} className="field-input" />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="auteur" className="field-label">
                {words.actor}
              </label>
              <input id="auteur" name="auteur" maxLength={100} defaultValue={read.filters.actor ?? ""} aria-describedby="auteur-aide" className="field-input" />
              <p id="auteur-aide" className="text-xs text-ink-soft">
                {words.actorHint}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className="btn btn-primary">
              {words.apply}
            </button>
            <Link href="/admin/journal" className="text-link text-sm">
              {words.reset}
            </Link>
            <a href={exportQuery ? `/admin/journal/export?${exportQuery}` : "/admin/journal/export"} className="btn btn-secondary">
              {words.export}
            </a>
          </div>
          <p className="text-xs text-ink-soft">{fill(words.exportNote, { limit: String(AUDIT_EXPORT_LIMIT) })}</p>
        </form>
      </Panel>

      <Panel id="traces" title={fill(words.count, { count: String(page.total) })}>
        <p className="text-xs text-ink-soft">{words.masked}</p>
        {page.items.length === 0 ? (
          <p className="text-sm">{words.empty}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[56rem] text-left text-sm">
              <caption className="sr-only">{words.title}</caption>
              <thead>
                <tr className="border-b border-line">
                  {[words.date, words.author, words.what, words.object, words.reasonColumn, words.details].map((label) => (
                    <th key={label} scope="col" className="py-2 pr-4 font-semibold">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {page.items.map((entry) => (
                  <tr key={entry.id} className="border-b border-line align-top">
                    <td className="py-2 pr-4 whitespace-nowrap">{formatDateTime(entry.createdAt, locale)}</td>
                    <td className="py-2 pr-4">{entry.actor ? `${entry.actor.fullName} (${entry.actor.email})` : words.platform}</td>
                    <td className="py-2 pr-4">
                      <code className="text-xs">{entry.action}</code>
                    </td>
                    <td className="py-2 pr-4">
                      <span className="block">{entry.entityType}</span>
                      <code className="block break-all text-xs text-ink-soft">{entry.entityId}</code>
                    </td>
                    <td className="py-2 pr-4 whitespace-pre-line">{entry.reason ?? "—"}</td>
                    <td className="py-2 pr-4">
                      <code className="block max-w-md break-all text-xs text-ink-soft">{JSON.stringify(entry.metadata)}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 && (
          <nav aria-label={words.title} className="flex items-center gap-4 text-sm">
            {pagination.page > 1 && (
              <Link href={hrefFor(pagination.page - 1)} className="text-link">
                ←
              </Link>
            )}
            <span>
              {pagination.page} / {pages}
            </span>
            {pagination.page < pages && (
              <Link href={hrefFor(pagination.page + 1)} className="text-link">
                →
              </Link>
            )}
          </nav>
        )}
      </Panel>
    </AccountShell>
  );
}
