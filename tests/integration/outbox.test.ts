import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { withTransaction } from "@/core/db/transaction";
import {
  type NewOutboxEvent,
  type OutboxEventEnvelope,
  enqueueEvent,
  processOutboxBatch,
} from "@/core/events/outbox";

const db = getDb();
const NO_DELAY = { baseSeconds: 0, maxSeconds: 0 };

function newEvent(overrides: Partial<NewOutboxEvent> = {}): NewOutboxEvent {
  return {
    type: "seller.application.received",
    aggregateType: "seller_application",
    aggregateId: "app_1",
    payload: { companyName: "Garage du Port" },
    ...overrides,
  };
}

function enqueue(overrides: Partial<NewOutboxEvent> = {}) {
  return withTransaction((tx) => enqueueEvent(tx, newEvent(overrides)));
}

function recordingHandler() {
  const received: OutboxEventEnvelope[] = [];
  return {
    received,
    handler: async (event: OutboxEventEnvelope) => {
      received.push(event);
    },
  };
}

async function onlyEvent() {
  expect(await db.outboxEvent.count()).toBe(1);
  return db.outboxEvent.findFirstOrThrow();
}

/** What a second worker does when it takes over an event whose lock expired. */
function takeOverLock() {
  return db.outboxEvent.updateMany({ data: { attempts: { increment: 1 }, lockedAt: new Date() } });
}

describe("enqueueEvent", () => {
  it("does not keep an event whose transaction rolled back", async () => {
    const attempt = withTransaction(async (tx) => {
      await enqueueEvent(tx, newEvent());
      throw new Error("the business change failed");
    });

    await expect(attempt).rejects.toThrow("the business change failed");
    expect(await db.outboxEvent.count()).toBe(0);
  });

  it("ignores a second event with the same dedupe key", async () => {
    await enqueue({ dedupeKey: "application:app_1:received" });
    await enqueue({ dedupeKey: "application:app_1:received" });

    expect(await db.outboxEvent.count()).toBe(1);
  });
});

describe("processOutboxBatch", () => {
  it("delivers a committed event to its handler, then never again", async () => {
    await enqueue();
    const { received, handler } = recordingHandler();
    const handlers = { "seller.application.received": handler };

    const first = await processOutboxBatch(handlers);
    const second = await processOutboxBatch(handlers);

    expect(first).toEqual({ delivered: 1, retried: 0, failed: 0 });
    expect(second).toEqual({ delivered: 0, retried: 0, failed: 0 });
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({
      type: "seller.application.received",
      aggregateType: "seller_application",
      aggregateId: "app_1",
      payload: { companyName: "Garage du Port" },
      attempts: 1,
    });
    const row = await onlyEvent();
    expect(row.status).toBe("DONE");
    expect(row.processedAt).toBeInstanceOf(Date);
  });

  it("puts a failed event back in the queue with a delay", async () => {
    await enqueue();
    let calls = 0;
    const handlers = {
      "seller.application.received": async () => {
        calls += 1;
        throw new Error("mail provider timed out");
      },
    };
    const options = { retry: { baseSeconds: 60, maxSeconds: 60 } };

    const first = await processOutboxBatch(handlers, options);
    const second = await processOutboxBatch(handlers, options);

    expect(first).toEqual({ delivered: 0, retried: 1, failed: 0 });
    expect(second).toEqual({ delivered: 0, retried: 0, failed: 0 });
    expect(calls).toBe(1);
    const row = await onlyEvent();
    expect(row.status).toBe("PENDING");
    expect(row.attempts).toBe(1);
    expect(row.lastError).toBe("mail provider timed out");
    expect(row.availableAt.getTime()).toBeGreaterThan(Date.now() + 30_000);
  });

  it("marks an event as failed after the maximum number of attempts", async () => {
    await enqueue();
    let calls = 0;
    const handlers = {
      "seller.application.received": async () => {
        calls += 1;
        throw new Error("still failing");
      },
    };
    const options = { maxAttempts: 2, retry: NO_DELAY };

    await processOutboxBatch(handlers, options);
    const second = await processOutboxBatch(handlers, options);
    const third = await processOutboxBatch(handlers, options);

    expect(second).toEqual({ delivered: 0, retried: 0, failed: 1 });
    expect(third).toEqual({ delivered: 0, retried: 0, failed: 0 });
    expect(calls).toBe(2);
    expect((await onlyEvent()).status).toBe("FAILED");
  });

  it("takes back an event left locked by a crashed worker", async () => {
    await enqueue();
    await db.outboxEvent.updateMany({
      data: { status: "PROCESSING", attempts: 1, lockedAt: new Date(Date.now() - 10 * 60_000) },
    });
    const { received, handler } = recordingHandler();

    const result = await processOutboxBatch({ "seller.application.received": handler }, { lockTimeoutSeconds: 60 });

    expect(result.delivered).toBe(1);
    expect(received[0]?.attempts).toBe(2);
    expect((await onlyEvent()).status).toBe("DONE");
  });

  it("leaves alone an event that another worker locked recently", async () => {
    await enqueue();
    await db.outboxEvent.updateMany({ data: { status: "PROCESSING", attempts: 1, lockedAt: new Date() } });
    const { received, handler } = recordingHandler();

    await processOutboxBatch({ "seller.application.received": handler }, { lockTimeoutSeconds: 60 });

    expect(received).toHaveLength(0);
    expect((await onlyEvent()).status).toBe("PROCESSING");
  });

  it("abandons an event whose lock expired on its last attempt", async () => {
    await enqueue();
    await db.outboxEvent.updateMany({
      data: { status: "PROCESSING", attempts: 3, lockedAt: new Date(Date.now() - 10 * 60_000) },
    });
    const { received, handler } = recordingHandler();

    const result = await processOutboxBatch(
      { "seller.application.received": handler },
      { maxAttempts: 3, lockTimeoutSeconds: 60 },
    );

    expect(result).toEqual({ delivered: 0, retried: 0, failed: 1 });
    expect(received).toHaveLength(0);
    expect((await onlyEvent()).status).toBe("FAILED");
  });

  it("does not complete an event whose lock was taken over while its handler ran", async () => {
    await enqueue();
    const handlers = { "seller.application.received": async () => void (await takeOverLock()) };

    const result = await processOutboxBatch(handlers, { batchSize: 1 });

    expect(result).toEqual({ delivered: 0, retried: 0, failed: 0 });
    const row = await onlyEvent();
    expect(row.status).toBe("PROCESSING");
    expect(row.attempts).toBe(2);
  });

  it("does not requeue an event whose lock was taken over while its handler failed", async () => {
    await enqueue();
    const handlers = {
      "seller.application.received": async () => {
        await takeOverLock();
        throw new Error("slow handler finally failed");
      },
    };

    const result = await processOutboxBatch(handlers, { batchSize: 1, retry: NO_DELAY });

    expect(result).toEqual({ delivered: 0, retried: 0, failed: 0 });
    const row = await onlyEvent();
    expect(row.status).toBe("PROCESSING");
    expect(row.lastError).toBeNull();
  });

  it("locks an event only while its own handler runs", async () => {
    await enqueue({ aggregateId: "first" });
    await enqueue({ aggregateId: "second" });
    const lockedDuringHandler: number[] = [];
    const handlers = {
      "seller.application.received": async () => {
        lockedDuringHandler.push(await db.outboxEvent.count({ where: { status: "PROCESSING" } }));
      },
    };

    const result = await processOutboxBatch(handlers);

    expect(result.delivered).toBe(2);
    expect(lockedDuringHandler).toEqual([1, 1]);
  });

  it("keeps the default lock timeout when the option is passed as undefined", async () => {
    await enqueue();
    await db.outboxEvent.updateMany({
      data: { status: "PROCESSING", attempts: 1, lockedAt: new Date(Date.now() - 60 * 60_000) },
    });
    const { received, handler } = recordingHandler();

    await processOutboxBatch(
      { "seller.application.received": handler },
      { lockTimeoutSeconds: undefined, batchSize: undefined },
    );

    expect(received).toHaveLength(1);
  });

  it("leaves events without a registered handler pending", async () => {
    await enqueue({ type: "order.confirmed" });
    const { received, handler } = recordingHandler();

    await processOutboxBatch({ "seller.application.received": handler });

    expect(received).toHaveLength(0);
    expect((await onlyEvent()).status).toBe("PENDING");
  });

  it("skips events that another worker is claiming, without waiting for it", async () => {
    await enqueue({ aggregateId: "held_by_other_worker" });
    await enqueue({ aggregateId: "free" });
    const { received, handler } = recordingHandler();

    // The open transaction plays a second worker in the middle of its claim.
    const result = await db.$transaction(async (otherWorker) => {
      await otherWorker.$queryRaw`
        SELECT id FROM outbox_events WHERE aggregate_id = 'held_by_other_worker' FOR UPDATE`;
      return processOutboxBatch({ "seller.application.received": handler });
    });

    expect(result).toEqual({ delivered: 1, retried: 0, failed: 0 });
    expect(received.map((event) => event.aggregateId)).toEqual(["free"]);
    const held = await db.outboxEvent.findFirstOrThrow({ where: { aggregateId: "held_by_other_worker" } });
    expect(held.status).toBe("PENDING");
    expect(held.attempts).toBe(0);
  });
});
