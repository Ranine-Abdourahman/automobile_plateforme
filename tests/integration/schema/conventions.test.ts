import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";

const db = getDb();

type Column = { table_name: string; column_name: string };

function names(columns: Column[]): string[] {
  return columns.map((column) => `${column.table_name}.${column.column_name}`);
}

describe("schema conventions", () => {
  it("knows exactly the three business roles", async () => {
    const roles = await db.$queryRaw<Array<{ label: string }>>`
      SELECT e.enumlabel AS label
      FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
      WHERE t.typname = 'user_role'
      ORDER BY e.enumsortorder`;

    expect(roles.map((role) => role.label)).toEqual(["CUSTOMER", "SELLER", "ADMIN"]);
  });

  it("stores no amount, rate or quantity as a floating-point number", async () => {
    const floats = await db.$queryRaw<Column[]>`
      SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND data_type IN ('real', 'double precision')`;

    expect(names(floats)).toEqual([]);
  });

  it("stores every amount as a whole number of minor units", async () => {
    const amounts = await db.$queryRaw<Array<Column & { data_type: string }>>`
      SELECT table_name, column_name, data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND column_name LIKE '%amount%'`;

    expect(amounts.length).toBeGreaterThan(10);
    expect(amounts.filter((column) => !column.column_name.endsWith("_minor") && column.column_name !== "amount_minor")).toEqual([]);
    expect(amounts.filter((column) => column.data_type !== "bigint")).toEqual([]);
  });

  it("keeps a currency next to every amount, tied to the currencies by a foreign key", async () => {
    const orphans = await db.$queryRaw<Array<{ table_name: string }>>`
      SELECT DISTINCT c.table_name
      FROM information_schema.columns c
      WHERE c.table_schema = 'public' AND c.column_name LIKE '%amount_minor'
        AND NOT EXISTS (
          SELECT 1
          FROM pg_constraint k
          JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = ANY (k.conkey)
          WHERE k.contype = 'f' AND k.conrelid = format('public.%I', c.table_name)::regclass
            AND a.attname = 'currency_code')`;

    expect(orphans).toEqual([]);
  });

  it("stores every instant with its time zone", async () => {
    const naive = await db.$queryRaw<Column[]>`
      SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name <> '_prisma_migrations'
        AND data_type IN ('timestamp without time zone', 'date', 'time without time zone')`;

    expect(names(naive)).toEqual([]);
  });

  it("keeps the database clock in UTC", async () => {
    const [setting] = await db.$queryRaw<Array<{ zone: string }>>`SELECT current_setting('TimeZone') AS zone`;

    expect(setting?.zone).toBe("UTC");
  });

  it("never deletes a row another row refers to: every foreign key restricts", async () => {
    const permissive = await db.$queryRaw<Array<{ name: string }>>`
      SELECT conname AS name FROM pg_constraint
      WHERE contype = 'f' AND connamespace = 'public'::regnamespace AND confdeltype <> 'r'`;

    expect(permissive).toEqual([]);
  });

  it("gives every table a primary key", async () => {
    const keyless = await db.$queryRaw<Array<{ name: string }>>`
      SELECT c.relname AS name FROM pg_class c
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
        AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'p')`;

    expect(keyless).toEqual([]);
  });

  it("gives no default to a business parameter that is still undecided", async () => {
    const defaults = await db.$queryRaw<Column[]>`
      SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND column_default IS NOT NULL
        AND (table_name, column_name) IN (
          ('reservations', 'expires_at'), ('seller_invitations', 'expires_at'),
          ('otp_challenges', 'expires_at'), ('otp_challenges', 'max_attempts'),
          ('commission_rules', 'rate_percent'), ('commission_rules', 'applies_after_discount'),
          ('commission_rules', 'includes_fees'), ('commission_rules', 'rounding_mode'))`;

    expect(names(defaults)).toEqual([]);
  });
});
