import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/health/route";
import { checkDatabase, toHealthResponse } from "@/core/services/database-status";
import { createHealthProbe } from "@/core/services/health-probe";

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

describe("createHealthProbe", () => {
  const OK = { service: "database", state: "ok", detail: "PostgreSQL answers." } as const;
  const DOWN = { service: "database", state: "unreachable", detail: "PostgreSQL does not answer." } as const;

  /** A probe whose clock and database are in the hands of the test. */
  function probeUnderTest() {
    const state = { nowMs: 1_000_000, checks: 0, database: OK as typeof OK | typeof DOWN };
    const probe = createHealthProbe({
      now: () => state.nowMs,
      check: async () => {
        state.checks += 1;
        return state.database;
      },
    });
    return { probe, state };
  }

  it("queries the database once for a burst of callers, and answers every one of them", async () => {
    const { probe, state } = probeUnderTest();

    const answers = await Promise.all(Array.from({ length: 200 }, () => probe()));

    expect(answers.every((answer) => answer.status === 200)).toBe(true);
    expect(state.checks).toBe(1);
  });

  it("never turns the monitoring away, however many others call in a loop", async () => {
    const { probe, state } = probeUnderTest();
    for (let call = 0; call < 5_000; call += 1) await probe();

    expect((await probe()).status).toBe(200);
    expect(state.checks).toBe(1);
  });

  it("asks the database again once its last answer is two seconds old", async () => {
    const { probe, state } = probeUnderTest();
    await probe();

    state.nowMs += 1_999;
    await probe();
    expect(state.checks).toBe(1);

    state.nowMs += 1;
    await probe();
    expect(state.checks).toBe(2);
  });

  it("reports a database that stopped answering at the next check, and its return at the one after", async () => {
    const { probe, state } = probeUnderTest();
    expect((await probe()).status).toBe(200);

    state.database = DOWN;
    state.nowMs += 2_000;
    expect((await probe()).status).toBe(503);

    state.database = OK;
    state.nowMs += 2_000;
    expect((await probe()).status).toBe(200);
  });
});
