import type { Metadata } from "next";
import Link from "next/link";
import { requireAdministrator } from "@/app/_auth/session";
import { countLabel, fill, getI18n } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";
import { Icon } from "@/app/_ui/icons";
import { Badge } from "@/app/_ui/vehicle-card";
import { paginationSchema } from "@/core/pagination/pagination";
import { formatDate } from "@/core/time/display-time";
import type { SellerApplicationStatus } from "@/generated/prisma/client";
import { countApplicationsByStatus, listApplications } from "@/modules/admissions";
import { applicationTone } from "./status-tone";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.admin.review.listTitle };
}

const STATUSES: SellerApplicationStatus[] = ["RECEIVED", "IN_REVIEW", "INFO_REQUESTED", "ACCEPTED", "REJECTED"];

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function ApplicationsPage({ searchParams }: { searchParams: SearchParams }) {
  const principal = await requireAdministrator();
  const { locale, t } = await getI18n();
  const words = t.admin.review;

  const params = await searchParams;
  const search = first(params.q)?.trim() ?? "";
  const statusParam = first(params.etat);
  const status = STATUSES.find((value) => value === statusParam);
  const parsedPage = paginationSchema.safeParse({ page: first(params.page) ?? 1, pageSize: 20 });
  const pagination = parsedPage.success ? parsedPage.data : { page: 1, pageSize: 20 };

  const [page, counts] = await Promise.all([
    listApplications(principal, { search: search || undefined, status }, pagination),
    countApplicationsByStatus(principal),
  ]);
  const filtered = Boolean(search || status);

  const hrefFor = (changes: { page?: number; etat?: string | null }) => {
    const query = new URLSearchParams();
    if (search) query.set("q", search);
    const nextStatus = changes.etat === undefined ? status : changes.etat;
    if (nextStatus) query.set("etat", nextStatus);
    if (changes.page && changes.page > 1) query.set("page", String(changes.page));
    const text = query.toString();
    return `/admin/candidatures${text ? `?${text}` : ""}`;
  };

  return (
    <AccountShell space="admin" active="applications" title={words.listTitle} lead={words.listLead}>
      <section aria-label={words.searchLabel} className="card flex flex-col gap-4 p-5">
        <form method="get" action="/admin/candidatures" className="flex flex-col gap-3 md:flex-row md:items-end">
          <div className="flex flex-1 flex-col gap-1.5">
            <label htmlFor="q" className="field-label">
              {words.searchLabel}
            </label>
            <input id="q" name="q" type="search" defaultValue={search} placeholder={words.searchHint} className="field-input" />
          </div>
          <div className="flex flex-col gap-1.5 md:w-56">
            <label htmlFor="etat" className="field-label">
              {words.statusLabel}
            </label>
            <select id="etat" name="etat" defaultValue={status ?? ""} className="field-input">
              <option value="">{words.allStatuses}</option>
              {STATUSES.map((value) => (
                <option key={value} value={value}>
                  {t.admin.applicationStatus[value]} ({counts[value]})
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn btn-primary">
            <Icon name="search" className="size-4" />
            {words.apply}
          </button>
        </form>
        <ul className="flex flex-wrap gap-2" aria-label={words.statusLabel}>
          {STATUSES.map((value) => (
            <li key={value}>
              <Link
                href={hrefFor({ etat: status === value ? null : value, page: 1 })}
                aria-current={status === value ? "true" : undefined}
                className={`inline-flex min-h-9 items-center gap-2 rounded-full border px-3 text-sm font-semibold ${
                  status === value ? "border-brand-navy bg-brand-navy text-surface" : "border-line bg-surface hover:border-brand-navy"
                }`}
              >
                {t.admin.applicationStatus[value]}
                <span className="font-normal">{counts[value]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="resultats" className="card flex flex-col gap-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="resultats" className="text-lg font-bold">
            {countLabel(page.total, words.resultCount, locale)}
          </h2>
          {filtered && (
            <Link href="/admin/candidatures" className="text-link text-sm">
              {words.reset}
            </Link>
          )}
        </div>

        {page.items.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line bg-surface-muted p-8 text-center">
            <Icon name="inbox" className="size-8" />
            <p className="font-semibold">{filtered ? words.empty : words.emptyAll}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-soft">
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.company}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.contact}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.status}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.received}</th>
                  <th scope="col" className="py-2 font-semibold">{words.columns.notes}</th>
                </tr>
              </thead>
              <tbody>
                {page.items.map((item) => (
                  <tr key={item.id} className="border-b border-line last:border-b-0">
                    <th scope="row" className="py-3 pr-4 font-bold">
                      <Link href={`/admin/candidatures/${item.id}`} className="text-link">
                        {item.companyName}
                      </Link>
                    </th>
                    <td className="py-3 pr-4">
                      <span className="block break-all">{item.email}</span>
                      <span className="block text-ink-soft">{item.phone}</span>
                    </td>
                    <td className="py-3 pr-4">
                      <Badge tone={applicationTone(item.status)}>{t.admin.applicationStatus[item.status]}</Badge>
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4">{formatDate(item.createdAt, locale)}</td>
                    <td className="py-3">{item.noteCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
    </AccountShell>
  );
}
