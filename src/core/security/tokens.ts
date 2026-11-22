import { createHash, randomBytes } from "node:crypto";

/**
 * A random secret carried by a cookie or by a link: 256 bits, safe in a URL.
 * It is shown once to its holder and never stored.
 */
export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * What is stored in place of a token. A plain SHA-256 is enough here because
 * the token is random and long: there is nothing to guess. (Passwords and
 * short codes need a slow or keyed hash instead.)
 */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
