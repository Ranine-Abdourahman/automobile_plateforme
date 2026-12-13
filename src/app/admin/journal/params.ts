import { type AuditFilters } from "@/modules/operations";
import { type Period, parsePeriod } from "@/modules/reports";

type Params = Record<string, string | string[] | undefined> | URLSearchParams;

/**
 * The criteria of the audit log, read from the address: a period from one
 * day to another (the current month by default, in Djibouti time) and the
 * filters. The same reading serves the page and its export.
 */
export function readJournalParams(params: Params) {
  const get = (name: string): string | undefined => {
    const value = params instanceof URLSearchParams ? params.get(name) : params[name];
    const text = Array.isArray(value) ? value[0] : value;
    return text?.trim() ? text.trim() : undefined;
  };
  const from = get("du");
  const to = get("au");
  const period: Period = from || to ? parsePeriod({ kind: "range", from: from ?? to, to: to ?? from }) : parsePeriod({});
  const filters: AuditFilters = { action: get("action"), entityType: get("objet"), entityId: get("id"), actor: get("auteur") };
  const query = new URLSearchParams();
  for (const [name, value] of [
    ["du", from],
    ["au", to],
    ["action", filters.action],
    ["objet", filters.entityType],
    ["id", filters.entityId],
    ["auteur", filters.actor],
  ] as const) {
    if (value) query.set(name, value);
  }
  return { period, filters, query, value: get };
}
