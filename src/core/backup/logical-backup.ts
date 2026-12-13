import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { Client } from "pg";

/**
 * Logical backup and restore of the platform (lot 23, TEC-06), written with
 * the PostgreSQL driver only: no pg_dump is needed where the application runs.
 *
 * A backup is a folder: `manifest.json`, one compressed file of JSON lines per
 * table, and a copy of the private files when they are stored on disk. Every
 * table is read in one snapshot (REPEATABLE READ), so the tables agree with
 * each other. Each file carries its SHA-256, and each table the MD5 of its
 * rows computed by PostgreSQL itself: the restore checks both, and commits
 * nothing unless the restored rows give the same digests.
 *
 * The restore goes into an empty database whose migrations are exactly those
 * of the backup (`pnpm db:deploy` first). Triggers and foreign keys are held
 * during the load (`session_replication_role = replica`, which needs a
 * PostgreSQL superuser or an equivalent right): the rows are those of a
 * consistent database, checked by their digests before commit.
 *
 * A backup holds personal data and password hashes: it is kept encrypted,
 * apart from the application, and readable by the operators only.
 */

export const BACKUP_FORMAT = "automobile-plateforme-backup/1";
const MIGRATIONS_TABLE = "_prisma_migrations";
const BATCH = 500;

export type BackupManifest = {
  format: typeof BACKUP_FORMAT;
  createdAt: string;
  migrations: { name: string; checksum: string }[];
  tables: { name: string; rows: number; file: string; sha256: string; digest: string }[];
  /** The private files copied with the database; null when none were asked for. */
  files: { path: string; bytes: number; sha256: string }[] | null;
};

export type BackupReport = { directory: string; tables: number; rows: number; files: number };

/** A backup that cannot be used, or a target that cannot receive it: the message says which. */
export class BackupError extends Error {}

const sha256 = (data: Buffer) => createHash("sha256").update(data).digest("hex");
const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;

async function connect(url: string): Promise<Client> {
  const client = new Client({ connectionString: url });
  await client.connect();
  // Text forms of dates are read and compared in one time zone.
  await client.query("SET TIME ZONE 'UTC'");
  return client;
}

async function tablesOf(client: Client): Promise<string[]> {
  const result = await client.query<{ name: string }>(
    "SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' AND tablename <> $1 ORDER BY tablename",
    [MIGRATIONS_TABLE],
  );
  return result.rows.map((row) => row.name);
}

async function migrationsOf(client: Client): Promise<{ name: string; checksum: string }[]> {
  const exists = await client.query("SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = $1", [MIGRATIONS_TABLE]);
  if (exists.rowCount === 0) return [];
  const result = await client.query<{ name: string; checksum: string }>(
    `SELECT migration_name AS name, checksum FROM ${quote(MIGRATIONS_TABLE)} WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name`,
  );
  return result.rows;
}

/** Row count and MD5 of the rows of a table, in a fixed order: the same rows give the same digest. */
async function digestOf(client: Client, table: string): Promise<{ rows: number; digest: string }> {
  const result = await client.query<{ rows: string; digest: string }>(
    `SELECT count(*)::text AS rows, md5(coalesce(string_agg(t::text, E'\\n' ORDER BY t::text), '')) AS digest FROM ${quote(table)} t`,
  );
  const row = result.rows[0]!;
  return { rows: Number(row.rows), digest: row.digest };
}

async function filesUnder(root: string, relative = ""): Promise<string[]> {
  const entries = await readdir(path.join(root, relative), { withFileTypes: true });
  const found: string[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const inner = path.posix.join(relative.split(path.sep).join("/"), entry.name);
    if (entry.isDirectory()) found.push(...(await filesUnder(root, inner)));
    else if (entry.isFile()) found.push(inner);
  }
  return found;
}

const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);

/**
 * Writes a backup of the database at `databaseUrl` (and of the private files
 * under `storageDir`, when given) in a new folder under `outputRoot`.
 */
export async function createBackup(options: { databaseUrl: string; outputRoot: string; storageDir?: string | null; now?: Date }): Promise<BackupReport> {
  const now = options.now ?? new Date();
  const directory = path.resolve(options.outputRoot, `sauvegarde-${stamp(now)}`);
  if (existsSync(directory)) throw new BackupError(`Le dossier ${directory} existe déjà.`);
  await mkdir(path.join(directory, "tables"), { recursive: true });

  const client = await connect(options.databaseUrl);
  const manifest: BackupManifest = { format: BACKUP_FORMAT, createdAt: now.toISOString(), migrations: [], tables: [], files: null };
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    manifest.migrations = await migrationsOf(client);
    if (manifest.migrations.length === 0) throw new BackupError("La base ne porte aucune migration : ce n’est pas une base de la plateforme.");
    for (const table of await tablesOf(client)) {
      const lines: string[] = [];
      await client.query(`DECLARE backup_rows NO SCROLL CURSOR FOR SELECT row_to_json(t)::text AS line FROM ${quote(table)} t`);
      for (;;) {
        const batch = await client.query<{ line: string }>(`FETCH ${BATCH} FROM backup_rows`);
        for (const row of batch.rows) lines.push(row.line);
        if (batch.rows.length < BATCH) break;
      }
      await client.query("CLOSE backup_rows");
      const { rows, digest } = await digestOf(client, table);
      if (rows !== lines.length) throw new BackupError(`Table ${table} : ${lines.length} lignes lues pour ${rows} comptées.`);
      const data = gzipSync(Buffer.from(lines.length > 0 ? `${lines.join("\n")}\n` : "", "utf8"));
      const file = `tables/${table}.jsonl.gz`;
      await writeFile(path.join(directory, file), data);
      manifest.tables.push({ name: table, rows, file, sha256: sha256(data), digest });
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }

  if (options.storageDir) {
    manifest.files = [];
    if (existsSync(options.storageDir)) {
      for (const relative of await filesUnder(options.storageDir)) {
        const source = path.join(options.storageDir, relative);
        const target = path.join(directory, "files", relative);
        await mkdir(path.dirname(target), { recursive: true });
        await copyFile(source, target);
        const data = await readFile(target);
        manifest.files.push({ path: relative, bytes: data.length, sha256: sha256(data) });
      }
    }
  }
  await writeFile(path.join(directory, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return {
    directory,
    tables: manifest.tables.length,
    rows: manifest.tables.reduce((total, table) => total + table.rows, 0),
    files: manifest.files?.length ?? 0,
  };
}

/** Reads the manifest and checks every file of the backup against its SHA-256. */
export async function verifyBackup(directory: string): Promise<BackupManifest> {
  const manifestPath = path.join(directory, "manifest.json");
  if (!existsSync(manifestPath)) throw new BackupError(`Aucun manifest.json dans ${directory}.`);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as BackupManifest;
  if (manifest.format !== BACKUP_FORMAT) throw new BackupError(`Format de sauvegarde inconnu : ${String(manifest.format)}.`);
  const problems: string[] = [];
  for (const table of manifest.tables) {
    const file = path.join(directory, table.file);
    if (!existsSync(file)) problems.push(`fichier manquant : ${table.file}`);
    else if (sha256(await readFile(file)) !== table.sha256) problems.push(`empreinte différente : ${table.file}`);
  }
  for (const entry of manifest.files ?? []) {
    const file = path.join(directory, "files", entry.path);
    if (!existsSync(file)) problems.push(`fichier manquant : files/${entry.path}`);
    else if (sha256(await readFile(file)) !== entry.sha256) problems.push(`empreinte différente : files/${entry.path}`);
  }
  if (problems.length > 0) throw new BackupError(`Sauvegarde altérée ou incomplète : ${problems.join(" ; ")}.`);
  return manifest;
}

/**
 * Restores a verified backup into the empty database at `databaseUrl`, and
 * its private files into the empty folder `storageDir` when given. Nothing is
 * committed unless every table gives back its row count and digest.
 */
export async function restoreBackup(options: { databaseUrl: string; directory: string; storageDir?: string | null }): Promise<BackupReport> {
  const manifest = await verifyBackup(options.directory);
  if (options.storageDir && manifest.files && manifest.files.length > 0 && existsSync(options.storageDir)) {
    if ((await readdir(options.storageDir)).length > 0) throw new BackupError(`Le dossier des fichiers ${options.storageDir} n’est pas vide.`);
  }

  const client = await connect(options.databaseUrl);
  try {
    // The names make the version. Checksums are kept for the record only: the same
    // migration checked out with other line endings gives another checksum.
    const migrations = await migrationsOf(client);
    const expected = manifest.migrations.map((m) => m.name).join("\n");
    if (migrations.map((m) => m.name).join("\n") !== expected) {
      throw new BackupError("Les migrations de la base cible ne sont pas celles de la sauvegarde : appliquez exactement les mêmes (pnpm db:deploy à la même version).");
    }
    const tables = await tablesOf(client);
    const missing = manifest.tables.filter((table) => !tables.includes(table.name)).map((table) => table.name);
    const extra = tables.filter((name) => !manifest.tables.some((table) => table.name === name));
    if (missing.length > 0 || extra.length > 0) throw new BackupError(`Tables différentes : manquantes ${missing.join(", ") || "aucune"}, en plus ${extra.join(", ") || "aucune"}.`);
    for (const table of tables) {
      const count = await client.query(`SELECT 1 FROM ${quote(table)} LIMIT 1`);
      if ((count.rowCount ?? 0) > 0) throw new BackupError(`La base cible n’est pas vide (table ${table}) : la restauration se fait dans une base neuve.`);
    }

    await client.query("BEGIN");
    try {
      await client.query("SET LOCAL session_replication_role = replica");
      for (const table of manifest.tables) {
        const text = gunzipSync(await readFile(path.join(options.directory, table.file))).toString("utf8");
        const lines = text.split("\n").filter((line) => line.length > 0);
        for (let start = 0; start < lines.length; start += BATCH) {
          const batch = `[${lines.slice(start, start + BATCH).join(",")}]`;
          await client.query(`INSERT INTO ${quote(table.name)} SELECT * FROM json_populate_recordset(NULL::${quote(table.name)}, $1::json)`, [batch]);
        }
        const restored = await digestOf(client, table.name);
        if (restored.rows !== table.rows || restored.digest !== table.digest) {
          throw new BackupError(`Table ${table.name} : ${restored.rows} lignes restaurées pour ${table.rows} sauvegardées, ou contenu différent. Rien n’a été enregistré.`);
        }
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    }
  } finally {
    await client.end();
  }

  let files = 0;
  if (options.storageDir && manifest.files) {
    for (const entry of manifest.files) {
      const target = path.join(options.storageDir, entry.path);
      await mkdir(path.dirname(target), { recursive: true });
      await copyFile(path.join(options.directory, "files", entry.path), target);
      if (sha256(await readFile(target)) !== entry.sha256) throw new BackupError(`Fichier restauré différent : ${entry.path}.`);
      files += 1;
    }
  }
  return {
    directory: options.directory,
    tables: manifest.tables.length,
    rows: manifest.tables.reduce((total, table) => total + table.rows, 0),
    files,
  };
}

/** Size of a backup on disk, for the report of the command. */
export async function backupSize(directory: string): Promise<number> {
  let total = 0;
  for (const relative of await filesUnder(directory)) total += (await stat(path.join(directory, relative))).size;
  return total;
}
