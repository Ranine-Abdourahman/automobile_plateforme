import { type NextRequest, NextResponse } from "next/server";
import { buildPagePolicy, generateNonce } from "@/core/security/content-security-policy";
import { isNotIndexedPath } from "@/app/_seo/indexing";

/**
 * Runs before every page.
 *
 * 1. Content security policy: a new nonce per request, passed to Next.js in the
 *    request headers (it puts it on its own scripts) and sent to the browser.
 * 2. A visitor without a session cookie is sent to the sign-in page before a
 *    private page is even loaded. This is a convenience, not a protection: a
 *    cookie proves nothing here. Every private page, action and route checks
 *    the session against the database (src/app/_auth/session.ts) and applies
 *    the permission matrix.
 * 3. A private page, a sign-in page or a page reached by a token is never
 *    indexed, even when indexing is open (lot 12).
 */
const SESSION_COOKIES = ["__Host-session", "session"];
const PRIVATE_PREFIXES = ["/admin", "/vendeur", "/compte", "/securite"];

export function isPrivatePath(pathname: string): boolean {
  return PRIVATE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function proxy(request: NextRequest): NextResponse {
  const nonce = generateNonce();
  const policy = buildPagePolicy({ nonce, development: process.env.NODE_ENV === "development" });

  const hasSessionCookie = SESSION_COOKIES.some((name) => request.cookies.has(name));
  if (!hasSessionCookie && isPrivatePath(request.nextUrl.pathname)) {
    const redirect = NextResponse.redirect(new URL("/connexion", request.url));
    redirect.headers.set("Content-Security-Policy", policy);
    return redirect;
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", policy);
  if (isNotIndexedPath(request.nextUrl.pathname)) response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export const config = {
  // Every page; not the API routes (their own policy, next.config.ts) nor the static files.
  matcher: [
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
