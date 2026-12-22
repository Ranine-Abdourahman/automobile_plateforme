import { getDb } from "@/core/db/client";
import type { Prisma } from "@/core/db/client";
import { ValidationError } from "@/core/errors/app-error";
import { XLSX_CONTENT_TYPE, type XlsxCell, writeXlsx } from "@/core/export/xlsx";
import { languageOf } from "@/core/i18n/language";
import { type Page, type Pagination, buildPage, toSkipTake } from "@/core/pagination/pagination";
import { currentBrandName } from "@/core/settings/platform-identity";
import { DISPLAY_TIME_ZONE, formatDateTime } from "@/core/time/display-time";
import { type Principal, assertAdministrator } from "@/modules/identity";
import type { Period } from "@/modules/reports";
import { AUDIT_WORDS as WORDS } from "./audit-words";

/** What the journal can be narrowed to, besides the period. */
export type AuditFilters = {
  /** Part of the action: "finance." lists every financial action. */
  action?: string;
  entityType?: string;
  /** Exact identifier or reference of the object. */
  entityId?: string;
  /** Part of the author's e-mail address, or "platform" for the actions of the platform itself. */
  actor?: string;
};

export type AuditEntryItem = {
  id: string;
  createdAt: Date;
  action: string;
  entityType: string;
  entityId: string;
  reason: string | null;
  metadata: unknown;
  actor: { fullName: string; email: string; role: string } | null;
};

/**
 * Keys whose value is never shown, whatever wrote them. The audit log is meant
 * to hold no secret (`recordAudit`); this is the second lock, on the way out.
 */
const SECRET_KEY = /password|secret|token|hash|ciphertext|otp|recovery/i;
export const MASKED = "[masqué]";

export function redactSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSecrets);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, SECRET_KEY.test(key) ? MASKED : redactSecrets(inner)]));
  }
  return value;
}

export const AUDIT_FILTER_MESSAGES = {
  tooLong: "Un critère de recherche ne peut pas dépasser 100 caractères.",
} as const;

function whereOf(period: Period, filters: AuditFilters): Prisma.AuditLogWhereInput {
  for (const value of Object.values(filters)) {
    if (typeof value === "string" && value.length > 100) throw new ValidationError(AUDIT_FILTER_MESSAGES.tooLong);
  }
  const action = filters.action?.trim();
  const entityType = filters.entityType?.trim();
  const entityId = filters.entityId?.trim();
  const actor = filters.actor?.trim().toLowerCase();
  return {
    createdAt: { gte: period.from, lt: period.to },
    ...(action ? { action: { contains: action } } : {}),
    ...(entityType ? { entityType } : {}),
    ...(entityId ? { entityId } : {}),
    ...(actor === "platform" ? { actorId: null } : actor ? { actor: { is: { email: { contains: actor } } } } : {}),
  };
}

const SELECT = {
  id: true,
  createdAt: true,
  action: true,
  entityType: true,
  entityId: true,
  reason: true,
  metadata: true,
  actor: { select: { fullName: true, email: true, role: true } },
} satisfies Prisma.AuditLogSelect;

/**
 * The audit log for the team (lot 23): who did what, on what, when and why,
 * newest first. Read only: an audit row is never changed nor deleted.
 */
export async function listAuditEntries(principal: Principal, period: Period, filters: AuditFilters, pagination: Pagination): Promise<Page<AuditEntryItem>> {
  assertAdministrator(principal);
  const where = whereOf(period, filters);
  const db = getDb();
  const [rows, total] = await Promise.all([
    db.auditLog.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], ...toSkipTake(pagination), select: SELECT }),
    db.auditLog.count({ where }),
  ]);
  return buildPage(
    rows.map((row) => ({ ...row, metadata: redactSecrets(row.metadata) })),
    total,
    pagination,
  );
}

/** The kinds of objects the journal holds, for the filter. */
export async function listAuditEntityTypes(principal: Principal): Promise<string[]> {
  assertAdministrator(principal);
  const rows = await getDb().auditLog.findMany({ distinct: ["entityType"], select: { entityType: true }, orderBy: { entityType: "asc" } });
  return rows.map((row) => row.entityType);
}

/** Most rows an export carries; a longer period is cut, and the file says so. */
export const AUDIT_EXPORT_LIMIT = 50_000;


/**
 * The journal of a period as an Excel file (lot 23, operational export): the
 * period, the filters, the date of generation and who may read it come first.
 */
export async function exportAuditEntries(
  principal: Principal,
  period: Period,
  filters: AuditFilters,
  locale: string,
  now: Date = new Date(),
): Promise<{ data: Buffer; contentType: string; fileName: string }> {
  assertAdministrator(principal);
  const words = WORDS[languageOf(locale)];
  const rows = await getDb().auditLog.findMany({
    where: whereOf(period, filters),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: AUDIT_EXPORT_LIMIT + 1,
    select: SELECT,
  });
  const truncated = rows.length > AUDIT_EXPORT_LIMIT;
  const kept = rows.slice(0, AUDIT_EXPORT_LIMIT);
  const chosen = (Object.keys(words.filterNames) as (keyof AuditFilters)[])
    .filter((name) => filters[name]?.trim())
    .map((name) => `${words.filterNames[name]} : ${filters[name]?.trim()}`);
  const bold = (text: string): XlsxCell => ({ text, bold: true });
  const header: XlsxCell[][] = [
    [bold(`${await currentBrandName()} — ${words.title}`)],
    [bold(words.period), words.periodText(period)],
    [bold(words.filters), chosen.length > 0 ? chosen.join(" ; ") : words.none],
    [bold(words.generatedAt), `${formatDateTime(now, locale)} (${DISPLAY_TIME_ZONE})`],
    [bold(words.rights), words.rightsText],
    [words.secrets],
    ...(truncated ? [[words.truncated(AUDIT_EXPORT_LIMIT)]] : []),
    [],
    words.columns.map(bold),
  ];
  const lines: XlsxCell[][] = kept.map((row) => [
    formatDateTime(row.createdAt, locale),
    row.actor ? `${row.actor.fullName} <${row.actor.email}>` : words.platform,
    row.actor?.role ?? "",
    row.action,
    row.entityType,
    row.entityId,
    row.reason ?? "",
    JSON.stringify(redactSecrets(row.metadata)),
  ]);
  const data = writeXlsx([{ name: words.title, rows: [...header, ...lines], columnWidths: [20, 34, 10, 36, 20, 38, 40, 60] }]);
  return { data, contentType: XLSX_CONTENT_TYPE, fileName: `journal-audit-${period.firstDay}-${period.lastDay}.xlsx` };
}
