/**
 * Restores a backup of `pnpm ops:backup` (lot 23, TEC-06), or only checks it.
 *
 *   pnpm ops:restore <dossier> --verify
 *       vérifie les empreintes de la sauvegarde, sans rien écrire ;
 *   RESTORE_DATABASE_URL=… [RESTORE_STORAGE_DIR=…] pnpm ops:restore <dossier>
 *       restaure dans une base NEUVE, migrée à la même version (pnpm db:deploy
 *       avec DATABASE_URL pointant sur elle), et les fichiers dans un dossier vide.
 *
 * The target is never taken from DATABASE_URL: it is named on purpose. A
 * database that holds any row is refused, so a restore can never overwrite
 * the data in service. See docs/operations.md.
 */
export {};

try {
  process.loadEnvFile(".env");
} catch {
  // Variables may come from the process environment (hosting, CI).
}

async function main(): Promise<number> {
  const { restoreBackup, verifyBackup } = await import("../src/core/backup/logical-backup");
  const [directory, flag] = process.argv.slice(2);
  if (!directory) {
    console.error("Usage : pnpm ops:restore <dossier> [--verify]");
    return 1;
  }
  try {
    if (flag === "--verify") {
      const manifest = await verifyBackup(directory);
      console.log(`Sauvegarde intacte : ${manifest.tables.length} tables, ${manifest.files?.length ?? 0} fichiers, faite le ${manifest.createdAt}.`);
      return 0;
    }
    const url = process.env.RESTORE_DATABASE_URL;
    if (!url) {
      console.error("RESTORE_DATABASE_URL manque : indiquez la base neuve où restaurer.");
      return 1;
    }
    const report = await restoreBackup({ databaseUrl: url, directory, storageDir: process.env.RESTORE_STORAGE_DIR || null });
    console.log(`Restauration terminée et vérifiée : ${report.tables} tables, ${report.rows} lignes, ${report.files} fichiers.`);
    return 0;
  } catch (error) {
    console.error(`Échec : ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

main().then((code) => process.exit(code));
