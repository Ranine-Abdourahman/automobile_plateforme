import { ValidationError } from "@/core/errors/app-error";
import { toDisplayCalendarDate } from "@/core/time/display-time";

/**
 * The period of a report (lot 22): one day, an interval of days, a month or a
 * year, always read in Djibouti time (UTC+3, no daylight saving time), the
 * time zone of every date shown on the platform. A period is a half-open
 * interval of instants [from, to): an operation at midnight belongs to the
 * day that starts then.
 */

export type PeriodKind = "day" | "range" | "month" | "year";

export type Bucket = { key: string; from: Date; to: Date };

export type Period = {
  kind: PeriodKind;
  from: Date;
  to: Date;
  /** First and last calendar days, `YYYY-MM-DD`, both included. */
  firstDay: string;
  lastDay: string;
  /** Days for a period of a month at most, months beyond. */
  granularity: "day" | "month";
  buckets: Bucket[];
};

/** What a person may type in the filters, as read from the address. */
export type PeriodInput = { kind?: string; day?: string; from?: string; to?: string; month?: string; year?: string };

const OFFSET = "+03:00";
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH = /^(\d{4})-(\d{2})$/;
const YEAR = /^\d{4}$/;
const FIRST_YEAR = 2000;
const LAST_YEAR = 2100;
/** Beyond a month, figures are grouped by month. */
const DAILY_LIMIT = 31;

export const PERIOD_MESSAGES = {
  day: "Choisissez une date valide.",
  range: "Choisissez deux dates valides, la première avant la seconde.",
  month: "Choisissez un mois valide.",
  year: "Choisissez une année valide.",
} as const;

function startOfDay(day: string): Date {
  return new Date(`${day}T00:00:00${OFFSET}`);
}

function validDay(text: string | undefined): string | null {
  const match = DAY.exec(text?.trim() ?? "");
  if (!match) return null;
  const [, year, month, day] = match.map(Number) as [number, number, number, number];
  if (year < FIRST_YEAR || year > LAST_YEAR) return null;
  // The date exists: 2026-02-30 does not.
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? (match[0] ?? null) : null;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function nextDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  const next = new Date(Date.UTC(year, month - 1, date + 1));
  return `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`;
}

function monthStart(year: number, month: number): string {
  const date = new Date(Date.UTC(year, month - 1, 1));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-01`;
}

function dayCount(first: string, last: string): number {
  return Math.round((startOfDay(last).getTime() - startOfDay(first).getTime()) / 86_400_000) + 1;
}

function buckets(first: string, last: string): { granularity: "day" | "month"; buckets: Bucket[] } {
  const end = startOfDay(nextDay(last));
  if (dayCount(first, last) <= DAILY_LIMIT) {
    const days: Bucket[] = [];
    for (let day = first; startOfDay(day) < end; day = nextDay(day)) days.push({ key: day, from: startOfDay(day), to: startOfDay(nextDay(day)) });
    return { granularity: "day", buckets: days };
  }
  const months: Bucket[] = [];
  let [year, month] = first.split("-").map(Number) as [number, number];
  for (let start = first; startOfDay(start) < end; ) {
    const following = monthStart(year, month + 1);
    const to = startOfDay(following) < end ? startOfDay(following) : end;
    months.push({ key: start.slice(0, 7), from: startOfDay(start), to });
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    start = following;
  }
  return { granularity: "month", buckets: months };
}

function period(kind: PeriodKind, first: string, last: string): Period {
  return { kind, from: startOfDay(first), to: startOfDay(nextDay(last)), firstDay: first, lastDay: last, ...buckets(first, last) };
}

function lastDayOfMonth(year: number, month: number): string {
  const date = new Date(Date.UTC(year, month, 0));
  return `${year}-${pad(month)}-${pad(date.getUTCDate())}`;
}

/** The period chosen in the filters. Nothing chosen: the current month in Djibouti. */
export function parsePeriod(input: PeriodInput, now: Date = new Date()): Period {
  const kind = input.kind?.trim() || "month";
  if (kind === "day") {
    const day = validDay(input.day);
    if (!day) throw new ValidationError(PERIOD_MESSAGES.day, { jour: [PERIOD_MESSAGES.day] });
    return period("day", day, day);
  }
  if (kind === "range") {
    const first = validDay(input.from);
    const last = validDay(input.to);
    if (!first || !last || first > last) throw new ValidationError(PERIOD_MESSAGES.range, { du: [PERIOD_MESSAGES.range] });
    return period("range", first, last);
  }
  if (kind === "year") {
    const text = input.year?.trim() ?? "";
    const year = Number(text);
    if (!YEAR.test(text) || year < FIRST_YEAR || year > LAST_YEAR) throw new ValidationError(PERIOD_MESSAGES.year, { annee: [PERIOD_MESSAGES.year] });
    return period("year", `${text}-01-01`, `${text}-12-31`);
  }
  if (kind !== "month") throw new ValidationError(PERIOD_MESSAGES.month, { mois: [PERIOD_MESSAGES.month] });
  const text = input.month?.trim() || toDisplayCalendarDate(now).slice(0, 7);
  const match = MONTH.exec(text);
  const year = Number(match?.[1]);
  const month = Number(match?.[2]);
  if (!match || year < FIRST_YEAR || year > LAST_YEAR || month < 1 || month > 12) throw new ValidationError(PERIOD_MESSAGES.month, { mois: [PERIOD_MESSAGES.month] });
  return period("month", `${text}-01`, lastDayOfMonth(year, month));
}

/** The bucket of an instant, or null outside the period. */
export function bucketOf(periodValue: Period, instant: Date): number | null {
  const index = periodValue.buckets.findIndex((bucket) => instant >= bucket.from && instant < bucket.to);
  return index < 0 ? null : index;
}

/** Whether an instant is within the period. */
export function within(periodValue: Pick<Period, "from" | "to">, instant: Date | null | undefined): boolean {
  return !!instant && instant >= periodValue.from && instant < periodValue.to;
}
