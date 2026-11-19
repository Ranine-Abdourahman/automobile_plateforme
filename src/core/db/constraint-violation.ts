/**
 * A rule of the database refused a write: unique index, foreign key, CHECK
 * constraint, or one of the triggers of the `integrity_rules` migration.
 */
export type ConstraintViolation = {
  /** PostgreSQL SQLSTATE of class 23, e.g. 23505 (unique) or 23514 (check). */
  sqlState: string;
  /** Name of the constraint, index or rule, when the database names one. */
  constraint: string | undefined;
};

function readField(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;
}

function readString(value: unknown, key: string): string | undefined {
  const field = readField(value, key);
  return typeof field === "string" ? field : undefined;
}

/** PostgreSQL and the triggers of this project both write `constraint "name"` in the message. */
const CONSTRAINT_IN_MESSAGE = /constraint "([^"]+)"/;

/**
 * Tells which database rule refused a write, so a service can turn it into a
 * precise business error (unit already reserved, payment already recorded…).
 * Returns nothing for any other error, write conflicts included: those are
 * retried by `withTransaction`.
 *
 * Prisma wraps the driver error in `meta.driverAdapterError`; the adapter may
 * also throw it directly. Both carry the details in `cause`.
 */
export function readConstraintViolation(error: unknown): ConstraintViolation | undefined {
  const wrapped = readField(readField(readField(error, "meta"), "driverAdapterError"), "cause");
  const cause = wrapped ?? readField(error, "cause");

  const sqlState = readString(cause, "originalCode");
  if (!sqlState?.startsWith("23")) return undefined;

  const constraint =
    readString(readField(cause, "constraint"), "index") ??
    CONSTRAINT_IN_MESSAGE.exec(readString(cause, "originalMessage") ?? "")?.[1];
  return { sqlState, constraint };
}
