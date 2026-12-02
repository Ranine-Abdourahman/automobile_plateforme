import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

/** A one-time code of `digits` decimal digits, drawn uniformly. */
export function generateNumericCode(digits = 6): string {
  return Array.from({ length: digits }, () => randomInt(0, 10)).join("");
}

/**
 * What is stored in place of a short code. Six digits are quick to guess from a
 * plain hash: the server key makes the stored value useless without it, and
 * `boundTo` ties it to one challenge.
 */
export function hashCode(code: string, keyBase64: string, boundTo: string): string {
  return createHmac("sha256", Buffer.from(keyBase64, "base64")).update(`${boundTo}:${code}`).digest("hex");
}

/** Compares two hex digests in constant time. */
export function sameDigest(left: string, right: string): boolean {
  const a = Buffer.from(left, "hex");
  const b = Buffer.from(right, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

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
