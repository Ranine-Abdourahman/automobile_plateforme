import { getDb } from "@/core/db/client";
import type { DbTransaction } from "@/core/db/transaction";
import { ForbiddenError, UnauthorizedError } from "@/core/errors/app-error";
import { generateToken, hashToken } from "@/core/security/tokens";
import type { SessionScope, UserRole } from "@/generated/prisma/client";
import { ANONYMOUS, type AccountPrincipal, type Principal } from "./principal";
import { ONBOARDING_ABSOLUTE_MINUTES, ONBOARDING_IDLE_MINUTES, SESSION_LIFETIMES, SESSION_TOUCH_INTERVAL_SECONDS } from "./settings";

const MINUTE = 60_000;

export type IssuedSession = {
  /** The secret to put in the cookie. Shown once; only its hash is stored. */
  sessionToken: string;
  expiresAt: Date;
};

/** Opens an account session. The caller has just checked the password. */
export async function createAccountSession(
  tx: DbTransaction,
  user: { id: string; role: UserRole },
  now: Date,
): Promise<IssuedSession> {
  const sessionToken = generateToken();
  const expiresAt = new Date(now.getTime() + SESSION_LIFETIMES[user.role].absoluteMinutes * MINUTE);
  await tx.session.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(sessionToken),
      authenticatedAt: now,
      lastSeenAt: now,
      createdAt: now,
      expiresAt,
    },
  });
  return { sessionToken, expiresAt };
}

/**
 * Opens the restricted session of a seller registration (lot 08). The caller
 * has just consumed a valid code for this application. The session reaches
 * this application only and belongs to no account: it gives no seller right.
 */
export async function createOnboardingSession(tx: DbTransaction, sellerApplicationId: string, now: Date): Promise<IssuedSession> {
  const sessionToken = generateToken();
  const expiresAt = new Date(now.getTime() + ONBOARDING_ABSOLUTE_MINUTES * MINUTE);
  await tx.session.create({
    data: {
      scope: "SELLER_ONBOARDING",
      sellerApplicationId,
      tokenHash: hashToken(sessionToken),
      authenticatedAt: now,
      lastSeenAt: now,
      createdAt: now,
      expiresAt,
    },
  });
  return { sessionToken, expiresAt };
}

/** Ends a restricted registration session. Unknown or already ended tokens are ignored. */
export async function endOnboardingSession(sessionToken: string | undefined, now: Date = new Date()): Promise<void> {
  if (!sessionToken) return;
  await getDb().session.updateMany({
    where: { tokenHash: hashToken(sessionToken), scope: "SELLER_ONBOARDING", revokedAt: null },
    data: { revokedAt: now, revokeReason: "sign_out" },
  });
}

/**
 * The live session behind a token, of one kind only. A session of the other
 * kind is nobody here: the two are carried by two different cookies and never
 * stand in for each other.
 */
async function loadLiveSession(sessionToken: string | undefined, scope: SessionScope, now: Date) {
  if (!sessionToken) return undefined;

  const session = await getDb().session.findUnique({
    where: { tokenHash: hashToken(sessionToken) },
    select: {
      id: true,
      scope: true,
      sellerApplicationId: true,
      secondFactorVerifiedAt: true,
      expiresAt: true,
      lastSeenAt: true,
      revokedAt: true,
      user: {
        select: {
          id: true,
          role: true,
          status: true,
          sellerCompany: { select: { id: true, status: true } },
          secondFactor: { select: { confirmedAt: true } },
        },
      },
    },
  });
  if (!session || session.scope !== scope || session.revokedAt || session.expiresAt <= now) return undefined;

  const idleMinutes = session.user ? SESSION_LIFETIMES[session.user.role].idleMinutes : ONBOARDING_IDLE_MINUTES;
  const idleFor = now.getTime() - session.lastSeenAt.getTime();
  if (idleFor > idleMinutes * MINUTE) return undefined;

  return { ...session, idleFor };
}

async function touch(session: { id: string; idleFor: number }, now: Date): Promise<void> {
  if (session.idleFor > SESSION_TOUCH_INTERVAL_SECONDS * 1000) {
    await getDb().session.updateMany({ where: { id: session.id, revokedAt: null }, data: { lastSeenAt: now } });
  }
}

/**
 * Tells which account holds this session token, from the database and as of
 * now: a revoked or expired session, a disabled account or a suspended seller
 * are seen at the very next request. Anything doubtful is an anonymous visitor.
 */
export async function resolvePrincipal(sessionToken: string | undefined, now: Date = new Date()): Promise<Principal> {
  const session = await loadLiveSession(sessionToken, "ACCOUNT", now);
  const user = session?.user;
  if (!session || !user || user.status !== "ACTIVE") return ANONYMOUS;

  let principal: Principal;
  if (user.role === "CUSTOMER") {
    principal = { kind: "customer", userId: user.id, sessionId: session.id };
  } else if (user.role === "SELLER") {
    if (!user.sellerCompany) return ANONYMOUS;
    principal = {
      kind: "seller",
      userId: user.id,
      sessionId: session.id,
      sellerCompanyId: user.sellerCompany.id,
      companyStatus: user.sellerCompany.status,
    };
  } else {
    const secondFactor = session.secondFactorVerifiedAt
      ? "verified"
      : user.secondFactor?.confirmedAt
        ? "required"
        : "not_enrolled";
    principal = { kind: "admin", userId: user.id, sessionId: session.id, secondFactor };
  }

  await touch(session, now);
  return principal;
}

/**
 * Tells which seller registration this token opens. It reads the restricted
 * sessions only: the token of an account, whatever its role, is nobody here.
 */
export async function resolveOnboardingSession(
  sessionToken: string | undefined,
  now: Date = new Date(),
): Promise<Principal> {
  const session = await loadLiveSession(sessionToken, "SELLER_ONBOARDING", now);
  if (!session?.sellerApplicationId) return ANONYMOUS;

  await touch(session, now);
  return { kind: "seller_onboarding", sessionId: session.id, sellerApplicationId: session.sellerApplicationId };
}

/** Ends the session of this browser. Unknown or already ended tokens are ignored. */
export async function signOut(sessionToken: string | undefined, now: Date = new Date()): Promise<void> {
  if (!sessionToken) return;
  await getDb().session.updateMany({
    where: { tokenHash: hashToken(sessionToken), revokedAt: null },
    data: { revokedAt: now, revokeReason: "sign_out" },
  });
}

/** Ends every session of an account, optionally keeping one. Returns how many ended. */
export async function revokeSessionsOfUser(
  tx: DbTransaction,
  userId: string,
  reason: string,
  options: { exceptSessionId?: string; now?: Date } = {},
): Promise<number> {
  const result = await tx.session.updateMany({
    where: { userId, revokedAt: null, ...(options.exceptSessionId ? { id: { not: options.exceptSessionId } } : {}) },
    data: { revokedAt: options.now ?? new Date(), revokeReason: reason },
  });
  return result.count;
}

/**
 * A signed-in account that may act on its own account. An administrator must
 * have passed the second factor in this session: with the password alone,
 * nothing about the account can be changed and no other session can be closed.
 */
export function assertAccount(principal: Principal): asserts principal is AccountPrincipal {
  if (principal.kind === "anonymous" || principal.kind === "seller_onboarding") {
    throw new UnauthorizedError();
  }
  if (principal.kind === "admin" && principal.secondFactor !== "verified") {
    throw new ForbiddenError("Validez la double authentification avant de modifier ce compte.");
  }
}

/** "Sign out everywhere else": ends the other sessions of the caller's account. */
export async function revokeOtherSessions(principal: Principal): Promise<number> {
  assertAccount(principal);
  return revokeSessionsOfUser(getDb(), principal.userId, "signed_out_elsewhere", { exceptSessionId: principal.sessionId });
}
