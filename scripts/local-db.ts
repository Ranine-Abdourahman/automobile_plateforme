/**
 * Starts a real local PostgreSQL server for development and tests
 * (no Docker or system install required). Keep this process running.
 *
 *   pnpm db:start
 */
import { existsSync } from "node:fs";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";

try {
  process.loadEnvFile(".env");
} catch {
  // Optional: defaults below are used when no .env file exists.
}

const DATA_DIR = path.resolve(".pgdata");
const PORT = Number(process.env.LOCAL_DB_PORT ?? 5434);
const DATABASES = ["marketplace_dev", "marketplace_test"];

async function main(): Promise<void> {
  // Imported after the environment is loaded, so LOG_LEVEL from .env applies.
  const { logger } = await import("../src/core/logging/logger");

  const password = process.env.LOCAL_DB_PASSWORD;
  if (!password) {
    logger.fatal("LOCAL_DB_PASSWORD is missing: copy .env.example to .env and set it.");
    process.exit(1);
  }

  const server = new EmbeddedPostgres({
    databaseDir: DATA_DIR,
    port: PORT,
    user: "postgres",
    password,
    authMethod: "scram-sha-256",
    persistent: true,
    initdbFlags: ["--encoding=UTF8", "--locale-provider=builtin", "--builtin-locale=C.UTF-8", "--locale=C"],
    // Instants are stored and exchanged in UTC; only the display uses Africa/Djibouti.
    postgresFlags: ["-c", "timezone=UTC"],
    onLog: (message) => logger.debug({ postgres: message }),
    onError: (error) => logger.error({ postgres: error }),
  });

  const ensureDatabase = async (name: string): Promise<void> => {
    const client = server.getPgClient("postgres", "localhost");
    await client.connect();
    try {
      const result = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
      if (result.rowCount === 0) {
        await client.query(`CREATE DATABASE "${name}"`);
        logger.info({ database: name }, "database created");
      }
    } finally {
      await client.end();
    }
  };

  if (!existsSync(path.join(DATA_DIR, "PG_VERSION"))) {
    logger.info({ dataDir: DATA_DIR }, "initialising local PostgreSQL cluster");
    await server.initialise();
  }
  await server.start();
  for (const name of DATABASES) {
    await ensureDatabase(name);
  }
  logger.info({ port: PORT, databases: DATABASES }, "local PostgreSQL is ready (Ctrl+C to stop)");

  const shutdown = async () => {
    await server.stop();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((error: unknown) => {
  process.stderr.write(`unable to start local PostgreSQL: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
