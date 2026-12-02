import type { Metadata } from "next";
import Link from "next/link";
import { requireAdministrator } from "@/app/_auth/session";
import { countLabel, fill, getI18n } from "@/app/_i18n/locale";
import { AccountShell } from "@/app/_ui/account-shell";
import { Icon } from "@/app/_ui/icons";
import { Badge } from "@/app/_ui/vehicle-card";
import { paginationSchema } from "@/core/pagination/pagination";
import { formatDate } from "@/core/time/display-time";
import type { SellerCompanyStatus } from "@/generated/prisma/client";
import { countSellerFilesByStatus, listSellerFiles } from "@/modules/admissions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.admin.sellerFiles.listTitle };
}

const STATUSES: SellerCompanyStatus[] = ["PENDING_VALIDATION", "REGISTRATION_IN_PROGRESS", "CHANGES_REQUESTED", "ACTIVE", "SUSPENDED", "REJECTED"];
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function SellerFilesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const principal = await requireAdministrator();
  const { locale, t } = await getI18n();
  const words = t.admin.sellerFiles;
  const params = await searchParams;
  const status = STATUSES.find((value) => value === first(params.etat));
  const parsed = paginationSchema.safeParse({ page: first(params.page) ?? 1, pageSize: 20 });
  const pagination = parsed.success ? parsed.data : { page: 1, pageSize: 20 };
  const [page, counts] = await Promise.all([listSellerFiles(principal, { status }, pagination), countSellerFilesByStatus(principal)]);
  const href = (changes: { etat?: string | null; page?: number }) => {
    const query = new URLSearchParams();
    const next = changes.etat === undefined ? status : changes.etat;
    if (next) query.set("etat", next);
    if (changes.page && changes.page > 1) query.set("page", String(changes.page));
    return `/admin/vendeurs${query.size ? `?${query}` : ""}`;
  };

  return (
    <AccountShell space="admin" active="sellers" title={words.listTitle} lead={words.listLead}>
      <ul className="flex flex-wrap gap-2" aria-label={t.admin.review.statusLabel}>
        {STATUSES.map((value) => (
          <li key={value}>
            <Link
              href={href({ etat: status === value ? null : value, page: 1 })}
              aria-current={status === value ? "true" : undefined}
              className={`inline-flex min-h-9 items-center gap-2 rounded-full border px-3 text-sm font-semibold ${
                status === value ? "border-brand-navy bg-brand-navy text-surface" : "border-line bg-surface hover:border-brand-navy"
              }`}
            >
              {t.seller.status[value].label}
              <span className="font-normal">{counts[value]}</span>
            </Link>
          </li>
        ))}
      </ul>

      <section aria-labelledby="dossiers" className="card flex flex-col gap-4 p-5 sm:p-6">
        <h2 id="dossiers" className="text-lg font-bold">
          {countLabel(page.total, { one: "dossier", other: "dossiers" }, locale)}
        </h2>
        {page.items.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line bg-surface-muted p-8 text-center">
            <Icon name="building" className="size-8" />
            <p className="font-semibold">{words.empty}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-soft">
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.company}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.email}</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">{words.columns.status}</th>
                  <th scope="col" className="py-2 font-semibold">{words.columns.submitted}</th>
                </tr>
              </thead>
              <tbody>
                {page.items.map((item) => (
                  <tr key={item.id} className="border-b border-line last:border-b-0">
                    <th scope="row" className="py-3 pr-4 font-bold">
                      <Link href={`/admin/vendeurs/${item.id}`} className="text-link">
                        {item.legalName}
                      </Link>
                    </th>
                    <td className="break-all py-3 pr-4">{item.contactEmail}</td>
                    <td className="py-3 pr-4">
                      <Badge tone={item.status === "PENDING_VALIDATION" ? "orange" : item.status === "ACTIVE" ? "navy" : "neutral"}>
                        {t.seller.status[item.status].label}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap py-3">{item.submittedAt ? formatDate(item.submittedAt, locale) : words.notSubmitted}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {page.pageCount > 1 && (
          <nav aria-label={fill(t.admin.review.pageOf, { page: page.page, count: page.pageCount })} className="flex justify-end gap-2 border-t border-line pt-4">
            {page.page > 1 && (
              <Link href={href({ page: page.page - 1 })} className="btn btn-secondary">
                {t.admin.review.previous}
              </Link>
            )}
            {page.page < page.pageCount && (
              <Link href={href({ page: page.page + 1 })} className="btn btn-secondary">
                {t.admin.review.next}
              </Link>
            )}
          </nav>
        )}
      </section>
    </AccountShell>
  );
}
