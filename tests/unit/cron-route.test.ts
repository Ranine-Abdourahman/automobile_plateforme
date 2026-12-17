/**
 * Lot 25: the scheduled route only runs for the host, which holds CRON_SECRET.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const SECRET = "fictitious-cron-secret-1234567890";
const env = { CRON_SECRET: SECRET as string | undefined };
const runBackgroundPass = vi.fn();

vi.mock("@/core/config/env", () => ({ getEnv: () => env }));
vi.mock("@/modules/background-pass", () => ({ runBackgroundPass: (...args: unknown[]) => runBackgroundPass(...args) }));

const { GET } = await import("@/app/api/cron/background/route");
const call = (authorization?: string) =>
  GET(new Request("https://demo.example.test/api/cron/background", { headers: authorization ? { authorization } : {} }));

describe("GET /api/cron/background (lot 25)", () => {
  beforeEach(() => {
    env.CRON_SECRET = SECRET;
    runBackgroundPass.mockReset();
    runBackgroundPass.mockResolvedValue({ tasksRun: true, delivered: 2, retried: 0, failed: 0, stoppedByBudget: false });
  });

  it("runs one pass for the host and answers its report, never cached", async () => {
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ delivered: 2 });
    expect(runBackgroundPass).toHaveBeenCalledTimes(1);
  });

  it.each([undefined, "Bearer wrong-fictitious-secret-000"])("refuses %j with 401 and runs nothing", async (header) => {
    const response = await call(header);
    expect(response.status).toBe(401);
    expect(runBackgroundPass).not.toHaveBeenCalled();
  });

  it("refuses every call while no secret is configured", async () => {
    env.CRON_SECRET = undefined;
    expect((await call("Bearer undefined")).status).toBe(401);
    expect(runBackgroundPass).not.toHaveBeenCalled();
  });

  it("says a failed pass is a failure", async () => {
    runBackgroundPass.mockRejectedValue(new Error("database unreachable"));
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "background_pass_failed" });
  });
});
