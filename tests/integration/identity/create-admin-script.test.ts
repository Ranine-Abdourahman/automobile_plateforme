/**
 * `pnpm admin:create` is the only way to create an administrator. Automation
 * runs it without a terminal, with the three answers on standard input: it
 * must then either create the account or fail loudly, never stop in silence.
 */
import { spawn } from "node:child_process";
import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";

const db = getDb();
const PASSWORD = "mot-de-passe-du-script-7";

type ScriptResult = { exitCode: number | null; stdout: string; stderr: string };

/** Runs the script as `pnpm admin:create` does, against the test database of this process. */
function runCreateAdmin(standardInput: string): Promise<ScriptResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["node_modules/tsx/dist/cli.mjs", "scripts/create-admin.ts"], { env: process.env });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString("utf8")));
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString("utf8")));
    child.on("error", reject);
    child.on("close", (exitCode) => resolve({ exitCode, stdout, stderr }));
    child.stdin.end(standardInput);
  });
}

describe("pnpm admin:create without a terminal", () => {
  it("creates the administrator from three lines of standard input", async () => {
    const result = await runCreateAdmin(`admin.script@example.test\nAdmin Script\n${PASSWORD}\n`);

    expect(result.stderr).toBe("");
    expect(result.exitCode).toBe(0);
    const admin = await db.user.findUniqueOrThrow({
      where: { email: "admin.script@example.test" },
      select: { role: true, fullName: true, credential: { select: { passwordHash: true } } },
    });
    expect(admin).toMatchObject({ role: "ADMIN", fullName: "Admin Script" });
    expect(admin.credential?.passwordHash).toMatch(/^scrypt\$/);
    expect(result.stdout).toContain("admin.script@example.test");
    expect(result.stdout).not.toContain(PASSWORD);
  }, 60_000);

  it("fails loudly when an answer is missing, and creates nothing", async () => {
    const result = await runCreateAdmin("admin.script@example.test\nAdmin Script\n");

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain("Création impossible");
    expect(await db.user.count({ where: { role: "ADMIN" } })).toBe(0);
  }, 60_000);

  it("refuses a password that is too short, without repeating it", async () => {
    const result = await runCreateAdmin("admin.script@example.test\nAdmin Script\ncourt\n");

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain("12 caractères");
    expect(result.stderr).not.toContain("court");
    expect(await db.user.count({ where: { role: "ADMIN" } })).toBe(0);
  }, 60_000);
});
