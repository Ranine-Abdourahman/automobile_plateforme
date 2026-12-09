/**
 * Delivers committed business events to their handlers, and runs the due
 * scheduled tasks at most once a minute: the end of the holds of orders
 * without payment (lot 14, decision BD-05) and the report of the seller
 * invitations that expired unused (lot 21). No reminder is sent: none is
 * decided yet (9 December 2026).
 *
 * Several workers may run at once: an event is taken by one only, and the
 * event of a worker that stops is taken over after its lock expires.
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
const TASKS_INTERVAL_MS = 60_000;

async function main(): Promise<void> {
  // Imported after the environment is loaded, so every module sees the same configuration.
  const { getDb } = await import("../src/core/db/client");
  const { processOutboxBatch } = await import("../src/core/events/outbox");
  const { logger } = await import("../src/core/logging/logger");
  const { buildEventHandlers } = await import("../src/modules/event-handlers");
  const { expireOrderHolds } = await import("../src/modules/sales");
  const { reportExpiredInvitations } = await import("../src/modules/admissions");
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

  let tasksRunAt = 0;
  const runScheduledTasks = async () => {
    if (Date.now() - tasksRunAt < TASKS_INTERVAL_MS) return;
    tasksRunAt = Date.now();
    // Each task is idempotent: a run that finds nothing does nothing; a failure is logged and retried next minute.
    const holds = await expireOrderHolds().catch((error: unknown) => {
      logger.error({ err: error }, "end of order holds failed");
      return null;
    });
    if (holds && (holds.expired > 0 || holds.keptForPayment > 0)) logger.info(holds, "order holds checked");
    const invitations = await reportExpiredInvitations().catch((error: unknown) => {
      logger.error({ err: error }, "report of expired invitations failed");
      return null;
    });
    if (invitations && invitations.reported > 0) logger.info(invitations, "expired invitations reported");
  };

  try {
    while (!stop.signal.aborted) {
      await runScheduledTasks();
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
