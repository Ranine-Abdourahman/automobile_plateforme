/**
 * Integration tests empty their tables before every test. This guard makes
 * sure they can only ever do so in a database reserved for tests: its name
 * must end with "_test". The URL is never repeated in the error message.
 */
export function assertTestDatabaseUrl(url: string | undefined): string {
  let databaseName = "";
  try {
    databaseName = url ? new URL(url).pathname.replace(/^\//, "") : "";
  } catch {
    databaseName = "";
  }

  if (!url || !databaseName.endsWith("_test")) {
    throw new Error(
      'Integration tests need a dedicated test database: set TEST_DATABASE_URL to a database whose name ends with "_test" (see .env.example).',
    );
  }
  return url;
}
