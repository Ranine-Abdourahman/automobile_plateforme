import { describe, expect, it } from "vitest";
import { readConstraintViolation } from "@/core/db/constraint-violation";

/** Shapes observed with Prisma 7.10 and the `pg` driver adapter. */
function prismaError(cause: Record<string, unknown>) {
  return Object.assign(new Error("Invalid invocation"), {
    code: "P2010",
    meta: { driverAdapterError: Object.assign(new Error("DriverAdapterError"), { cause }) },
  });
}

describe("readConstraintViolation", () => {
  it("reads the index of a unique violation", () => {
    const error = prismaError({
      originalCode: "23505",
      originalMessage: 'duplicate key value violates unique constraint "orders_active_vehicle_key"',
      kind: "UniqueConstraintViolation",
      constraint: { index: "orders_active_vehicle_key" },
    });

    expect(readConstraintViolation(error)).toEqual({ sqlState: "23505", constraint: "orders_active_vehicle_key" });
  });

  it("reads the name of a foreign key violation", () => {
    const error = prismaError({
      originalCode: "23503",
      originalMessage: 'insert or update on table "claims" violates foreign key constraint "claims_order_id_customer_id_fkey"',
      kind: "ForeignKeyConstraintViolation",
      constraint: { index: "claims_order_id_customer_id_fkey" },
    });

    expect(readConstraintViolation(error)).toEqual({
      sqlState: "23503",
      constraint: "claims_order_id_customer_id_fkey",
    });
  });

  it("reads the name of a CHECK constraint from the message, the only place it appears", () => {
    const error = prismaError({
      originalCode: "23514",
      originalMessage: 'new row for relation "payments" violates check constraint "payments_confirmation_check"',
      kind: "postgres",
    });

    expect(readConstraintViolation(error)).toEqual({ sqlState: "23514", constraint: "payments_confirmation_check" });
  });

  it("reads the rule named by a trigger of this project", () => {
    const error = prismaError({
      originalCode: "23P01",
      originalMessage: 'order on vehicle 42 violates constraint "orders_vehicle_not_reserved_by_other"',
      kind: "postgres",
    });

    expect(readConstraintViolation(error)).toEqual({
      sqlState: "23P01",
      constraint: "orders_vehicle_not_reserved_by_other",
    });
  });

  it("reports a violation that names no constraint, such as a missing value", () => {
    const error = prismaError({
      originalCode: "23502",
      originalMessage: 'null value in column "amount_minor" of relation "payments" violates not-null constraint',
      kind: "NullConstraintViolation",
    });

    expect(readConstraintViolation(error)).toEqual({ sqlState: "23502", constraint: undefined });
  });

  it("reads an adapter error that was thrown without the Prisma wrapper", () => {
    const error = Object.assign(new Error("DriverAdapterError"), {
      cause: { originalCode: "23505", originalMessage: "duplicate", constraint: { index: "users_email_key" } },
    });

    expect(readConstraintViolation(error)).toEqual({ sqlState: "23505", constraint: "users_email_key" });
  });

  it.each([
    ["a write conflict, which is retried and is not a broken rule", prismaError({ originalCode: "40001", originalMessage: "x" })],
    ["an ordinary error", new Error("boom")],
    ["a value that is not an error", "23505"],
    ["nothing", undefined],
  ])("ignores %s", (_label, error) => {
    expect(readConstraintViolation(error)).toBeUndefined();
  });
});
