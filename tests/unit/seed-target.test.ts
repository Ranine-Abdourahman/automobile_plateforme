import { describe, expect, it } from "vitest";
import { assertSeedTarget } from "../../prisma/seed/seed-target";

const LOCAL_DEV = "postgresql://postgres:secret-password@localhost:5434/marketplace_dev";
const REMOTE_DEMO = "postgresql://app:secret-password@ep-fictitious-pooler.eu-central-1.aws.neon.tech/marketplace_demo?sslmode=require";

describe("assertSeedTarget", () => {
  it.each([
    ["the local development database", LOCAL_DEV],
    ["a local test database", "postgresql://postgres:secret-password@127.0.0.1:5434/marketplace_test"],
    ["a remote database made for the demo (lot 25)", REMOTE_DEMO],
  ])("accepts %s", (_label, url) => {
    expect(assertSeedTarget(url, "development")).toBe(url);
  });

  it("refuses to run in production, even against a local or demo database", () => {
    expect(() => assertSeedTarget(LOCAL_DEV, "production")).toThrowError(/production/);
    expect(() => assertSeedTarget(REMOTE_DEMO, "production")).toThrowError(/production/);
  });

  it.each([
    ["a remote server", "postgresql://app:secret-password@db.example.com:5432/marketplace_dev"],
    ["a remote database that is not a demo one", "postgresql://app:secret-password@db.example.com:5432/marketplace"],
    ["a name that merely contains demo", "postgresql://app:secret-password@db.example.com:5432/demo_marketplace"],
    ["a database that is not named as a development or test one", "postgresql://postgres:secret-password@localhost:5434/marketplace"],
    ["a production-looking name that merely contains dev", "postgresql://postgres:secret-password@localhost:5434/dev_marketplace_prod"],
    ["a malformed address", "not a url"],
    ["a missing address", undefined],
  ])("refuses %s", (_label, url) => {
    expect(() => assertSeedTarget(url, "development")).toThrowError(/local database/);
  });

  it("never repeats the address, which contains the password", () => {
    const remote = "postgresql://app:secret-password@db.example.com:5432/marketplace_dev";

    expect(() => assertSeedTarget(remote, "development")).toThrowError(
      expect.objectContaining({ message: expect.not.stringContaining("secret-password") }),
    );
  });
});
