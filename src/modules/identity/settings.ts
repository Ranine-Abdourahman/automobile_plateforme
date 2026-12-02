import type { RateLimitRule } from "@/core/security/rate-limit";
import type { UserRole } from "@/generated/prisma/client";

/**
 * Technical settings of authentication. They protect accounts; they are not
 * business rules and none of them comes from the specification. Change them
 * here, in one place.
 */

/** How long a session lasts: at most `absoluteMinutes`, and `idleMinutes` without activity. */
export type SessionLifetime = { absoluteMinutes: number; idleMinutes: number };

const DAY = 24 * 60;

export const SESSION_LIFETIMES: Record<UserRole, SessionLifetime> = {
  CUSTOMER: { absoluteMinutes: 7 * DAY, idleMinutes: DAY },
  SELLER: { absoluteMinutes: 7 * DAY, idleMinutes: DAY },
  // An administrator session is short: it can confirm payments and payouts.
  ADMIN: { absoluteMinutes: 12 * 60, idleMinutes: 30 },
};

/** The restricted session of a seller registration ends after this inactivity. */
export const ONBOARDING_IDLE_MINUTES = 60;
/** ...and at the latest this long after the code opened it (lot 08). */
export const ONBOARDING_ABSOLUTE_MINUTES = 8 * 60;

/** `last_seen_at` is written at most this often, not at every request. */
export const SESSION_TOUCH_INTERVAL_SECONDS = 60;

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

export const PASSWORD_RESET_LINK_MINUTES = 30;

export const RECOVERY_CODE_COUNT = 10;

const FIFTEEN_MINUTES = 15 * 60;
const ONE_HOUR = 60 * 60;

export const LIMITS = {
  /** Failed sign-ins for one e-mail address. */
  signInPerEmail: { limit: 5, windowSeconds: FIFTEEN_MINUTES },
  /** Failed sign-ins from one network address, across all e-mails. */
  signInPerIp: { limit: 20, windowSeconds: FIFTEEN_MINUTES },
  /** Wrong current passwords typed by a signed-in account. */
  passwordCheckPerUser: { limit: 5, windowSeconds: FIFTEEN_MINUTES },
  /** Recovery links asked for one e-mail address. */
  resetPerEmail: { limit: 3, windowSeconds: ONE_HOUR },
  /** Recovery links asked from one network address. */
  resetPerIp: { limit: 10, windowSeconds: ONE_HOUR },
  /** Wrong second-factor codes for one administrator. */
  secondFactorPerUser: { limit: 5, windowSeconds: FIFTEEN_MINUTES },
} satisfies Record<string, RateLimitRule>;
