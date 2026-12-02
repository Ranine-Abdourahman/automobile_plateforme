/**
 * Delivers committed business events to their handlers.
 *
 *   pnpm worker          keeps polling (long-running process)
 *   pnpm worker --once   delivers what is due, then exits (cron-friendly)
 */
import { setTimeout as sleep } from "node:timers/promises";

try {
  process.loadEnvFile(".env");
} catch {
  // Variables may come from the process environment (hosting, CI).
}

const POLL_INTERVAL_MS = 5000;

async function main(): Promise<void> {
  // Imported after the environment is loaded, so every module sees the same configuration.
  const { getDb } = await import("../src/core/db/client");
  const { processOutboxBatch } = await import("../src/core/events/outbox");
  const { logger } = await import("../src/core/logging/logger");
  const { buildEventHandlers } = await import("../src/modules/event-handlers");
  const eventHandlers = buildEventHandlers();

  const once = process.argv.includes("--once");
  const stop = new AbortController();
  process.on("SIGINT", () => stop.abort());
  process.on("SIGTERM", () => stop.abort());

  const handledTypes = Object.keys(eventHandlers);
  logger.info({ handledTypes, once }, "outbox worker started");
  if (handledTypes.length === 0) {
    logger.warn("no event handler is registered yet: nothing will be delivered");
  }

  try {
    while (!stop.signal.aborted) {
      const result = await processOutboxBatch(eventHandlers);
      const handled = result.delivered + result.retried + result.failed;
      if (handled > 0) {
        logger.info(result, "outbox batch processed");
        continue;
      }
      if (once) break;
      await sleep(POLL_INTERVAL_MS, undefined, { signal: stop.signal }).catch(() => undefined);
    }
  } finally {
    await getDb().$disconnect();
    logger.info("outbox worker stopped");
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`outbox worker crashed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
