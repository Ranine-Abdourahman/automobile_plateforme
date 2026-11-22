import { type NextRequest, NextResponse } from "next/server";

/**
 * Spares a visitor who has no session cookie the load of a private page: the
 * request is sent to the sign-in page at once.
 *
 * This is a convenience, not a protection. A cookie proves nothing here: every
 * private page, action and route checks the session against the database
 * (see src/app/_auth/session.ts) and applies the permission matrix.
 */
const SESSION_COOKIES = ["__Host-session", "session"];

export function proxy(request: NextRequest): NextResponse {
  const hasSessionCookie = SESSION_COOKIES.some((name) => request.cookies.has(name));
  if (hasSessionCookie) return NextResponse.next();

  return NextResponse.redirect(new URL("/connexion", request.url));
}

export const config = {
  matcher: ["/admin/:path*", "/vendeur/:path*", "/compte/:path*", "/securite/:path*"],
};
