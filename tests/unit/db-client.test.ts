import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("database client", () => {
  it("can be imported without any database configuration, as a build does", async () => {
    vi.stubEnv("DATABASE_URL", undefined);
    vi.resetModules();

    await expect(import("@/core/db/client")).resolves.toHaveProperty("getDb");
  });

  it("names the missing variable when it is used without configuration", async () => {
    vi.stubEnv("DATABASE_URL", undefined);
    vi.resetModules();
    const { getDb } = await import("@/core/db/client");

    expect(() => getDb()).toThrowError(/DATABASE_URL/);
  });
});
