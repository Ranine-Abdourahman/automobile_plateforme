import type { PeriodInput, ReportFilterInput } from "@/modules/reports";

/**
 * The address of a report (lot 22): the same French parameters for the page
 * and its exports, so an export link carries exactly what the page shows.
 * periode = jour | intervalle | mois | annee; jour, du, au, mois, annee;
 * vendeur, categorie, moyen, etat.
 */

export const PERIOD_KINDS = { jour: "day", intervalle: "range", mois: "month", annee: "year" } as const;
export type PeriodParam = keyof typeof PERIOD_KINDS;

const NAMES = ["periode", "jour", "du", "au", "mois", "annee", "vendeur", "categorie", "moyen", "etat"] as const;

type Params = Record<string, string | string[] | undefined> | URLSearchParams;

function read(params: Params, name: string): string | undefined {
  if (params instanceof URLSearchParams) return params.get(name) ?? undefined;
  const value = params[name];
  return (Array.isArray(value) ? value[0] : value)?.slice(0, 100);
}

export function readReportParams(params: Params) {
  const kindParam = read(params, "periode") ?? "mois";
  const period: PeriodInput = {
    kind: kindParam in PERIOD_KINDS ? PERIOD_KINDS[kindParam as PeriodParam] : kindParam,
    day: read(params, "jour"),
    from: read(params, "du"),
    to: read(params, "au"),
    month: read(params, "mois"),
    year: read(params, "annee"),
  };
  const filters: ReportFilterInput = { seller: read(params, "vendeur"), category: read(params, "categorie"), method: read(params, "moyen"), status: read(params, "etat") };
  const query = new URLSearchParams();
  for (const name of NAMES) {
    const value = read(params, name)?.trim();
    if (value) query.set(name, value);
  }
  return { kindParam: (kindParam in PERIOD_KINDS ? kindParam : "mois") as PeriodParam, period, filters, query, value: (name: (typeof NAMES)[number]) => read(params, name) ?? "" };
}
