import { cookies } from "next/headers";
import { cache } from "react";
import { en } from "./dictionaries/en";
import { fr } from "./dictionaries/fr";

/**
 * The two languages of the launch (decision BD-11). The language is carried by
 * a cookie, not by the address: the existing addresses stay as they are.
 */
export const LOCALES = ["fr", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "fr";
export const LOCALE_COOKIE = "locale";

export type Dictionary = typeof fr;

const DICTIONARIES: Record<Locale, Dictionary> = { fr, en };

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** The language of this request. An unknown or missing cookie gives French. */
export const getLocale = cache(async (): Promise<Locale> => {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : DEFAULT_LOCALE;
});

/** The language and its texts, for a page or a layout. */
export const getI18n = cache(async (): Promise<{ locale: Locale; t: Dictionary }> => {
  const locale = await getLocale();
  return { locale, t: DICTIONARIES[locale] };
});

/**
 * A label stored in the database as `{ fr, en }` (categories, attributes,
 * options). Falls back to French, then to the given text.
 */
export function pickLabel(labels: unknown, locale: Locale, fallback = ""): string {
  if (labels && typeof labels === "object") {
    const record = labels as Record<string, unknown>;
    const wanted = record[locale] ?? record[DEFAULT_LOCALE];
    if (typeof wanted === "string" && wanted.trim()) return wanted;
  }
  return fallback;
}

/** "1 véhicule", "3 véhicules": the count with the right form of the noun. */
export function countLabel(count: number, forms: { one: string; other: string }, locale: Locale): string {
  const noun = count === 1 || (locale === "fr" && count === 0) ? forms.one : forms.other;
  return `${new Intl.NumberFormat(locale).format(count)} ${noun}`;
}
