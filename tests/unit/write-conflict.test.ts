import { describe, expect, it } from "vitest";
import { isWriteConflict } from "@/core/db/write-conflict";

describe("isWriteConflict", () => {
  it("recognises the conflict reported by the PostgreSQL driver adapter", () => {
    const error = new Error("TransactionWriteConflict", {
      cause: { originalCode: "40001", kind: "TransactionWriteConflict" },
    });

    expect(isWriteConflict(error)).toBe(true);
  });

  it("recognises a deadlock by its SQLSTATE", () => {
    const error = new Error("deadlock detected", { cause: { originalCode: "40P01", kind: "postgres" } });

    expect(isWriteConflict(error)).toBe(true);
  });

  it("recognises the Prisma write-conflict code", () => {
    expect(isWriteConflict(Object.assign(new Error("write conflict"), { code: "P2034" }))).toBe(true);
  });

  it("does not treat a unique violation or an ordinary error as a conflict to retry", () => {
    expect(isWriteConflict(Object.assign(new Error("unique"), { code: "P2002" }))).toBe(false);
    expect(isWriteConflict(new Error("business rule refused"))).toBe(false);
    expect(isWriteConflict(undefined)).toBe(false);
  });
});
