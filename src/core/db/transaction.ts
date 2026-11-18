import { setTimeout as sleep } from "node:timers/promises";
import { ConflictError } from "@/core/errors/app-error";
import { type Prisma, getDb } from "./client";
import { isWriteConflict } from "./write-conflict";

/** Database handle bound to an open transaction. */
export type DbTransaction = Prisma.TransactionClient;

export type TransactionOptions = {
  /** Defaults to the database default (READ COMMITTED). Use "Serializable" for stock and money. */
  isolationLevel?: Prisma.TransactionIsolationLevel;
  /** Total number of runs when the transaction loses a write conflict. Defaults to 3. */
  maxAttempts?: number;
};

const DEFAULT_MAX_ATTEMPTS = 3;

/**
 * Runs `work` in one database transaction: everything it writes is committed
 * together, or nothing is. A transaction that loses a serialization conflict or
 * a deadlock is run again, so `work` must only touch the database through `tx`
 * (no e-mail, no file, no external call): emit an outbox event instead.
 *
 * Any other error is rethrown as it is, without a second run. A conflict that
 * outlasts the allowed attempts becomes a `ConflictError` the user can act on.
 */
export async function withTransaction<Result>(
  work: (tx: DbTransaction) => Promise<Result>,
  options: TransactionOptions = {},
): Promise<Result> {
  const maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;

  for (let attempt = 1; ; attempt += 1) {
    try {
      return await getDb().$transaction(work, { isolationLevel: options.isolationLevel });
    } catch (error) {
      if (!isWriteConflict(error)) throw error;
      if (attempt >= maxAttempts) {
        throw new ConflictError("Une autre opération a modifié ces données au même moment. Veuillez réessayer.", {
          cause: error,
        });
      }
      // A short random pause keeps two losers from colliding again immediately.
      await sleep(Math.random() * 25 * attempt);
    }
  }
}
