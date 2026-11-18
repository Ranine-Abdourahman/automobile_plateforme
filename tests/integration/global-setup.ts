import { execSync } from "node:child_process";
import { assertTestDatabaseUrl } from "./test-database";

/** Applies the migrations to the dedicated test database before the run. */
export default function setup(): void {
  const url = assertTestDatabaseUrl(process.env.TEST_DATABASE_URL);
  execSync("pnpm prisma migrate deploy", {
    stdio: "pipe",
    env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url },
  });
}
