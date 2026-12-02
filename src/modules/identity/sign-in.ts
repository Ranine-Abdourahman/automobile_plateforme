import { getDb } from "@/core/db/client";
import { ForbiddenError, UnauthorizedError } from "@/core/errors/app-error";
import { hashPassword, passwordNeedsRehash, verifyAgainstNothing, verifyPassword } from "@/core/security/password-hash";
import { releaseAttempt, takeAttempt } from "@/core/security/rate-limit";
import { hashToken } from "@/core/security/tokens";
import type { UserRole } from "@/generated/prisma/client";
import { type IssuedSession, createAccountSession } from "./sessions";
import { type AccountLocale, isAccountLocale } from "./locale";
import { LIMITS } from "./settings";

export type SignInInput = {
  email: string;
  password: string;
  /** Network address of the caller, when it is known and trusted: guessing is also counted per address. */
  ip: string | null;
  /** Language the person chose on this browser, if they chose one: it becomes the account's language. */
  locale?: AccountLocale;
};

export type SignInResult = IssuedSession & {
  role: UserRole;
  /** Language of the account after sign-in, or null when none was ever chosen. */
  locale: AccountLocale | null;
  /**
   * `ready`: the session is fully usable.
   * `second_factor`: an administrator must now give the code of the authenticator app.
   * `second_factor_enrollment`: an administrator must first set up the authenticator app.
   */
  next: "ready" | "second_factor" | "second_factor_enrollment";
};

/** E-mails are stored trimmed and in lower case; what a person types is normalised the same way. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Attempt counters are keyed by a digest of the address rather than by the
 * address itself. This keeps typed addresses out of plain sight in the table;
 * it is not a secret, since a digest of a known address can be recomputed.
 */
export function emailLimitKey(prefix: string, email: string): string {
  return `${prefix}:email:${hashToken(email)}`;
}

/**
 * Checks an e-mail and a password and opens a session. A wrong password, an
 * unknown e-mail and an account without password get the same answer in the
 * same time, so the form reveals nothing about who has an account.
 *
 * Each attempt is counted before the password is checked, and given back when
 * it succeeds: a burst of simultaneous guesses cannot slip under the limit.
 * The price is that anyone can lock an address out for a quarter of an hour by
 * failing on purpose; that is preferred to unlimited guessing.
 */
export async function signIn(input: SignInInput, now: Date = new Date()): Promise<SignInResult> {
  const email = normalizeEmail(input.email);
  const emailKey = emailLimitKey("sign_in", email);
  const ipKey = input.ip ? `sign_in:ip:${input.ip}` : undefined;

  // The address first: once it is over its own limit, it can no longer use up the attempts of an e-mail.
  if (ipKey) await takeAttempt(ipKey, LIMITS.signInPerIp, now);
  await takeAttempt(emailKey, LIMITS.signInPerEmail, now);

  const db = getDb();
  const user = await db.user.findUnique({
    where: { email },
    select: {
      id: true,
      role: true,
      status: true,
      locale: true,
      credential: { select: { passwordHash: true } },
      secondFactor: { select: { confirmedAt: true } },
    },
  });

  const passwordIsRight = user?.credential
    ? await verifyPassword(input.password, user.credential.passwordHash)
    : await verifyAgainstNothing(input.password);
  if (!user?.credential || !passwordIsRight) {
    throw new UnauthorizedError("Adresse e-mail ou mot de passe incorrect.");
  }

  await releaseAttempt(emailKey, LIMITS.signInPerEmail, now);
  if (ipKey) await releaseAttempt(ipKey, LIMITS.signInPerIp, now);

  // Only someone who knows the password learns that the account is disabled.
  if (user.status !== "ACTIVE") {
    throw new ForbiddenError("Ce compte est désactivé. Contactez notre équipe.");
  }

  // The cost of hashing was raised since this password was set: rewrite it now, while it is known.
  if (passwordNeedsRehash(user.credential.passwordHash)) {
    const verifiedHash = user.credential.passwordHash;
    // Only if the stored hash is still the one just verified: a password changed in the meantime is left alone.
    await db.userCredential.updateMany({
      where: { userId: user.id, passwordHash: verifiedHash },
      data: { passwordHash: await hashPassword(input.password) },
    });
  }

  // A language chosen on this browser wins; otherwise the account keeps the one it had.
  // An administrator changes nothing on the account before the second factor.
  let locale: AccountLocale | null = isAccountLocale(user.locale) ? user.locale : null;
  if (input.locale && input.locale !== locale && user.role !== "ADMIN") {
    await db.user.update({ where: { id: user.id }, data: { locale: input.locale } });
    locale = input.locale;
  }

  const session = await createAccountSession(db, user, now);
  const next =
    user.role !== "ADMIN" ? "ready" : user.secondFactor?.confirmedAt ? "second_factor" : "second_factor_enrollment";
  return { ...session, role: user.role, locale, next };
}
