import { randomBytes } from "node:crypto";

/**
 * Content security policy of the pages.
 *
 * Scripts and styles run only when they carry the nonce of the request: an
 * injected `<script>` or inline style is refused by the browser. Next.js reads
 * the nonce from this header and puts it on its own scripts. `'strict-dynamic'`
 * lets those scripts load the chunks they need.
 *
 * Development adds what the error overlay of React needs (`eval`, inline
 * styles); production does not. Every page is rendered per request (the root
 * layout reads the language cookie), which a nonce requires.
 */
export function buildPagePolicy({ nonce, development }: { nonce: string; development: boolean }): string {
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    development ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  if (!development) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}

/**
 * Policy of the API routes (JSON, private files): no page runs there, so
 * nothing inline is ever allowed. The file route adds `sandbox` on top.
 */
export const API_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' blob: data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

/** 128 random bits, new for every request. */
export function generateNonce(): string {
  return randomBytes(16).toString("base64");
}
