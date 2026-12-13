/**
 * Lot 25: the database part of the check before opening. Migrations compared
 * with the code, settings that a calculation needs, fictitious accounts, and
 * a worker that no longer follows.
 */
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { type ReadinessCheck, assessDatabase } from "@/modules/operations/launch-readiness";
import { setUpSettings } from "../customers/helpers";
import { createAdmin } from "../fixtures";

const db = getDb();
const MIGRATIONS = path.resolve("prisma/migrations");
const stateOf = (checks: ReadinessCheck[], key: string) => checks.find((item) => item.key === key)?.state;

describe("assessDatabase (lot 25)", () => {
  it("finds the migrations of the code applied", async () => {
    const checks = await assessDatabase("preproduction", { migrationsDir: MIGRATIONS });
    expect(stateOf(checks, "databaseReachable")).toBe("ok");
    expect(stateOf(checks, "migrations")).toBe("ok");
  });

  it("blocks a code that carries a migration not applied, and a database ahead of the code", async () => {
    // Copies of the folder list only (empty folders): the shared test database is not touched.
    const names = (await readdir(MIGRATIONS, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
    const root = await mkdtemp(path.join(tmpdir(), "launch-check-"));
    try {
      const ahead = path.join(root, "code-ahead");
      for (const name of [...names, "99991231000000_not_applied"]) await mkdir(path.join(ahead, name), { recursive: true });
      const codeAhead = (await assessDatabase("preproduction", { migrationsDir: ahead })).find((item) => item.key === "migrations");
      expect(codeAhead?.state).toBe("blocking");
      expect(codeAhead?.detail).toMatch(/^1 migration/);

      const behind = path.join(root, "code-behind");
      for (const name of names.slice(0, -1)) await mkdir(path.join(behind, name), { recursive: true });
      const codeBehind = (await assessDatabase("preproduction", { migrationsDir: behind })).find((item) => item.key === "migrations");
      expect(codeBehind?.state).toBe("blocking");
      expect(codeBehind?.detail).toContain(names.at(-1));
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("blocks, in both targets, a setting that a calculation needs; brand and contact only wait in pre-production", async () => {
    const empty = await assessDatabase("preproduction", { migrationsDir: MIGRATIONS });
    for (const key of ["onboarding", "orderHold", "currencies", "paymentMethods", "commission", "categories", "secondFactor"]) {
      expect(stateOf(empty, `setting.${key}`)).toBe("blocking");
    }
    expect(stateOf(empty, "setting.brand")).toBe("warning");
    expect(stateOf(empty, "setting.contact")).toBe("warning");

    const production = await assessDatabase("production", { migrationsDir: MIGRATIONS });
    expect(stateOf(production, "setting.brand")).toBe("blocking");
    expect(stateOf(production, "setting.contact")).toBe("blocking");

    await setUpSettings();
    const configured = await assessDatabase("preproduction", { migrationsDir: MIGRATIONS });
    expect(stateOf(configured, "setting.onboarding")).toBe("ok");
    expect(stateOf(configured, "setting.orderHold")).toBe("ok");
    expect(stateOf(configured, "setting.currencies")).toBe("ok");
  });

  it("accepts fictitious accounts in pre-production and blocks them in production", async () => {
    expect(stateOf(await assessDatabase("production", { migrationsDir: MIGRATIONS }), "fictitiousAccounts")).toBe("ok");
    await createAdmin(); // admin-…@example.test
    await createAdmin({ email: `someone-${Date.now()}@example.com` });
    await createAdmin({ email: `real-${Date.now()}@plateforme.dj` }); // a real-looking address is not counted
    expect(stateOf(await assessDatabase("preproduction", { migrationsDir: MIGRATIONS }), "fictitiousAccounts")).toBe("ok");
    const production = await assessDatabase("production", { migrationsDir: MIGRATIONS });
    expect(stateOf(production, "fictitiousAccounts")).toBe("blocking");
    expect(production.find((item) => item.key === "fictitiousAccounts")?.detail).toMatch(/^2 /);
  });

  it("warns when events wait for more than fifteen minutes, which means no worker runs", async () => {
    const now = new Date("2026-12-13T09:00:00Z");
    const event = { type: "test.fictitious", aggregateType: "test", aggregateId: "1", payload: {} };
    await db.outboxEvent.create({ data: { ...event, availableAt: new Date(now.getTime() - 5 * 60_000) } });
    expect(stateOf(await assessDatabase("preproduction", { migrationsDir: MIGRATIONS, now }), "worker")).toBe("ok");
    await db.outboxEvent.create({ data: { ...event, availableAt: new Date(now.getTime() - 20 * 60_000) } });
    expect(stateOf(await assessDatabase("preproduction", { migrationsDir: MIGRATIONS, now }), "worker")).toBe("warning");
  });
});
