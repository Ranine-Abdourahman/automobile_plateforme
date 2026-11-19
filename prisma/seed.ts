/**
 * Loads the fictitious demo data into the local development database.
 *
 *   pnpm db:seed
 *
 * Refuses to run in production or against a database that is not a local
 * development or test one. Running it twice changes nothing.
 */
import { assertSeedTarget } from "./seed/seed-target";

try {
  process.loadEnvFile(".env");
} catch {
  // Variables may come from the process environment.
}

async function main(): Promise<void> {
  assertSeedTarget(process.env.DATABASE_URL, process.env.NODE_ENV);

  // Imported after the environment is loaded and the target is accepted.
  const { getDb } = await import("../src/core/db/client");
  const { logger } = await import("../src/core/logging/logger");
  const { seedDemoData } = await import("./seed/demo-data");

  const db = getDb();
  try {
    const summary = await seedDemoData(db);
    logger.info(summary, "demo data is in place");
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`unable to load the demo data: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
