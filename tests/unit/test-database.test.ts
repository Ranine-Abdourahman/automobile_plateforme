import { describe, expect, it } from "vitest";
import { assertTestDatabaseUrl } from "../integration/test-database";

describe("assertTestDatabaseUrl", () => {
  it("accepts a database whose name ends with _test", () => {
    expect(() => assertTestDatabaseUrl("postgresql://postgres:x@localhost:5434/marketplace_test")).not.toThrow();
  });

  it.each([
    ["the development database", "postgresql://postgres:x@localhost:5434/marketplace_dev"],
    ["a name that merely contains the word", "postgresql://postgres:x@db.internal/contest_prod"],
    ["a missing value", undefined],
    ["an empty value", ""],
  ])("refuses %s", (_label, url) => {
    expect(() => assertTestDatabaseUrl(url)).toThrowError(/test database/);
  });

  it("never repeats the URL in its error", () => {
    const url = "postgresql://postgres:s3cretPassw0rd@db.internal/marketplace_prod";

    expect(() => assertTestDatabaseUrl(url)).toThrowError(/^(?!.*s3cretPassw0rd)/);
  });
});
