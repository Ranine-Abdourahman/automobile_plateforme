/**
 * The acceptance environment (lot 24): a database of its own, never the one
 * in service. Its address is ACCEPTANCE_DATABASE_URL, or the local one with
 * its name replaced by `marketplace_acceptance`. The name must end with
 * `_acceptance` and the server must be on this machine: anything else is
 * refused before a single row is written. Files go to their own folder.
 *
 * The address is never printed: only the name of the database.
 */
export const ACCEPTANCE_STORAGE_DIR = ".acceptance-storage";

export function enterAcceptanceEnvironment(): { databaseName: string; url: string } {
  try {
    process.loadEnvFile(".env");
  } catch {
    // Variables may come from the process environment.
  }
  const source = process.env.ACCEPTANCE_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!source) throw new Error("ACCEPTANCE_DATABASE_URL ou DATABASE_URL est nécessaire.");
  const url = new URL(source);
  if (!process.env.ACCEPTANCE_DATABASE_URL) url.pathname = "/marketplace_acceptance";
  const databaseName = decodeURIComponent(url.pathname.slice(1));
  if (!databaseName.endsWith("_acceptance")) throw new Error(`Refusé : la base « ${databaseName} » ne se termine pas par _acceptance.`);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) throw new Error("Refusé : la base de recette doit être sur cette machine.");
  if (process.env.NODE_ENV === "production" && process.env.ACCEPTANCE_ALLOW_PRODUCTION_BUILD !== "1") {
    throw new Error("Refusé : NODE_ENV vaut production.");
  }
  process.env.DATABASE_URL = url.toString();
  process.env.DIRECT_URL = url.toString();
  process.env.STORAGE_DRIVER = "local";
  process.env.STORAGE_LOCAL_DIR = ACCEPTANCE_STORAGE_DIR;
  return { databaseName, url: url.toString() };
}
