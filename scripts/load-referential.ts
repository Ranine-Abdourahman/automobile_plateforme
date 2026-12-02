/**
 * Installs the catalogue referential of the launch (decisions PR-03 and BD-08
 * of 2 December 2026): the six categories, their fields and options. Safe on
 * any database, production included: it creates what is missing and never
 * changes nor removes what exists.
 *
 *   pnpm referential:load
 */
export {};

try {
  process.loadEnvFile(".env");
} catch {
  // Variables may come from the process environment (hosting, CI).
}

async function main(): Promise<number> {
  const { getDb } = await import("../src/core/db/client");
  const { withTransaction } = await import("../src/core/db/transaction");
  const { installLaunchReferential } = await import("../src/modules/catalog");
  try {
    const installed = await withTransaction((tx) => installLaunchReferential(tx));
    console.log(`Référentiel du lancement en place : ${installed.categories} catégories, ${installed.attributes} champs.`);
    return 0;
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    return 1;
  } finally {
    await getDb().$disconnect();
  }
}

main().then((code) => process.exit(code));
