import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Time-based one-time codes (RFC 6238) as authenticator apps compute them:
 * HMAC-SHA-1, a new six-digit code every 30 seconds.
 */
const STEP_MS = 30_000;
const DIGITS = 6;
const SECRET_BYTES = 20;
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Encode(bytes: Buffer): string {
  let bits = "";
  for (const byte of bytes) bits += byte.toString(2).padStart(8, "0");

  let text = "";
  for (let index = 0; index < bits.length; index += 5) {
    text += BASE32_ALPHABET.charAt(Number.parseInt(bits.slice(index, index + 5).padEnd(5, "0"), 2));
  }
  return text;
}

function base32Decode(text: string): Buffer {
  let bits = "";
  for (const character of text.replace(/=+$/, "").toUpperCase()) {
    const value = BASE32_ALPHABET.indexOf(character);
    if (value < 0) throw new RangeError("The secret is not written in base 32.");
    bits += value.toString(2).padStart(5, "0");
  }

  const bytes: number[] = [];
  for (let index = 0; index + 8 <= bits.length; index += 8) {
    bytes.push(Number.parseInt(bits.slice(index, index + 8), 2));
  }
  return Buffer.from(bytes);
}

/** A new shared secret, in the base 32 form authenticator apps accept. */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(SECRET_BYTES));
}

function codeAtStep(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac("sha1", base32Decode(secret)).update(counter).digest();

  const offset = digest.readUInt8(digest.length - 1) & 0x0f;
  const binary = digest.readUInt32BE(offset) & 0x7fff_ffff;
  return String(binary % 10 ** DIGITS).padStart(DIGITS, "0");
}

/** The code an authenticator app shows at that instant. */
export function totpCode(secret: string, nowMs: number): string {
  return codeAtStep(secret, Math.floor(nowMs / STEP_MS));
}

/**
 * Checks a typed code against the current step and its two neighbours, which
 * tolerates a clock that drifts by half a minute. Returns the step that
 * matched, to be remembered as `lastUsedStep`: a step at or before the last
 * one used is refused, so a code works once.
 */
export function verifyTotp(secret: string, code: string, nowMs: number, lastUsedStep?: number): number | null {
  if (!/^\d{6}$/.test(code)) return null;

  const current = Math.floor(nowMs / STEP_MS);
  const typed = Buffer.from(code);
  for (const step of [current - 1, current, current + 1]) {
    if (lastUsedStep !== undefined && step <= lastUsedStep) continue;
    if (timingSafeEqual(Buffer.from(codeAtStep(secret, step)), typed)) return step;
  }
  return null;
}

/** The `otpauth://` address an authenticator app reads, typed or scanned. */
export function totpUri(options: { secret: string; account: string; issuer: string }): string {
  const label = `${encodeURIComponent(options.issuer)}:${encodeURIComponent(options.account)}`;
  const query = new URLSearchParams({
    secret: options.secret,
    issuer: options.issuer,
    algorithm: "SHA1",
    digits: String(DIGITS),
    period: String(STEP_MS / 1000),
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}
