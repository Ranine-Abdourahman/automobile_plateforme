/**
 * The languages of the platform: French and English (decision BD-11), and
 * simplified Chinese since 22 December 2026. The site, the e-mails, the
 * documents and the exports read this one list; the database rules
 * `users_locale_check`, `seller_applications_locale_check` and
 * `documents_locale_check` accept the same values.
 */
export const LANGUAGES = ["fr", "en", "zh"] as const;
export type Language = (typeof LANGUAGES)[number];
export const DEFAULT_LANGUAGE: Language = "fr";

export function isLanguage(value: unknown): value is Language {
  return typeof value === "string" && (LANGUAGES as readonly string[]).includes(value);
}

/** The language of an account or of an application: French when none was chosen. */
export function languageOf(value: string | null | undefined): Language {
  return isLanguage(value) ? value : DEFAULT_LANGUAGE;
}

/** Where to look for a stored label, in order. A Chinese reader gets the English text before the French one. */
const LABEL_ORDER: Record<Language, readonly Language[]> = { fr: ["fr"], en: ["en", "fr"], zh: ["zh", "en", "fr"] };

/**
 * A label stored in the database as `{ fr, en, zh }` (categories, fields,
 * payment methods). `zh` may be missing: a label recorded before the third
 * language, or a payment method whose Chinese name was left empty.
 */
export function storedLabel(labels: unknown, language: Language): string | null {
  if (!labels || typeof labels !== "object" || Array.isArray(labels)) return null;
  const record = labels as Record<string, unknown>;
  for (const code of LABEL_ORDER[language]) {
    const text = record[code];
    if (typeof text === "string" && text.trim()) return text;
  }
  return null;
}

const MESSAGE_TAG: Record<Language, string> = { fr: "fr-FR", en: "en-GB", zh: "zh-CN" };

/** An instant in an e-mail, in Djibouti time. */
export function messageDateTime(instant: Date, language: Language): string {
  return new Intl.DateTimeFormat(MESSAGE_TAG[language], { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Djibouti" }).format(instant);
}
