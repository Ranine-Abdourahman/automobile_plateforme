import { afterAll, beforeEach } from "vitest";
import { getDb } from "@/core/db/client";
import { assertTestDatabaseUrl } from "./test-database";

// The integration project points DATABASE_URL at TEST_DATABASE_URL (see vitest.config.mts).
assertTestDatabaseUrl(process.env.DATABASE_URL);

const db = getDb();

beforeEach(async () => {
  await db.$executeRaw`TRUNCATE TABLE outbox_events`;
});

afterAll(async () => {
  await db.$disconnect();
});
