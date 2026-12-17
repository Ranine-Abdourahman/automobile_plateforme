import { createHash, timingSafeEqual } from "node:crypto";

const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * Whether a scheduled call carries the expected secret, sent by the host as
 * `Authorization: Bearer <secret>` (Vercel Cron Jobs). Without a configured
 * secret, every call is refused. The comparison takes the same time whatever
 * the header holds.
 */
export function isAuthorizedScheduledCall(authorization: string | null, secret: string | undefined): boolean {
  if (!secret) return false;
  return timingSafeEqual(digest(authorization ?? ""), digest(`Bearer ${secret}`));
}
