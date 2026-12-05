/**
 * Instants are stored in UTC. Everything shown to a person uses the Djibouti
 * time zone, whatever the time zone of the server or of the browser.
 */
export const DISPLAY_TIME_ZONE = "Africa/Djibouti";

/** Calendar day in Djibouti as `YYYY-MM-DD`, for day filters such as "deliveries of the day". */
export function toDisplayCalendarDate(instant: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: DISPLAY_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);

  const read = (type: Intl.DateTimeFormatPartTypes): string => parts.find((part) => part.type === type)?.value ?? "";
  return `${read("year")}-${read("month")}-${read("day")}`;
}

/** Long date, e.g. "19 novembre 2026". */
export function formatDate(instant: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, { timeZone: DISPLAY_TIME_ZONE, dateStyle: "long" }).format(instant);
}

/** Long date with the time, e.g. "19 novembre 2026 à 00:30". */
export function formatDateTime(instant: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: DISPLAY_TIME_ZONE,
    dateStyle: "long",
    timeStyle: "short",
  }).format(instant);
}

/** Value of a date-and-time field, `YYYY-MM-DDTHH:mm` in Djibouti time. */
export function toDisplayDateTimeInput(instant: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: DISPLAY_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const read = (type: Intl.DateTimeFormatPartTypes): string => parts.find((part) => part.type === type)?.value ?? "";
  return `${read("year")}-${read("month")}-${read("day")}T${read("hour")}:${read("minute")}`;
}

/**
 * The instant typed in a date-and-time field, read in Djibouti time (UTC+3,
 * no daylight saving time). Empty: null. Malformed: an invalid date, which the
 * modules refuse with a message.
 */
export function fromDisplayDateTimeInput(text: string): Date | null {
  const value = text.trim();
  if (!value) return null;
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ? new Date(`${value}:00+03:00`) : new Date(Number.NaN);
}
