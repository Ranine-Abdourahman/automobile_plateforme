import { readdir } from "node:fs/promises";
import { type Env, parseEnv } from "@/core/config/env";
import { getDb } from "@/core/db/client";
import { type ConfigurationKey, readConfigurationStatus } from "./health";

/**
 * Whether a server is ready to open as pre-production or production (lot 25).
 *
 * It reads the environment, the database and the settings, and says what is
 * in place, what deserves a look and what blocks the opening. Like the
 * "Exploitation" page, it returns states and variable names, never a value:
 * the output can be pasted in a ticket. It does not decide anything that
 * belongs to a person (decisions, contracts, responsibilities): those stay
 * in `docs/launch-readiness.md`, to be confirmed by their owners.
 */
export type LaunchTarget = "preproduction" | "production";
export const LAUNCH_TARGETS: readonly LaunchTarget[] = ["preproduction", "production"];

export type ReadinessState = "ok" | "warning" | "blocking";

export type ReadinessCheck = {
  key: string;
  state: ReadinessState;
  /** Plain words for the operator, without any configured value. */
  detail: string;
  /** The open decision that gives the missing value, if any. */
  decision: string | null;
};

const check = (key: string, state: ReadinessState, detail: string, decision: string | null = null): ReadinessCheck => ({ key, state, detail, decision });

/** Variables that only make sense on a developer's machine or in the acceptance run. */
const TEST_ONLY_VARIABLE = /^(LOCAL_TEST_|ACCEPTANCE_)|^SEED_DEMO_PASSWORD$/;

/** E-mail endings reserved for examples and tests (RFC 2606), used by every fictitious account. */
const FICTITIOUS_EMAIL_ENDINGS = [".test", ".example", ".invalid", ".localhost", "@example.com", "@example.org", "@example.net"];

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "0.0.0.0"]);

function databaseName(url: string): string | null {
  try {
    return decodeURIComponent(new URL(url).pathname.replace(/^\//, "")) || null;
  } catch {
    return null;
  }
}

/** Checks that need only the environment, so they run before any connection. */
export function assessEnvironment(target: LaunchTarget, source: Record<string, string | undefined>): ReadinessCheck[] {
  const checks: ReadinessCheck[] = [];
  const production = target === "production";

  const testVariables = Object.keys(source)
    .filter((name) => TEST_ONLY_VARIABLE.test(name) && (source[name] ?? "").trim() !== "")
    .sort();
  checks.push(
    testVariables.length === 0
      ? check("testSecrets", "ok", "Aucune variable de test ou de démonstration dans l'environnement.")
      : check(
          "testSecrets",
          production ? "blocking" : "warning",
          `Variables de test présentes, à retirer${production ? "" : " (inutiles ici)"} : ${testVariables.join(", ")}.`,
        ),
  );

  let env: Env;
  try {
    // Read with the production rules, whatever NODE_ENV says: they are the ones that will apply.
    env = parseEnv({ ...source, NODE_ENV: "production" });
  } catch (error) {
    // The message lists variable names and reasons only (parseEnv), under an English heading.
    const reasons = error instanceof Error ? error.message.split("\n").slice(1).join("\n") : "";
    checks.push(check("environment", "blocking", `Variables d'environnement invalides avec les règles de production :\n${reasons}`));
    return checks;
  }
  checks.push(check("environment", "ok", "Variables d'environnement valides."));

  checks.push(
    source.NODE_ENV === "production"
      ? check("nodeEnv", "ok", "NODE_ENV=production : l'application construite, avec les contrôles de production.")
      : check("nodeEnv", "blocking", "NODE_ENV doit valoir production, en préproduction comme en production."),
  );

  const name = databaseName(env.DATABASE_URL);
  checks.push(
    name === null
      ? check("database", "blocking", "Le nom de la base ne se lit pas dans DATABASE_URL.")
      : /_(test|acceptance)$/.test(name)
        ? check("database", "blocking", "DATABASE_URL désigne une base de tests ou de recette locale, réservée à ces usages.")
        : check("database", "ok", "La base n'est pas une base de tests."),
  );

  if (env.APP_URL === undefined) {
    checks.push(check("appUrl", "blocking", "APP_URL manque : les liens des e-mails ne peuvent pas être construits.", "BD-12"));
  } else {
    const url = new URL(env.APP_URL);
    const local = LOCAL_HOSTS.has(url.hostname) || url.hostname.endsWith(".localhost");
    checks.push(
      url.protocol !== "https:"
        ? check("appUrl", "blocking", "APP_URL doit commencer par https:// : les sessions et les liens passent sur Internet.", "BD-12")
        : local
          ? check("appUrl", "blocking", "APP_URL désigne cette machine : il faut l'adresse publique du site.", "BD-12")
          : check("appUrl", "ok", "Adresse publique en https."),
    );
  }

  checks.push(
    env.MAIL_TRANSPORT === "smtp"
      ? check("mail", "ok", "Service SMTP réglé. Il n'est joint qu'à l'envoi : vérifier un premier envoi dans Administration > Envois.")
      : check("mail", "blocking", "Aucun service d'e-mail (MAIL_TRANSPORT=disabled) : codes, invitations et liens ne partent pas.", "CT-03"),
  );

  checks.push(
    env.STORAGE_DRIVER === "disabled"
      ? check("storage", "blocking", "Aucun stockage (STORAGE_DRIVER=disabled) : justificatifs, preuves et documents sont refusés.", "CT-04")
      : env.STORAGE_DRIVER === "vercel-blob"
        ? check(
            "storage",
            "warning",
            "Fichiers privés dans Vercel Blob : choix de la démonstration, pas encore retenu pour la production ; ses fichiers n'entrent pas dans pnpm ops:backup.",
            "CT-04",
          )
        : check(
          "storage",
          "warning",
          "Fichiers privés dans un dossier du serveur : le dossier doit survivre aux redéploiements et entrer dans chaque sauvegarde. Le service de stockage objet reste à choisir.",
          "CT-04",
        ),
  );

  checks.push(
    env.AUTH_ENCRYPTION_KEY !== undefined
      ? check("encryptionKey", "ok", "Clé de chiffrement de la double authentification présente.")
      : check("encryptionKey", "blocking", "AUTH_ENCRYPTION_KEY manque : les administrateurs ne peuvent pas entrer."),
  );

  if (production) {
    checks.push(
      env.SEARCH_INDEXING === "open"
        ? check("indexing", "ok", "Indexation par les moteurs de recherche ouverte.")
        : check("indexing", "warning", "Indexation fermée : à ouvrir volontairement (SEARCH_INDEXING=open) quand le catalogue réel est en place."),
    );
  } else {
    checks.push(
      env.SEARCH_INDEXING === "open"
        ? check("indexing", "blocking", "Une préproduction ne doit pas être indexée : SEARCH_INDEXING doit valoir closed.")
        : check("indexing", "ok", "Indexation fermée, comme il se doit en préproduction."),
    );
  }

  if (env.LOG_LEVEL === "debug" || env.LOG_LEVEL === "trace") {
    checks.push(check("logLevel", "warning", `LOG_LEVEL=${env.LOG_LEVEL} : journal très bavard, à réserver au diagnostic.`));
  }
  return checks;
}

/** Applied migrations compared with those of the code. */
async function assessMigrations(migrationsDir: string): Promise<ReadinessCheck> {
  const expected = (await readdir(migrationsDir, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  const rows = await getDb().$queryRaw<{ migration_name: string; finished_at: Date | null; rolled_back_at: Date | null }[]>`
    SELECT migration_name, finished_at, rolled_back_at FROM _prisma_migrations`;
  const failed = rows.filter((row) => row.finished_at === null && row.rolled_back_at === null).map((row) => row.migration_name);
  const applied = new Set(rows.filter((row) => row.finished_at !== null && row.rolled_back_at === null).map((row) => row.migration_name));
  const pending = expected.filter((name) => !applied.has(name));
  const unknown = [...applied].filter((name) => !expected.includes(name)).sort();

  if (failed.length > 0) {
    return check("migrations", "blocking", `Migration interrompue, à examiner avant tout (docs/deployment.md, « Retour arrière ») : ${failed.join(", ")}.`);
  }
  if (unknown.length > 0) {
    return check("migrations", "blocking", `La base porte des migrations que ce code ne connaît pas (code plus ancien que la base ?) : ${unknown.join(", ")}.`);
  }
  if (pending.length > 0) {
    return check("migrations", "blocking", `${pending.length} migration(s) non appliquée(s) : lancer pnpm db:deploy après une sauvegarde.`);
  }
  return check("migrations", "ok", `Les ${expected.length} migrations du code sont appliquées.`);
}

const SETTING_LABELS: Partial<Record<ConfigurationKey, string>> = {
  brand: "Nom de marque",
  contact: "Coordonnées de la plateforme",
  onboarding: "Durées de l'invitation et du code vendeur",
  orderHold: "Durée de blocage d'une commande",
  currencies: "Devise active",
  paymentMethods: "Moyen de paiement actif",
  commission: "Taux de commission en vigueur",
  categories: "Catégories de véhicules",
  secondFactor: "Administrateur actif avec double authentification",
};

/** Settings that may wait in pre-production: they are read by people, not by a calculation. */
const PRESENTATION_SETTINGS = new Set<ConfigurationKey>(["brand", "contact"]);

/** Checks that need the database. */
export async function assessDatabase(
  target: LaunchTarget,
  options: { migrationsDir: string; now?: Date },
): Promise<ReadinessCheck[]> {
  const now = options.now ?? new Date();
  const db = getDb();
  try {
    await db.$queryRaw`SELECT 1`;
  } catch {
    return [check("databaseReachable", "blocking", "La base ne répond pas avec DATABASE_URL.")];
  }
  const checks: ReadinessCheck[] = [check("databaseReachable", "ok", "La base répond.")];
  checks.push(await assessMigrations(options.migrationsDir));

  for (const setting of await readConfigurationStatus(now)) {
    const label = SETTING_LABELS[setting.key];
    if (label === undefined) continue; // Environment items: assessed by assessEnvironment.
    if (setting.state === "ok") {
      checks.push(check(`setting.${setting.key}`, "ok", `${label} : en place.`));
      continue;
    }
    const lenient = target === "preproduction" && PRESENTATION_SETTINGS.has(setting.key);
    checks.push(
      check(
        `setting.${setting.key}`,
        lenient ? "warning" : "blocking",
        `${label} : ${setting.state === "provisional" ? "provisoire" : "manquant"}.`,
        setting.decision,
      ),
    );
  }

  const fictitious = await db.user.count({
    // Addresses are stored in lower case (users_email_normalized_check).
    where: { OR: FICTITIOUS_EMAIL_ENDINGS.map((ending) => ({ email: { endsWith: ending } })) },
  });
  checks.push(
    fictitious === 0
      ? check("fictitiousAccounts", "ok", "Aucun compte fictif.")
      : target === "production"
        ? check("fictitiousAccounts", "blocking", `${fictitious} compte(s) à adresse fictive (.test, example…) : une base de production ne doit porter aucune donnée de démonstration ni de recette.`)
        : check("fictitiousAccounts", "ok", `${fictitious} compte(s) fictif(s), attendus en préproduction.`),
  );

  const stale = await db.outboxEvent.count({
    where: { status: "PENDING", availableAt: { lt: new Date(now.getTime() - 15 * 60_000) } },
  });
  checks.push(
    stale === 0
      ? check("worker", "ok", "Aucun événement en retard : le worker suit, ou rien n'attend.")
      : check("worker", "warning", `${stale} événement(s) en attente depuis plus de 15 minutes : le worker (pnpm worker) ne semble pas tourner.`),
  );
  return checks;
}

/**
 * What no command can check: decisions, authorisations and people. The
 * specification requires them before any real activation (§16, prompt 25).
 */
export const MANUAL_CONFIRMATIONS: readonly { key: string; text: string; decisions: string[] }[] = [
  { key: "commission", text: "Règles de commission et de reversement approuvées", decisions: ["BD-01", "BD-02"] },
  { key: "collection", text: "Moyens réels d'encaissement et de reversement (numéro marchand, comptes, opérateurs)", decisions: ["BD-03"] },
  { key: "delivery", text: "Politique de livraison et de remboursement, assurance et responsabilités", decisions: ["BD-04", "BD-06"] },
  { key: "identity", text: "Identité, domaine, mentions légales et conditions approuvées", decisions: ["BD-10", "BD-12"] },
  { key: "currency", text: "Devise de règlement", decisions: ["BD-11"] },
  { key: "owners", text: "Responsables désignés (exploitation, paiements, support, incidents)", decisions: [] },
  { key: "funds", text: "Autorisations contractuelles et du prestataire pour les fonds des vendeurs, confirmées par les responsables", decisions: [] },
];

export function hasBlocking(checks: readonly ReadinessCheck[]): boolean {
  return checks.some((item) => item.state === "blocking");
}
