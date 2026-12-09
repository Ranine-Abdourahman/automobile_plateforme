import { type Prisma, getDb } from "@/core/db/client";
import type { DbTransaction } from "@/core/db/transaction";
import { logger } from "@/core/logging/logger";
import { type RetryDelayOptions, retryDelaySeconds } from "./retry-delay";

/**
 * Transactional outbox.
 *
 * A business change and the event that reports it are written in the same
 * transaction (`enqueueEvent`). A worker delivers committed events afterwards
 * (`processOutboxBatch`), so a rolled-back change never notifies anyone and a
 * crash never loses a notification.
 *
 * Delivery is at least once and unordered: every handler must be idempotent.
 */

export type NewOutboxEvent = {
  /** Dotted name of what happened, e.g. "seller.application.received". */
  type: string;
  aggregateType: string;
  aggregateId: string;
  /** Identifiers and facts only. Never a secret, a password or a one-time code. */
  payload: Prisma.InputJsonObject;
  /** Optional business key: a second event with the same key is ignored. */
  dedupeKey?: string;
};

export type OutboxEventEnvelope = {
  id: string;
  type: string;
  aggregateType: string;
  aggregateId: string;
  payload: Prisma.JsonValue;
  /** 1 on the first delivery attempt. */
  attempts: number;
};

/**
 * Reacts to one event. It may run more than once for the same event, and the
 * message of an error it throws is stored and logged: keep secrets out of it.
 */
export type OutboxHandler = (event: OutboxEventEnvelope) => Promise<void>;
export type OutboxHandlers = Record<string, OutboxHandler>;

export type OutboxOptions = {
  /** Maximum number of events handled by one call. */
  batchSize?: number;
  /** Delivery attempts before an event is marked FAILED for an administrator to look at. */
  maxAttempts?: number;
  /** A lock older than this belongs to a crashed or stuck worker and is taken over. */
  lockTimeoutSeconds?: number;
  retry?: RetryDelayOptions;
};

export type OutboxBatchResult = {
  delivered: number;
  retried: number;
  failed: number;
};

const DEFAULTS: Required<OutboxOptions> = {
  batchSize: 20,
  maxAttempts: 8,
  lockTimeoutSeconds: 300,
  retry: { baseSeconds: 30, maxSeconds: 3600 },
};

const MAX_ERROR_LENGTH = 500;

/** Records an event inside the transaction that makes the business change. */
export async function enqueueEvent(tx: DbTransaction, event: NewOutboxEvent): Promise<void> {
  await tx.outboxEvent.createMany({
    data: [
      {
        type: event.type,
        aggregateType: event.aggregateType,
        aggregateId: event.aggregateId,
        payload: event.payload,
        dedupeKey: event.dedupeKey ?? null,
      },
    ],
    // ON CONFLICT DO NOTHING: a replayed request does not produce a second event.
    skipDuplicates: true,
  });
}

type ClaimedRow = {
  id: string;
  type: string;
  aggregate_type: string;
  aggregate_id: string;
  payload: Prisma.JsonValue;
  attempts: number;
};

/**
 * Locks the next due event for this worker, or returns nothing.
 *
 * One event is taken at a time, so its lock starts right before its own
 * handler. `FOR UPDATE SKIP LOCKED` lets several workers run at once without
 * taking the same event; the materialised CTE guarantees the row is picked once.
 */
async function claimNext(
  types: string[],
  alreadyHandled: string[],
  lockTimeoutSeconds: number,
): Promise<ClaimedRow | undefined> {
  const rows = await getDb().$queryRaw<ClaimedRow[]>`
    WITH picked AS MATERIALIZED (
      SELECT id
      FROM outbox_events
      WHERE type = ANY(${types}::text[])
        AND id <> ALL(${alreadyHandled}::uuid[])
        AND (
          (status = 'PENDING' AND available_at <= now())
          OR (status = 'PROCESSING' AND locked_at < now() - make_interval(secs => ${lockTimeoutSeconds}::double precision))
        )
      ORDER BY available_at, id
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    UPDATE outbox_events AS event
    SET status = 'PROCESSING', locked_at = now(), attempts = event.attempts + 1
    FROM picked
    WHERE event.id = picked.id
    RETURNING event.id, event.type, event.aggregate_type, event.aggregate_id, event.payload, event.attempts`;
  return rows[0];
}

/**
 * Identifies one claim of one event. Every claim increments `attempts`, so a
 * worker whose lock was taken over no longer matches and cannot change the state.
 */
type Lock = { id: string; attempts: number };

async function writeState(lock: Lock, data: Prisma.OutboxEventUpdateManyMutationInput): Promise<boolean> {
  const { count } = await getDb().outboxEvent.updateMany({
    where: { id: lock.id, status: "PROCESSING", attempts: lock.attempts },
    data,
  });
  return count === 1;
}

/**
 * Marks the event delivered and drops what it carried sealed (`sealed…`
 * fields: an invitation token, a one-time code). Once the message has left,
 * nothing is left to decrypt, even with the key (lot 21).
 */
async function markDelivered(lock: Lock): Promise<boolean> {
  const count = await getDb().$executeRaw`
    UPDATE outbox_events
    SET status = 'DONE', processed_at = now(), locked_at = NULL, last_error = NULL,
        payload = (
          SELECT COALESCE(jsonb_object_agg(field.key, field.value), '{}'::jsonb)
          FROM jsonb_each(payload) AS field
          WHERE field.key NOT LIKE 'sealed%'
        )
    WHERE id = ${lock.id}::uuid AND status = 'PROCESSING' AND attempts = ${lock.attempts}`;
  return count === 1;
}

function markFailed(lock: Lock, reason: string): Promise<boolean> {
  return writeState(lock, { status: "FAILED", lockedAt: null, lastError: reason });
}

function scheduleRetry(lock: Lock, reason: string, delaySeconds: number): Promise<boolean> {
  return writeState(lock, {
    status: "PENDING",
    lockedAt: null,
    lastError: reason,
    availableAt: new Date(Date.now() + delaySeconds * 1000),
  });
}

function describeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.slice(0, MAX_ERROR_LENGTH);
}

type Outcome = keyof OutboxBatchResult;

/** Runs the handler of one claimed event and records what happened. */
async function deliver(
  row: ClaimedRow,
  handlers: OutboxHandlers,
  settings: Required<OutboxOptions>,
): Promise<Outcome | undefined> {
  const lock: Lock = { id: row.id, attempts: row.attempts };
  const context = { eventId: row.id, eventType: row.type, attempts: row.attempts };

  if (row.attempts > settings.maxAttempts) {
    // Its lock expired on the last allowed attempt: every worker crashed or hung on it.
    if (await markFailed(lock, "Abandoned: the previous attempts never completed.")) {
      logger.error(context, "outbox event abandoned");
      return "failed";
    }
  } else {
    let failure: string | undefined;
    try {
      await handlers[row.type]({
        id: row.id,
        type: row.type,
        aggregateType: row.aggregate_type,
        aggregateId: row.aggregate_id,
        payload: row.payload,
        attempts: row.attempts,
      });
    } catch (error) {
      failure = describeError(error);
    }

    // Recording the outcome is outside the try: a database failure here is not
    // a handler failure. It stops the batch and the lock timeout recovers the event.
    if (failure === undefined) {
      if (await markDelivered(lock)) return "delivered";
    } else if (row.attempts >= settings.maxAttempts) {
      if (await markFailed(lock, failure)) {
        logger.error({ ...context, reason: failure }, "outbox event failed permanently");
        return "failed";
      }
    } else if (await scheduleRetry(lock, failure, retryDelaySeconds(row.attempts, settings.retry))) {
      logger.warn({ ...context, reason: failure }, "outbox event will be retried");
      return "retried";
    }
  }

  logger.warn(context, "outbox event lock was taken over by another worker: its state was left untouched");
  return undefined;
}

/**
 * Delivers the due events to their handlers, one after the other, up to
 * `batchSize`. Only event types that have a handler are taken; the others stay
 * pending until a handler exists. An event is attempted at most once per call.
 */
export async function processOutboxBatch(
  handlers: OutboxHandlers,
  options: OutboxOptions = {},
): Promise<OutboxBatchResult> {
  const settings: Required<OutboxOptions> = {
    batchSize: options.batchSize ?? DEFAULTS.batchSize,
    maxAttempts: options.maxAttempts ?? DEFAULTS.maxAttempts,
    lockTimeoutSeconds: options.lockTimeoutSeconds ?? DEFAULTS.lockTimeoutSeconds,
    retry: options.retry ?? DEFAULTS.retry,
  };
  const result: OutboxBatchResult = { delivered: 0, retried: 0, failed: 0 };
  const types = Object.keys(handlers);
  const handled: string[] = [];

  while (types.length > 0 && handled.length < settings.batchSize) {
    const row = await claimNext(types, handled, settings.lockTimeoutSeconds);
    if (!row) break;
    handled.push(row.id);

    const outcome = await deliver(row, handlers, settings);
    if (outcome) result[outcome] += 1;
  }

  return result;
}
