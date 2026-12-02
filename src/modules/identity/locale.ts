import { getDb } from "@/core/db/client";
import type { Principal } from "./principal";

/**
 * Languages an account can prefer (BD-11: French and English). The database
 * rule `users_locale_check` accepts the same two values.
 */
export const ACCOUNT_LOCALES = ["fr", "en"] as const;
export type AccountLocale = (typeof ACCOUNT_LOCALES)[number];

export function isAccountLocale(value: unknown): value is AccountLocale {
  return typeof value === "string" && (ACCOUNT_LOCALES as readonly string[]).includes(value);
}

/**
 * Remembers the language an account uses, so that what we send it later
 * (recovery e-mail, then the other messages) is in that language. Only an
 * account has a preference: a visitor or a registration session changes nothing.
 */
export async function rememberAccountLocale(principal: Principal, locale: AccountLocale): Promise<void> {
  if (!("userId" in principal)) return;
  // Before the second factor, an administrator session changes nothing on the account.
  if (principal.kind === "admin" && principal.secondFactor !== "verified") return;
  await getDb().user.updateMany({
    // In SQL, NULL <> 'en' is not true: an account without a language must be named explicitly.
    where: { id: principal.userId, OR: [{ locale: null }, { locale: { not: locale } }] },
    data: { locale },
  });
}
