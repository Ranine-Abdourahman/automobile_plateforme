const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const LOCAL_DATABASE_NAME = /_(dev|test)$/;

/**
 * The demo data is fictitious. It may only be written to a local development
 * or test database: never to production, never to a remote server. The URL is
 * not repeated in the error message, because it contains a password.
 */
export function assertSeedTarget(databaseUrl: string | undefined, nodeEnv: string | undefined): string {
  if (nodeEnv === "production") {
    throw new Error("Demo data is never loaded when NODE_ENV is production.");
  }

  let host = "";
  let databaseName = "";
  try {
    const url = new URL(databaseUrl ?? "");
    host = url.hostname;
    databaseName = url.pathname.replace(/^\//, "");
  } catch {
    host = "";
  }

  if (!databaseUrl || !LOCAL_HOSTS.has(host) || !LOCAL_DATABASE_NAME.test(databaseName)) {
    throw new Error(
      'Demo data can only be loaded into a local database (localhost) whose name ends with "_dev" or "_test".',
    );
  }
  return databaseUrl;
}
