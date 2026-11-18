/** PostgreSQL SQLSTATEs that mean "retry the whole transaction": serialization failure, deadlock. */
const RETRYABLE_SQLSTATES = new Set(["40001", "40P01"]);

function readString(value: unknown, key: string): string | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const field: unknown = Reflect.get(value, key);
  return typeof field === "string" ? field : undefined;
}

/**
 * True when a transaction lost a serialization conflict or a deadlock and can
 * be run again. Prisma reports it either as error code P2034 or, with the
 * PostgreSQL driver adapter, as a `DriverAdapterError` whose cause carries the
 * SQLSTATE.
 */
export function isWriteConflict(error: unknown): boolean {
  if (readString(error, "code") === "P2034") return true;

  const cause: unknown = typeof error === "object" && error !== null ? Reflect.get(error, "cause") : undefined;
  return (
    readString(cause, "kind") === "TransactionWriteConflict" ||
    RETRYABLE_SQLSTATES.has(readString(cause, "originalCode") ?? "")
  );
}
