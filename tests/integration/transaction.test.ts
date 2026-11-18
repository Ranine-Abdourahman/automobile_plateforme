import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { type DbTransaction, withTransaction } from "@/core/db/transaction";
import { ConflictError } from "@/core/errors/app-error";

const db = getDb();

function insertEvent(tx: DbTransaction, aggregateId: string) {
  return tx.outboxEvent.create({
    data: { type: "test.event", aggregateType: "test", aggregateId, payload: {} },
  });
}

/**
 * Two transactions that each count the rows, wait until both have counted, then
 * insert one row. Under SERIALIZABLE isolation PostgreSQL must abort one of them.
 */
function conflictingPair(maxAttempts: number) {
  let reads = 0;
  let release: () => void = () => {};
  const bothHaveRead = new Promise<void>((resolve) => {
    release = resolve;
  });
  let executions = 0;

  const run = () =>
    withTransaction(
      async (tx) => {
        executions += 1;
        const seen = await tx.outboxEvent.count();
        reads += 1;
        if (reads >= 2) release();
        await bothHaveRead;
        await insertEvent(tx, `seen-${seen}`);
      },
      { isolationLevel: "Serializable", maxAttempts },
    );

  return { run, executions: () => executions };
}

describe("withTransaction", () => {
  it("commits what the work wrote and returns its result", async () => {
    const result = await withTransaction(async (tx) => {
      await insertEvent(tx, "a");
      return "done";
    });

    expect(result).toBe("done");
    expect(await db.outboxEvent.count()).toBe(1);
  });

  it("rolls back every write when the work throws, and rethrows the same error", async () => {
    const failure = new Error("business rule refused");
    let executions = 0;

    const attempt = withTransaction(async (tx) => {
      executions += 1;
      await insertEvent(tx, "a");
      await insertEvent(tx, "b");
      throw failure;
    });

    await expect(attempt).rejects.toBe(failure);
    expect(await db.outboxEvent.count()).toBe(0);
    expect(executions).toBe(1);
  });

  it("reports a conflict that outlasts the allowed attempts as a conflict, not a crash", async () => {
    const pair = conflictingPair(1);

    const outcomes = await Promise.allSettled([pair.run(), pair.run()]);

    const rejected = outcomes.filter((outcome) => outcome.status === "rejected");
    expect(rejected).toHaveLength(1);
    expect(rejected[0]?.reason).toBeInstanceOf(ConflictError);
    expect(await db.outboxEvent.count()).toBe(1);
  });

  it("retries the transaction that lost a serialization conflict", async () => {
    const pair = conflictingPair(3);

    await Promise.all([pair.run(), pair.run()]);

    expect(pair.executions()).toBe(3);
    const rows = await db.outboxEvent.findMany({ select: { aggregateId: true }, orderBy: { aggregateId: "asc" } });
    expect(rows.map((row) => row.aggregateId)).toEqual(["seen-0", "seen-1"]);
  });
});
