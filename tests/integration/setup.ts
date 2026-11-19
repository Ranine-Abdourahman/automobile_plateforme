import { afterAll, beforeEach } from "vitest";
import { getDb } from "@/core/db/client";
import { assertTestDatabaseUrl } from "./test-database";

// The integration project points DATABASE_URL at TEST_DATABASE_URL (see vitest.config.mts).
assertTestDatabaseUrl(process.env.DATABASE_URL);

const db = getDb();

/**
 * Every test starts from an empty database, reference tables included.
 *
 * Rows are deleted with triggers and foreign keys suspended for this one
 * statement (`session_replication_role`), which also empties the tables whose
 * rows are otherwise permanent (ledger, audit, history). It is about fifty
 * times faster here than a TRUNCATE of every table, and needs a superuser:
 * the local server and a CI container both connect as one. The guard above
 * makes sure this can only ever run in a database reserved for tests.
 */
const EMPTY_EVERY_TABLE = `
  DO $$
  DECLARE
    table_name text;
  BEGIN
    SET LOCAL session_replication_role = replica;
    FOR table_name IN
      SELECT quote_ident(tablename) FROM pg_tables
      WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
    LOOP
      EXECUTE 'DELETE FROM ' || table_name;
    END LOOP;
  END
  $$`;

beforeEach(async () => {
  await db.$executeRawUnsafe(EMPTY_EVERY_TABLE);
});

afterAll(async () => {
  await db.$disconnect();
});
