import { cookies } from "next/headers";
import { cache } from "react";
import { DEFAULT_LANGUAGE, LANGUAGES, type Language, isLanguage, storedLabel } from "@/core/i18n/language";
import { en } from "./dictionaries/en";
import { fr } from "./dictionaries/fr";
import { zh } from "./dictionaries/zh";

/**
 * The languages of the platform (see `core/i18n/language.ts`). The language is carried by
 * a cookie, not by the address: the existing addresses stay as they are.
 */
export const LOCALES = LANGUAGES;
export type Locale = Language;
export const DEFAULT_LOCALE: Locale = DEFAULT_LANGUAGE;
export const LOCALE_COOKIE = "locale";

export type Dictionary = typeof fr;

const DICTIONARIES: Record<Locale, Dictionary> = { fr, en, zh };

export const isLocale = isLanguage;

/** The language of this request. An unknown or missing cookie gives French. */
export const getLocale = cache(async (): Promise<Locale> => {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : DEFAULT_LOCALE;
});

/** The language this browser chose explicitly, or null when it never chose one. */
export async function getChosenLocale(): Promise<Locale | null> {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : null;
}

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

/** Remembers a language on this browser. Only from a Server Action or a Route Handler. */
export async function writeLocaleCookie(locale: Locale): Promise<void> {
  (await cookies()).set(LOCALE_COOKIE, locale, {
    path: "/",
    maxAge: ONE_YEAR_SECONDS,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
}

/** A dictionary text with `{name}` placeholders filled in. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));
}

/** The language and its texts, for a page or a layout. */
export const getI18n = cache(async (): Promise<{ locale: Locale; t: Dictionary }> => {
  const locale = await getLocale();
  return { locale, t: DICTIONARIES[locale] };
});

/**
 * A label stored in the database as `{ fr, en, zh }` (categories, attributes,
 * options). Falls back to another language (`storedLabel`), then to the given text.
 */
export function pickLabel(labels: unknown, locale: Locale, fallback = ""): string {
  return storedLabel(labels, locale) ?? fallback;
}

/** "1 véhicule", "3 véhicules": the count with the right form of the noun. */
export function countLabel(count: number, forms: { one: string; other: string }, locale: Locale): string {
  const noun = count === 1 || (locale === "fr" && count === 0) ? forms.one : forms.other;
  return `${new Intl.NumberFormat(locale).format(count)} ${noun}`;
}
