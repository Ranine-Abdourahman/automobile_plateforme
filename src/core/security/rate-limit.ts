import { getDb } from "@/core/db/client";
import { TooManyRequestsError } from "@/core/errors/app-error";
import { logger } from "@/core/logging/logger";

/**
 * Attempts allowed for one key in one time window. The windows are fixed
 * (every `windowSeconds` since the epoch), which keeps the counter to a single
 * row; around a boundary a caller can therefore get up to twice the limit.
 * These are technical settings against guessing, not business rules.
 */
export type RateLimitRule = { limit: number; windowSeconds: number };

const DAY_MS = 24 * 60 * 60 * 1000;

/** About one call in a hundred also removes the windows that are long past. */
const PURGE_PROBABILITY = 0.01;

function windowOf(now: Date, rule: RateLimitRule): { start: Date; secondsLeft: number } {
  const length = rule.windowSeconds * 1000;
  const start = Math.floor(now.getTime() / length) * length;
  return { start: new Date(start), secondsLeft: Math.ceil((start + length - now.getTime()) / 1000) };
}

/**
 * Takes one attempt for the key, and throws `TooManyRequestsError` when the
 * window has none left.
 *
 * The attempt is counted first, in one atomic statement, and the answer comes
 * from the count it returns. Checking and then counting would let a burst of
 * simultaneous requests all read "no attempt yet" and all pass.
 *
 * A caller that turns out to be legitimate gives its attempt back with
 * `releaseAttempt`; a failed attempt simply stays counted.
 */
export async function takeAttempt(key: string, rule: RateLimitRule, now: Date = new Date()): Promise<void> {
  const { start, secondsLeft } = windowOf(now, rule);
  const [counter] = await getDb().$queryRaw<Array<{ count: number }>>`
    INSERT INTO rate_limit_counters (key, window_start, count) VALUES (${key}, ${start}, 1)
    ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limit_counters.count + 1
    RETURNING count`;

  if (Math.random() < PURGE_PROBABILITY) {
    // Housekeeping must never decide the fate of the request that happens to carry it.
    await purgeExpiredAttempts(now).catch((error: unknown) => {
      logger.warn({ err: error }, "old attempt counters could not be removed");
    });
  }
  if (!counter || counter.count > rule.limit) {
    throw new TooManyRequestsError(secondsLeft);
  }
}

/** Gives back an attempt taken by `takeAttempt`: successes are not held against the key. */
export async function releaseAttempt(key: string, rule: RateLimitRule, now: Date = new Date()): Promise<void> {
  const { start } = windowOf(now, rule);
  const db = getDb();
  // A counter never goes below one (rate_limit_counters_count_check): the last attempt removes the row.
  const lowered = await db.$executeRaw`
    UPDATE rate_limit_counters SET count = count - 1
    WHERE key = ${key} AND window_start = ${start} AND count > 1`;
  if (lowered === 0) {
    await db.$executeRaw`DELETE FROM rate_limit_counters WHERE key = ${key} AND window_start = ${start} AND count = 1`;
  }
}

/** Removes the counters of windows that started more than a day ago. Returns how many. */
export async function purgeExpiredAttempts(now: Date = new Date()): Promise<number> {
  const result = await getDb().rateLimitCounter.deleteMany({
    where: { windowStart: { lt: new Date(now.getTime() - DAY_MS) } },
  });
  return result.count;
}
