import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { getEnv } from "@/core/config/env";
import { clientIpFrom } from "@/core/security/client-ip";
import type { UserRole } from "@/generated/prisma/client";
import {
  type AccountPrincipal,
  type AdminPrincipal,
  type IssuedSession,
  type Principal,
  type SellerPrincipal,
  resolveOnboardingSession,
  resolvePrincipal,
} from "@/modules/identity";

const IS_PRODUCTION = process.env.NODE_ENV === "production";

/**
 * In production the cookie carries the `__Host-` prefix: the browser then
 * refuses it unless it is Secure, bound to this exact host and to the path "/".
 */
export const SESSION_COOKIE = IS_PRODUCTION ? "__Host-session" : "session";

/**
 * The restricted session of a seller registration (lot 08) has its own cookie,
 * read by its own reader: it never stands in for an account session.
 */
export const ONBOARDING_COOKIE = IS_PRODUCTION ? "__Host-inscription" : "inscription";

export const SIGN_IN_PATH = "/connexion";
export const SECOND_FACTOR_PATH = "/connexion/verification";
export const SECOND_FACTOR_ENROLLMENT_PATH = "/connexion/double-authentification";

const HOME: Record<UserRole, string> = { CUSTOMER: "/compte", SELLER: "/vendeur", ADMIN: "/admin" };

export async function readSessionToken(): Promise<string | undefined> {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}

/**
 * Who is making this request, checked against the database. Computed once per
 * request. Every page, action and route that shows or changes private data
 * starts here; the proxy only spares a visitor a useless page load.
 */
export const getPrincipal = cache(async (): Promise<Principal> => resolvePrincipal(await readSessionToken()));

/** Only in a Server Function or a Route Handler: a page cannot set a cookie. */
export async function setSessionCookie(session: IssuedSession): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, session.sessionToken, {
    httpOnly: true,
    secure: IS_PRODUCTION,
    sameSite: "lax",
    path: "/",
    expires: session.expiresAt,
  });
}

export async function clearSessionCookie(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function readOnboardingToken(): Promise<string | undefined> {
  return (await cookies()).get(ONBOARDING_COOKIE)?.value;
}

/** The registration this browser may complete, checked against the database; anonymous otherwise. */
export const getOnboardingPrincipal = cache(async (): Promise<Principal> => resolveOnboardingSession(await readOnboardingToken()));

/** Only in a Server Function or a Route Handler. */
export async function setOnboardingCookie(session: IssuedSession): Promise<void> {
  (await cookies()).set(ONBOARDING_COOKIE, session.sessionToken, {
    httpOnly: true,
    secure: IS_PRODUCTION,
    sameSite: "lax",
    path: "/",
    expires: session.expiresAt,
  });
}

export async function clearOnboardingCookie(): Promise<void> {
  (await cookies()).delete(ONBOARDING_COOKIE);
}

/**
 * Network address of the caller, as reported by the proxies we declared
 * (TRUSTED_PROXY_HOPS); unknown while none is declared. It only feeds the
 * attempt counters; it is never trusted for a right.
 */
export async function clientIp(): Promise<string | null> {
  return clientIpFrom((await headers()).get("x-forwarded-for"), getEnv().TRUSTED_PROXY_HOPS);
}

/** An account of any role, or a redirect to the sign-in page. */
export async function requireAccount(): Promise<AccountPrincipal> {
  const principal = await getPrincipal();
  if (principal.kind === "anonymous" || principal.kind === "seller_onboarding") redirect(SIGN_IN_PATH);
  return principal;
}

/**
 * An account that may change its own settings. An administrator who has not
 * passed the second factor in this session is sent to that step first.
 */
export async function requireVerifiedAccount(): Promise<AccountPrincipal> {
  const principal = await requireAccount();
  if (principal.kind === "admin" && principal.secondFactor !== "verified") redirect(homeOfPrincipal(principal));
  return principal;
}

/** The customer space: another role does not see that it exists. */
export async function requireCustomer(): Promise<Extract<Principal, { kind: "customer" }>> {
  const principal = await requireAccount();
  if (principal.kind !== "customer") notFound();
  return principal;
}

/** The seller space, in any state of the seller account: each page then asks the matrix. */
export async function requireSeller(): Promise<SellerPrincipal> {
  const principal = await requireAccount();
  if (principal.kind !== "seller") notFound();
  return principal;
}

/** The administration: an administrator who passed the second factor in this session. */
export async function requireAdministrator(): Promise<AdminPrincipal> {
  const principal = await requireAccount();
  if (principal.kind !== "admin") notFound();
  if (principal.secondFactor === "required") redirect(SECOND_FACTOR_PATH);
  if (principal.secondFactor === "not_enrolled") redirect(SECOND_FACTOR_ENROLLMENT_PATH);
  return principal;
}

/** Where a signed-in account belongs; also used to send it away from the sign-in pages. */
export function homeOfPrincipal(principal: AccountPrincipal): string {
  if (principal.kind === "admin") {
    if (principal.secondFactor === "required") return SECOND_FACTOR_PATH;
    if (principal.secondFactor === "not_enrolled") return SECOND_FACTOR_ENROLLMENT_PATH;
    return HOME.ADMIN;
  }
  return principal.kind === "seller" ? HOME.SELLER : HOME.CUSTOMER;
}
