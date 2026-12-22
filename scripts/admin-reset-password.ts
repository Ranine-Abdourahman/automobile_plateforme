/**
 * Gives a new password to an administrator who forgot it. Run on the server,
 * by an operator, after the identity of the person was checked. Needed as long
 * as the site sends no e-mail; afterwards "Mot de passe oublié" does the same.
 *
 *   pnpm admin:reset-password
 *
 * It says which database it is about to change, then asks for the e-mail and
 * the password, typed twice and not shown. The second factor does not change:
 * the authenticator app is still asked at the next sign-in.
 */
import { createPrompt } from "./prompt";

try {
  process.loadEnvFile(".env");
} catch {
  // Variables may come from the process environment (hosting, CI).
}

/** Host and name of the database, never the user or the password. */
function databaseName(url: string | undefined): string {
  try {
    const { hostname, pathname } = new URL(url ?? "");
    return `${pathname.slice(1)} sur ${hostname}`;
  } catch {
    throw new Error("DATABASE_URL est absente ou n'est pas une adresse valide.");
  }
}

async function main(): Promise<void> {
  if (!process.stdin.isTTY) throw new Error("cette commande se lance dans un terminal.");
  const database = databaseName(process.env.DATABASE_URL);
  process.stdout.write(`Base visée : ${database}\n`);

  const prompt = createPrompt();
  let email: string;
  let password: string;
  try {
    email = await prompt.ask("Adresse e-mail de l'administrateur : ");
    password = await prompt.ask("Nouveau mot de passe (12 caractères au moins) : ", { hidden: true });
    const confirmation = await prompt.ask("Confirmez le mot de passe : ", { hidden: true });
    if (confirmation !== password) throw new Error("les deux saisies du mot de passe ne sont pas identiques.");
  } finally {
    prompt.close();
  }

  // Imported after the environment is loaded, so every module sees the same configuration.
  const { getDb } = await import("../src/core/db/client");
  const { ValidationError } = await import("../src/core/errors/app-error");
  const { resetAdministratorPassword } = await import("../src/modules/identity");
  try {
    const { sessions } = await resetAdministratorPassword({ email, password });
    process.stdout.write(`Mot de passe changé dans ${database}. ${sessions} session(s) fermée(s), trace dans le journal d'audit.\n`);
    process.stdout.write("La double authentification ne change pas : le code de l'application reste demandé.\n");
  } catch (error) {
    if (error instanceof ValidationError) {
      throw new Error(Object.values(error.fieldErrors).flat().join(" ") || error.message, { cause: error });
    }
    throw error;
  } finally {
    await getDb().$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`Rien n'a été changé : ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
