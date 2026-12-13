/**
 * Backup and restore exercise (lot 23, TEC-06), out of production: the test
 * database, holding a paid sale, is backed up, then restored into a new
 * database migrated to the same version, and the restored rows must give the
 * digests of the backup. A damaged backup, a target that is not empty and a
 * target at another version are refused without writing anything.
 */
import { execSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { BackupError, createBackup, restoreBackup, verifyBackup } from "@/core/backup/logical-backup";
import { getDb } from "@/core/db/client";
import { acceptQuote, confirmPayment, declarePayment, setPaymentMethod } from "@/modules/sales";
import { admin, quoted, recordTestRate, setUpSettings } from "../customers/helpers";

const SOURCE = process.env.DATABASE_URL ?? "";
const RESTORED = "marketplace_restore_test";
const work = mkdtempSync(path.join(tmpdir(), "sauvegarde-"));

function urlOf(name: string): string {
  const url = new URL(SOURCE);
  url.pathname = `/${name}`;
  return url.toString();
}

async function query<T extends Record<string, unknown>>(url: string, sql: string, values: unknown[] = []): Promise<T[]> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return (await client.query<T>(sql, values)).rows;
  } finally {
    await client.end();
  }
}

/** A new database at the version of the code: what an operator prepares before a restore. */
async function newDatabase(name: string): Promise<string> {
  await query(SOURCE, `DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  await query(SOURCE, `CREATE DATABASE "${name}"`);
  const url = urlOf(name);
  execSync("pnpm prisma migrate deploy", { stdio: "pipe", env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url } });
  return url;
}

let target = "";
beforeAll(async () => {
  target = await newDatabase(RESTORED);
}, 180_000);

afterAll(async () => {
  await query(SOURCE, `DROP DATABASE IF EXISTS "${RESTORED}" WITH (FORCE)`);
});

beforeEach(async () => {
  await setUpSettings();
  await recordTestRate("5.0000");
  await setPaymentMethod({ code: "mobile_money", labels: { fr: "Mobile money", en: "Mobile money" }, instructions: null, isActive: true });
});

/** A sale paid and confirmed: accounts, orders, ledger, audit and history all hold rows. */
async function paidSale() {
  const team = await admin();
  const sale = await quoted();
  const { orderReference } = await acceptQuote(sale.customer, { requestReference: sale.reference, versionId: sale.versionId });
  const { paymentReference } = await declarePayment(sale.customer, orderReference, { methodCode: "mobile_money", externalReference: `MM-S-${Date.now()}`, proof: null });
  await confirmPayment(team, paymentReference);
  return orderReference;
}

/** A folder of private files, as the local storage keeps them. */
function storage(): string {
  const dir = mkdtempSync(path.join(work, "stockage-"));
  mkdirSync(path.join(dir, "dossiers", "a"), { recursive: true });
  writeFileSync(path.join(dir, "dossiers", "a", "piece.pdf"), Buffer.from("%PDF-1.7 fictif"));
  writeFileSync(path.join(dir, "photo.jpg"), Buffer.from([0xff, 0xd8, 0xff, 0x00, 0x01]));
  return dir;
}

describe("backup and restore (lot 23)", () => {
  it("restores every row and every file into a new database, checked against the digests of the backup", async () => {
    const orderReference = await paidSale();
    const report = await createBackup({ databaseUrl: SOURCE, outputRoot: work, storageDir: storage() });
    expect(report.rows).toBeGreaterThan(20);
    expect(report.files).toBe(2);
    const manifest = await verifyBackup(report.directory);
    expect(JSON.stringify(manifest)).not.toContain(new URL(SOURCE).password || "\u0000");

    const files = mkdtempSync(path.join(work, "restaures-"));
    const restored = await restoreBackup({ databaseUrl: target, directory: report.directory, storageDir: files });
    expect(restored).toMatchObject({ tables: report.tables, rows: report.rows, files: 2 });
    expect(readFileSync(path.join(files, "dossiers", "a", "piece.pdf"), "utf8")).toBe("%PDF-1.7 fictif");

    const [order] = await query<{ status: string }>(target, "SELECT status::text FROM orders WHERE reference = $1", [orderReference]);
    expect(order?.status).toBe((await getDb().order.findUniqueOrThrow({ where: { reference: orderReference } })).status);
    const ledger = (url: string) => query<{ id: string; amount: string }>(url, "SELECT id::text, amount_minor::text AS amount FROM seller_ledger_entries ORDER BY id");
    expect(await ledger(target)).toEqual(await ledger(SOURCE));
    // The rules of the database work again after the load: an audit row stays permanent.
    await expect(query(target, "UPDATE audit_logs SET reason = 'changé'")).rejects.toThrow();

    // A second restore into the same database is refused: it is no longer empty.
    await expect(restoreBackup({ databaseUrl: target, directory: report.directory })).rejects.toThrow(/pas vide/);
  }, 120_000);

  it("refuses a damaged backup and a target at another version, without writing anything", async () => {
    await paidSale();
    const report = await createBackup({ databaseUrl: SOURCE, outputRoot: path.join(work, "b") });

    const damaged = path.join(work, "abimee");
    cpSync(report.directory, damaged, { recursive: true });
    const table = readdirSync(path.join(damaged, "tables")).find((name) => name.startsWith("orders"))!;
    const file = path.join(damaged, "tables", table);
    const data = readFileSync(file);
    data[data.length - 5] ^= 0xff;
    writeFileSync(file, data);
    await expect(verifyBackup(damaged)).rejects.toBeInstanceOf(BackupError);

    const older = path.join(work, "ancienne");
    cpSync(report.directory, older, { recursive: true });
    const manifest = JSON.parse(readFileSync(path.join(older, "manifest.json"), "utf8"));
    manifest.migrations.pop();
    writeFileSync(path.join(older, "manifest.json"), JSON.stringify(manifest));
    await expect(restoreBackup({ databaseUrl: SOURCE, directory: older })).rejects.toThrow(/migrations/);
    // The service database is never a target: it holds rows.
    await expect(restoreBackup({ databaseUrl: SOURCE, directory: report.directory })).rejects.toThrow(/pas vide/);
  }, 60_000);
});
