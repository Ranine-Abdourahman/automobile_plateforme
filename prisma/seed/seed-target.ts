const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const LOCAL_DATABASE_NAME = /_(dev|test)$/;
/** A database made for showing the platform, wherever it is hosted (lot 25, demo on Vercel). */
const DEMO_DATABASE_NAME = /_demo$/;

/**
 * The demo data is fictitious. It may only be written to a local development
 * or test database, or to a database whose name ends with "_demo", made to
 * show the platform: never to production, never to any other server. The URL
 * is not repeated in the error message, because it contains a password.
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
    databaseName = decodeURIComponent(url.pathname.replace(/^\//, ""));
  } catch {
    host = "";
  }

  const local = LOCAL_HOSTS.has(host) && LOCAL_DATABASE_NAME.test(databaseName);
  const demo = host !== "" && DEMO_DATABASE_NAME.test(databaseName);
  if (!databaseUrl || !(local || demo)) {
    throw new Error(
      'Demo data can only be loaded into a local database (localhost) whose name ends with "_dev" or "_test", or into a database whose name ends with "_demo".',
    );
  }
  return databaseUrl;
}
