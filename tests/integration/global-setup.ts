import { execSync } from "node:child_process";
import { Client } from "pg";
import { assertTestDatabaseUrl } from "./test-database";

/**
 * Tests commit hundreds of small transactions. Not waiting for the disk at
 * each commit makes the run several times faster; a crash could lose the last
 * commits of this database, which holds nothing but test rows, and can never
 * corrupt it. The setting belongs to the test database only.
 */
async function relaxDurability(url: string): Promise<void> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(
      "DO $$ BEGIN EXECUTE format('ALTER DATABASE %I SET synchronous_commit TO off', current_database()); END $$",
    );
  } finally {
    await client.end();
  }
}

/** Applies the migrations to the dedicated test database before the run. */
export default async function setup(): Promise<void> {
  const url = assertTestDatabaseUrl(process.env.TEST_DATABASE_URL);
  execSync("pnpm prisma migrate deploy", {
    stdio: "pipe",
    env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url },
  });
  await relaxDurability(url);
}
