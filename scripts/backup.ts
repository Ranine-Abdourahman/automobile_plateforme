/**
 * Backs up the database and, when they are stored on disk, the private files
 * (lot 23, TEC-06). Run it where the application runs; no pg_dump is needed.
 *
 *   pnpm ops:backup [dossier]          (par défaut : ./backups)
 *
 * The folder written holds personal data and password hashes: move it to an
 * encrypted place readable by the operators only (docs/operations.md).
 */
export {};

try {
  process.loadEnvFile(".env");
} catch {
  // Variables may come from the process environment (hosting, CI).
}

async function main(): Promise<number> {
  const { backupSize, createBackup } = await import("../src/core/backup/logical-backup");
  const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL (ou DIRECT_URL) manque : aucune base à sauvegarder.");
    return 1;
  }
  const storageDir = process.env.STORAGE_DRIVER === "local" ? process.env.STORAGE_LOCAL_DIR || ".storage" : null;
  try {
    const report = await createBackup({ databaseUrl: url, outputRoot: process.argv[2] ?? "backups", storageDir });
    const megabytes = ((await backupSize(report.directory)) / 1_048_576).toFixed(1);
    console.log(`Sauvegarde écrite : ${report.directory}`);
    console.log(`${report.tables} tables, ${report.rows} lignes, ${report.files} fichiers privés, ${megabytes} Mo.`);
    if (!storageDir) console.log("Fichiers privés non copiés : STORAGE_DRIVER n’est pas local (sauvegarde du service de stockage à prévoir).");
    return 0;
  } catch (error) {
    console.error(`Échec de la sauvegarde : ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

main().then((code) => process.exit(code));
