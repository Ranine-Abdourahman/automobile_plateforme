/**
 * Prints the real state of every external service the application relies on.
 * A service that is missing is reported as such; nothing is simulated.
 *
 *   pnpm services:check     exits 1 when the database does not answer
 */
try {
  process.loadEnvFile(".env");
} catch {
  // Variables may come from the process environment (hosting, CI).
}

const LABELS = { ok: "OK", not_configured: "NOT CONFIGURED", unreachable: "UNREACHABLE" } as const;

async function main(): Promise<void> {
  // Imported after the environment is loaded, so every module sees the same configuration.
  const { getEnv } = await import("../src/core/config/env");
  const { getDb } = await import("../src/core/db/client");
  const { checkDatabase } = await import("../src/core/services/database-status");
  const { describeConfiguredServices } = await import("../src/core/services/service-status");

  const statuses = [await checkDatabase(), ...describeConfiguredServices(getEnv())];
  await getDb().$disconnect();

  for (const status of statuses) {
    process.stdout.write(`${status.service.padEnd(9)} ${LABELS[status.state].padEnd(15)} ${status.detail}\n`);
  }
  process.exit(statuses.some((status) => status.state === "unreachable") ? 1 : 0);
}

main().catch((error: unknown) => {
  process.stderr.write(`services check failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
