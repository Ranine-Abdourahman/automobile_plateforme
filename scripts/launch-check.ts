/**
 * Says whether this server is ready to open as pre-production or production
 * (lot 25). Run it where the application runs, with its environment.
 *
 *   pnpm launch:check preproduction
 *   pnpm launch:check production
 *
 * Exit code 1 as soon as one point blocks. Exit code 0 does not authorise an
 * opening: the decisions and authorisations listed at the end are checked by
 * people, in docs/launch-readiness.md. Nothing is changed, nothing is sent,
 * and no configured value is printed.
 */
import path from "node:path";

try {
  process.loadEnvFile(".env");
} catch {
  // Variables may come from the process environment (hosting, CI).
}

const MARKS = { ok: "OK       ", warning: "ATTENTION", blocking: "BLOQUANT " } as const;

async function main(): Promise<number> {
  const target = process.argv[2];
  const { LAUNCH_TARGETS, MANUAL_CONFIRMATIONS, assessDatabase, assessEnvironment, hasBlocking } = await import(
    "../src/modules/operations/launch-readiness"
  );
  if (!LAUNCH_TARGETS.includes(target as never)) {
    console.error("Usage : pnpm launch:check preproduction|production");
    return 2;
  }
  const launchTarget = target as (typeof LAUNCH_TARGETS)[number];

  const checks = assessEnvironment(launchTarget, process.env);
  const { getDb } = await import("../src/core/db/client");
  try {
    checks.push(...(await assessDatabase(launchTarget, { migrationsDir: path.resolve("prisma/migrations") })));
  } catch (error) {
    // An invalid environment stops the database client; its message names variables only.
    // Any other message could carry a server address: it is not printed.
    const reason = error instanceof Error && error.message.startsWith("Invalid environment") ? "configuration invalide (voir plus haut)" : "erreur inattendue";
    checks.push({ key: "databaseReachable", state: "blocking", detail: `La base n'a pas pu être contrôlée : ${reason}.`, decision: null });
  } finally {
    try {
      await getDb().$disconnect();
    } catch {
      // No client was opened.
    }
  }

  console.log(`Contrôle avant ouverture : ${launchTarget}\n`);
  for (const item of checks) {
    console.log(`${MARKS[item.state]}  ${item.detail}${item.decision ? ` [${item.decision}]` : ""}`);
  }

  console.log("\nÀ confirmer par les responsables (aucune commande ne le peut) : docs/launch-readiness.md");
  for (const item of MANUAL_CONFIRMATIONS) {
    console.log(`  - ${item.text}${item.decisions.length > 0 ? ` [${item.decisions.join(", ")}]` : ""}`);
  }

  const blocking = hasBlocking(checks);
  const warnings = checks.filter((item) => item.state === "warning").length;
  console.log(
    `\n${blocking ? `NON PRÊT : ${checks.filter((item) => item.state === "blocking").length} point(s) bloquant(s)` : "Aucun point bloquant côté serveur"}, ${warnings} point(s) à regarder.`,
  );
  return blocking ? 1 : 0;
}

main()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    console.error(`Contrôle impossible : ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
