import { processOutboxBatch } from "@/core/events/outbox";
import { logger } from "@/core/logging/logger";
import { reportExpiredInvitations } from "@/modules/admissions";
import { buildEventHandlers } from "@/modules/event-handlers";
import { expireOrderHolds } from "@/modules/sales";

export type BackgroundPassReport = {
  tasksRun: boolean;
  delivered: number;
  retried: number;
  failed: number;
  /** True when the time budget ended the pass while events were still being handled. */
  stoppedByBudget: boolean;
};

const TASKS_INTERVAL_MS = 60_000;
let tasksRunAt = 0;

/**
 * One pass of the background work, for a host without a permanent worker
 * (lot 25, demo on Vercel): the scheduled tasks at most once a minute per
 * instance, then the due events until none is left or the time budget is
 * spent. It does what `pnpm worker --once` does; several passes may run at
 * once, as several workers may (an event is taken by one only, and each task
 * is idempotent).
 */
export async function runBackgroundPass(options: { budgetMs: number; clock?: () => number }): Promise<BackgroundPassReport> {
  const clock = options.clock ?? Date.now;
  const deadline = clock() + options.budgetMs;
  const report: BackgroundPassReport = { tasksRun: false, delivered: 0, retried: 0, failed: 0, stoppedByBudget: false };

  if (clock() - tasksRunAt >= TASKS_INTERVAL_MS) {
    tasksRunAt = clock();
    report.tasksRun = true;
    // A failure is logged and the task is tried again at the next pass, as in the worker.
    await expireOrderHolds().catch((error: unknown) => logger.error({ err: error }, "end of order holds failed"));
    await reportExpiredInvitations().catch((error: unknown) => logger.error({ err: error }, "report of expired invitations failed"));
  }

  const handlers = buildEventHandlers();
  while (clock() < deadline) {
    const result = await processOutboxBatch(handlers);
    report.delivered += result.delivered;
    report.retried += result.retried;
    report.failed += result.failed;
    if (result.delivered + result.retried + result.failed === 0) return report;
  }
  report.stoppedByBudget = true;
  return report;
}

/** For tests: forget when the tasks last ran. */
export function resetBackgroundPassClock(): void {
  tasksRunAt = 0;
}
