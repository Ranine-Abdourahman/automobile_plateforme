/**
 * Lot 25: the environment part of the check before opening a pre-production
 * or a production. It reads states and names only: no configured value may
 * appear in what it returns.
 */
import { describe, expect, it } from "vitest";
import { type LaunchTarget, type ReadinessCheck, assessEnvironment, hasBlocking } from "@/modules/operations/launch-readiness";

// Fictitious values, for these tests only.
const SECRET_PASSWORD = "fictitious-smtp-password-123";
const KEY = Buffer.alloc(32, 7).toString("base64");
const READY: Record<string, string> = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://app:fictitious-db-password@db.internal.example:5432/marketplace",
  MAIL_TRANSPORT: "smtp",
  SMTP_HOST: "smtp.example.test",
  SMTP_PORT: "587",
  SMTP_USER: "fictitious-user",
  SMTP_PASSWORD: SECRET_PASSWORD,
  MAIL_FROM: "Plateforme <no-reply@example.test>",
  STORAGE_DRIVER: "local",
  APP_URL: "https://preprod.example.test",
  AUTH_ENCRYPTION_KEY: KEY,
  TRUSTED_PROXY_HOPS: "1",
  SEARCH_INDEXING: "closed",
};

const run = (target: LaunchTarget, overrides: Record<string, string | undefined> = {}) => assessEnvironment(target, { ...READY, ...overrides });
const stateOf = (checks: ReadinessCheck[], key: string) => checks.find((item) => item.key === key)?.state;

describe("assessEnvironment", () => {
  it("passes a complete pre-production environment, the local file storage being only a warning (CT-04)", () => {
    const checks = run("preproduction");
    expect(hasBlocking(checks)).toBe(false);
    expect(stateOf(checks, "storage")).toBe("warning");
    expect(checks.filter((item) => item.state === "warning").map((item) => item.key)).toEqual(["storage"]);
  });

  it("never returns a configured value", () => {
    const text = JSON.stringify([...run("production"), ...run("production", { NODE_ENV: "development", APP_URL: "http://localhost:3000", LOCAL_TEST_ADMIN_PASSWORD: "fictitious-test-password" })]);
    for (const value of [SECRET_PASSWORD, KEY, "fictitious-db-password", "db.internal.example", "fictitious-test-password", "preprod.example.test"]) {
      expect(text).not.toContain(value);
    }
  });

  it("blocks test variables in production and only warns in pre-production, naming them without their value", () => {
    const extra = { LOCAL_TEST_ADMIN_PASSWORD: "fictitious-test-password", SEED_DEMO_PASSWORD: "fictitious-demo-password", ACCEPTANCE_DATABASE_URL: "" };
    const production = run("production", extra);
    expect(stateOf(production, "testSecrets")).toBe("blocking");
    const detail = production.find((item) => item.key === "testSecrets")?.detail ?? "";
    expect(detail).toContain("LOCAL_TEST_ADMIN_PASSWORD");
    expect(detail).toContain("SEED_DEMO_PASSWORD");
    expect(detail).not.toContain("ACCEPTANCE_DATABASE_URL"); // empty: not set
    expect(stateOf(run("preproduction", extra), "testSecrets")).toBe("warning");
  });

  it.each([
    ["NODE_ENV not production", { NODE_ENV: "development" }, "nodeEnv"],
    ["NODE_ENV missing", { NODE_ENV: undefined }, "nodeEnv"],
    ["plain http address", { APP_URL: "http://preprod.example.test" }, "appUrl"],
    ["address of this machine", { APP_URL: "https://localhost:3000" }, "appUrl"],
    ["no e-mail service", { MAIL_TRANSPORT: "disabled" }, "mail"],
    ["no storage", { STORAGE_DRIVER: "disabled" }, "storage"],
    ["the test database", { DATABASE_URL: "postgresql://app:x@db.internal.example:5432/marketplace_test" }, "database"],
    ["the acceptance database", { DATABASE_URL: "postgresql://app:x@localhost:5434/marketplace_acceptance" }, "database"],
    ["an indexed pre-production", { SEARCH_INDEXING: "open" }, "indexing"],
  ])("blocks a pre-production with %s", (_label, overrides, key) => {
    expect(stateOf(run("preproduction", overrides), key)).toBe("blocking");
  });

  it("applies the production rules of the environment even when NODE_ENV says otherwise", () => {
    const checks = run("preproduction", { NODE_ENV: "development", TRUSTED_PROXY_HOPS: undefined });
    expect(stateOf(checks, "environment")).toBe("blocking");
    expect(checks.find((item) => item.key === "environment")?.detail).toContain("TRUSTED_PROXY_HOPS");
  });

  it("in production, a closed index and a verbose log are warnings, not blocks", () => {
    const checks = run("production", { LOG_LEVEL: "debug" });
    expect(hasBlocking(checks)).toBe(false);
    expect(stateOf(checks, "indexing")).toBe("warning");
    expect(stateOf(checks, "logLevel")).toBe("warning");
  });
});
