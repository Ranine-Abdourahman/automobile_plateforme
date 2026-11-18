import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/health/route";
import { checkDatabase, toHealthResponse } from "@/core/services/database-status";

describe("checkDatabase", () => {
  it("reports the database as reachable", async () => {
    expect((await checkDatabase()).state).toBe("ok");
  });

  it("reports an unreachable database without repeating the driver error", async () => {
    const status = await checkDatabase(async () => {
      throw new Error("password authentication failed for user postgres at 10.0.0.5");
    });

    expect(status.state).toBe("unreachable");
    expect(status.detail).not.toContain("10.0.0.5");
  });
});

describe("toHealthResponse", () => {
  it("answers 503 with a minimal body when the database does not respond", async () => {
    const response = toHealthResponse({ service: "database", state: "unreachable", detail: "PostgreSQL does not answer." });

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "unavailable" });
  });
});

describe("GET /api/health", () => {
  it("answers 200 with a minimal body when the database responds", async () => {
    const response = await GET();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("forbids caching of the answer", async () => {
    const response = await GET();

    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
