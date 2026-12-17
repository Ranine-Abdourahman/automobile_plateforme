/**
 * Lot 25: the background pass that replaces the worker on a host without a
 * permanent process (Vercel). It runs the scheduled tasks at most once a
 * minute, then the due events, and stops at its time budget.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { withTransaction } from "@/core/db/transaction";
import { enqueueEvent } from "@/core/events/outbox";
import { resetBackgroundPassClock, runBackgroundPass } from "@/modules/background-pass";

const db = getDb();

describe("runBackgroundPass (lot 25)", () => {
  beforeEach(() => resetBackgroundPassClock());

  it("runs the scheduled tasks, then stops as soon as no event is due", async () => {
    const report = await runBackgroundPass({ budgetMs: 10_000 });
    expect(report).toEqual({ tasksRun: true, delivered: 0, retried: 0, failed: 0, stoppedByBudget: false });
  });

  it("runs the scheduled tasks at most once a minute", async () => {
    let now = 1_000_000;
    const clock = () => now;
    expect((await runBackgroundPass({ budgetMs: 10_000, clock })).tasksRun).toBe(true);
    now += 30_000;
    expect((await runBackgroundPass({ budgetMs: 10_000, clock })).tasksRun).toBe(false);
    now += 31_000;
    expect((await runBackgroundPass({ budgetMs: 10_000, clock })).tasksRun).toBe(true);
  });

  it("leaves an event that no handler knows pending, and touches nothing once its budget is spent", async () => {
    await withTransaction((tx) =>
      enqueueEvent(tx, { type: "fictitious.event.without.handler", aggregateType: "test", aggregateId: "t_1", payload: {} }),
    );
    expect(await runBackgroundPass({ budgetMs: 10_000 })).toMatchObject({ delivered: 0, retried: 0, failed: 0, stoppedByBudget: false });
    expect(await runBackgroundPass({ budgetMs: 0 })).toMatchObject({ stoppedByBudget: true });
    expect((await db.outboxEvent.findFirstOrThrow()).status).toBe("PENDING");
  });
});
