import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATIONS_DIR = path.resolve("prisma/migrations");

/** The statements of a migration, without its `--` comments. */
function statements(sql: string): string {
  return sql.replace(/--.*$/gm, "");
}

const migrations = readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => {
    const raw = readFileSync(path.join(MIGRATIONS_DIR, entry.name, "migration.sql"), "utf8");
    return { name: entry.name, raw, sql: statements(raw) };
  });

describe("migrations", () => {
  it("are found", () => {
    expect(migrations.length).toBeGreaterThanOrEqual(3);
  });

  it.each(migrations)("$name creates no data: currencies, rates, fees and delays are never invented", ({ sql }) => {
    expect(sql).not.toMatch(/\b(INSERT\s+INTO|COPY\s+\w+\s+FROM)\b/i);
  });

  it.each(migrations)("$name destroys nothing: no table, column or row is removed", ({ sql }) => {
    expect(sql).not.toMatch(/\b(DROP\s+(TABLE|COLUMN|TYPE|SCHEMA)|TRUNCATE|DELETE\s+FROM)\b/i);
  });

  it.each(migrations)("$name uses Unix line endings, so its checksum is the same on every machine", ({ raw }) => {
    expect(raw).not.toContain("\r");
  });
});
