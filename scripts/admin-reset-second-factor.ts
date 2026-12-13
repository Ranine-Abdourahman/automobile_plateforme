/**
 * Removes the second factor of an administrator who lost both the phone and
 * the recovery codes (lot 25). Run on the server, by an operator, after the
 * identity of the person was checked by another channel than e-mail.
 *
 *   pnpm admin:reset-2fa <adresse e-mail> "<motif>"
 *
 * The password does not change. Every session of the account ends; at the
 * next sign-in the administrator sets up a new authenticator app and gets new
 * recovery codes. The reset and its reason stay in the audit log.
 */
export {};

try {
  process.loadEnvFile(".env");
} catch {
  // Variables may come from the process environment (hosting, CI).
}

async function main(): Promise<number> {
  const [email, reason] = process.argv.slice(2);
  if (!email || !reason) {
    console.error('Usage : pnpm admin:reset-2fa <adresse e-mail> "<motif>"');
    return 2;
  }
  const { resetAdministratorSecondFactor } = await import("../src/modules/identity/administrators");
  const { getDb } = await import("../src/core/db/client");
  try {
    const result = await resetAdministratorSecondFactor({ email, reason });
    console.log("Double authentification remise à zéro.");
    console.log(`${result.recoveryCodes} code(s) de secours supprimé(s), ${result.sessions} session(s) fermée(s), trace dans le journal d'audit.`);
    console.log("À la prochaine connexion, l'administrateur configure une nouvelle application d'authentification.");
    return 0;
  } catch (error) {
    const fields = (error as { fieldErrors?: Record<string, string[]> }).fieldErrors;
    const detail = fields ? Object.values(fields).flat().join(" ") : error instanceof Error ? error.message : String(error);
    console.error(`Échec : ${detail}`);
    return 1;
  } finally {
    await getDb().$disconnect();
  }
}

main().then((code) => process.exit(code));
