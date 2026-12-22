/**
 * Creates an administrator account from the server. There is no default
 * administrator and no default password: this command is the only way in.
 *
 *   pnpm admin:create
 *
 * It asks for the e-mail, the name and the password. The password is typed
 * twice and is not shown; it is never passed on the command line, so it stays
 * out of the shell history. At the first sign-in the administrator sets up the
 * authenticator app; until then the password alone is enough to set it up, so
 * the first sign-in should follow the creation at once.
 *
 * Without a terminal (automation), the three answers are read from standard
 * input, one per line.
 */
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

try {
  process.loadEnvFile(".env");
} catch {
  // Variables may come from the process environment (hosting, CI).
}

/** Terminal output that can be silenced while a password is typed. */
function createPrompt() {
  let muted = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!muted) process.stdout.write(chunk);
      done();
    },
  });
  const readline = createInterface({ input: process.stdin, output, terminal: true });

  return {
    async ask(question: string, options: { hidden?: boolean } = {}): Promise<string> {
      // The question goes through readline: in terminal mode it redraws the
      // line when it asks, which would erase text written to stdout beforehand.
      // The prompt is written synchronously, so muting afterwards hides only
      // what is typed.
      const answer = readline.question(question);
      muted = options.hidden === true;
      try {
        return await answer;
      } finally {
        if (muted) process.stdout.write("\n");
        muted = false;
      }
    },
    close: () => readline.close(),
  };
}

type Answers = { email: string; fullName: string; password: string };

/**
 * Without a terminal, the whole input is read first, then split. Asking the
 * questions one by one would lose the answers: a pipe delivers every line at
 * once, before the second question is even asked.
 */
async function readPipedAnswers(): Promise<Answers> {
  const lines: string[] = [];
  for await (const line of createInterface({ input: process.stdin })) lines.push(line);

  const [email, fullName, password] = lines;
  if (email === undefined || fullName === undefined || password === undefined) {
    throw new Error("trois lignes sont attendues sur l'entrée standard : adresse e-mail, nom complet, mot de passe.");
  }
  return { email, fullName, password };
}

async function readAnswers(): Promise<Answers> {
  if (!process.stdin.isTTY) return readPipedAnswers();

  const prompt = createPrompt();
  try {
    const email = await prompt.ask("Adresse e-mail de l'administrateur : ");
    const fullName = await prompt.ask("Nom complet : ");
    const password = await prompt.ask("Mot de passe (12 caractères au moins) : ", { hidden: true });
    const confirmation = await prompt.ask("Confirmez le mot de passe : ", { hidden: true });
    if (confirmation !== password) {
      throw new Error("les deux saisies du mot de passe ne sont pas identiques.");
    }
    return { email, fullName, password };
  } finally {
    prompt.close();
  }
}

async function main(): Promise<void> {
  const answers = await readAnswers();

  // Imported after the environment is loaded, so every module sees the same configuration.
  const { getDb } = await import("../src/core/db/client");
  const { ValidationError } = await import("../src/core/errors/app-error");
  const { createAdministrator } = await import("../src/modules/identity");

  try {
    const admin = await createAdministrator(answers);
    process.stdout.write(
      [
        `Administrateur créé : ${admin.email}`,
        "Connectez-vous dès maintenant pour configurer la double authentification.",
        "Tant qu'elle n'est pas configurée, quiconque connaît ce mot de passe peut la configurer à votre place.",
        "",
      ].join("\n"),
    );
  } catch (error) {
    if (error instanceof ValidationError) {
      const details = Object.values(error.fieldErrors).flat().join(" ");
      throw new Error(details || error.message, { cause: error });
    }
    throw error;
  } finally {
    await getDb().$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`Création impossible : ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
