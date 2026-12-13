/**
 * Acceptance over HTTP (lot 24): the built application, started on the
 * acceptance database, is called as a browser would, without the interface.
 *
 *   pnpm acceptance:http [--base http://localhost:3100] [--runs 20]
 *
 * 1. Access: visitors, forged sessions, a customer against another customer,
 *    a seller against another seller, an administrator before and after the
 *    second factor, on pages, files, exports and the counter (DRT-01, REC04).
 * 2. Times: each page measured several times in a row, then a burst of
 *    simultaneous visitors on the catalogue. Measured here, on this machine:
 *    nothing is claimed beyond that.
 *
 * Its own actors (two customers, two sellers, two administrators) are created
 * in the acceptance database with random passwords that are never shown.
 * Exits with 1 when an access check fails.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { enterAcceptanceEnvironment } from "./environment";

const { databaseName } = enterAcceptanceEnvironment();
const argument = (name: string) => {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
};
const BASE = argument("base") ?? process.env.ACCEPTANCE_BASE_URL ?? "http://localhost:3100";
const RUNS = Number(argument("runs") ?? 20);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(256)]);

type Actor = { label: string; token: string | null };
type Check = {
  name: string;
  actor: Actor;
  path: string;
  expect: (response: Response, body: Buffer) => boolean;
  expected: string;
  /** For a page refused after streaming began: words of the protected data that must not be in the answer. */
  secret?: string[];
};

async function call(actor: Actor, path: string): Promise<{ response: Response; body: Buffer; ms: number }> {
  const headers: Record<string, string> = {};
  // The server reads `__Host-session` in production, `session` otherwise: both carry the same token.
  if (actor.token) headers.cookie = `__Host-session=${actor.token}; session=${actor.token}`;
  const started = performance.now();
  const response = await fetch(new URL(path, BASE), { headers, redirect: "manual" });
  const body = Buffer.from(await response.arrayBuffer());
  return { response, body, ms: performance.now() - started };
}

const redirectsTo = (target: string) => (r: Response) => r.status >= 300 && r.status < 400 && (r.headers.get("location") ?? "").includes(target);
const status = (...codes: number[]) => (r: Response) => codes.includes(r.status);
const notOk = (r: Response) => r.status !== 200;

/** The text of every part of an .xlsx file. */
function xlsxText(data: Buffer): string {
  let text = "";
  let offset = 0;
  while (offset + 30 < data.length && data.readUInt32LE(offset) === 0x04034b50) {
    const size = data.readUInt32LE(offset + 18);
    const start = offset + 30 + data.readUInt16LE(offset + 26) + data.readUInt16LE(offset + 28);
    text += inflateRawSync(data.subarray(start, start + size)).toString("utf8");
    offset = start + size;
  }
  return text;
}

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? 0;
}

async function main(): Promise<number> {
  const { getDb } = await import("../../src/core/db/client");
  const { hashPassword } = await import("../../src/core/security/password-hash");
  const { totpCode } = await import("../../src/core/security/totp");
  const { getEnv } = await import("../../src/core/config/env");
  const identity = await import("../../src/modules/identity");
  const catalog = await import("../../src/modules/catalog");
  const { createCustomerRequest, sendQuoteVersion } = await import("../../src/modules/customers");
  const sales = await import("../../src/modules/sales");
  const db = getDb();
  try {
    if ((await db.vehicle.count()) === 0) {
      console.error(`La base ${databaseName} est vide : lancez d’abord pnpm acceptance:prepare.`);
      return 1;
    }
    const run = randomBytes(4).toString("hex");
    const password = randomBytes(18).toString("base64url");
    const passwordHash = await hashPassword(password);
    const team = await db.user.findFirstOrThrow({ where: { role: "ADMIN" } });
    const admin = { kind: "admin" as const, userId: team.id, sessionId: randomUUID(), secondFactor: "verified" as const };

    async function user(role: "CUSTOMER" | "SELLER" | "ADMIN", name: string, sellerCompanyId: string | null = null) {
      const created = await db.user.create({ data: { email: `${name}-${run}@recette.example.test`, role, fullName: name, sellerCompanyId, emailVerifiedAt: new Date() } });
      await db.userCredential.create({ data: { userId: created.id, passwordHash } });
      if (role === "CUSTOMER") await db.customerProfile.create({ data: { userId: created.id } });
      return created;
    }
    const signIn = async (email: string) => (await identity.signIn({ email, password, ip: null })).sessionToken;
    async function seller(name: string) {
      const application = await db.sellerApplication.create({
        data: { companyName: `Société ${name} ${run}`, email: `${name}-${run}@recette.example.test`, phone: "+25377000000", status: "ACCEPTED", decidedById: team.id, decidedAt: new Date() },
      });
      const company = await db.sellerCompany.create({
        data: { applicationId: application.id, status: "ACTIVE", legalName: application.companyName, contactEmail: application.email, submittedAt: new Date(), activatedAt: new Date(), activatedById: team.id },
      });
      await db.sellerCompanyCategory.createMany({ data: (await db.vehicleCategory.findMany({ select: { id: true } })).map((c) => ({ sellerCompanyId: company.id, categoryId: c.id })) });
      const account = await user("SELLER", name, company.id);
      return { company, account, principal: { kind: "seller" as const, userId: account.id, sessionId: randomUUID(), sellerCompanyId: company.id, companyStatus: "ACTIVE" as const } };
    }

    // The actors and what belongs to A.
    const customerA = await user("CUSTOMER", "client-a");
    const customerB = await user("CUSTOMER", "client-b");
    const sellerA = await seller("vendeur-a");
    const sellerB = await seller("vendeur-b");
    const category = await db.vehicleCategory.findUniqueOrThrow({ where: { code: "car-suv" } });
    const attributes = { body_type: "suv", mileage_km: "1000", seats: "5", doors: "5", fuel_type: "diesel", transmission: "manual" };
    async function listing(suffix: string, hidden: boolean) {
      const draft = await catalog.createListingDraft(sellerA.principal, {
        categoryId: category.id, brand: "Marque A", modelName: `Modèle ${suffix}`, modelYear: "2021", condition: "USED", price: "2000000", currencyCode: "DJF",
        locationCity: "Djibouti", locationCountryCode: "DJ", description: "Annonce fictive du vendeur A.", identifier: `VF1HTTP${run.toUpperCase().replace(/[IOQ]/g, "X")}${suffix}`.slice(0, 17).padEnd(17, "0"), attributes,
      });
      await catalog.addListingMedia(sellerA.principal, draft.reference, { kind: "PHOTO", originalName: "photo.png", data: PNG });
      await catalog.submitListing(sellerA.principal, draft.reference);
      const revision = await db.listingRevision.findFirstOrThrow({ where: { vehicle: { reference: draft.reference }, status: "SUBMITTED" }, select: { id: true } });
      await catalog.decideListingRevision(admin, revision.id, { decision: "approve" });
      if (hidden) await catalog.setListingHidden(sellerA.principal, draft.reference, true);
      return draft.reference;
    }
    const sold = await listing("1", false);
    const hidden = await listing("2", true);
    const customerPrincipal = { kind: "customer" as const, userId: customerA.id, sessionId: randomUUID() };
    const { reference: requestReference } = await createCustomerRequest(customerPrincipal, { vehicleReference: sold, kind: "QUOTE", message: "Demande fictive A." });
    const validUntil = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    await sendQuoteVersion(admin, requestReference, { price: "2000000", currencyCode: "DJF", discount: "", fees: [], validUntil, paymentTerms: "Fictif.", deliveryTerms: "Fictif.", message: "" });
    const version = await db.quoteVersion.findFirstOrThrow({ where: { quote: { request: { reference: requestReference } }, status: "SENT" }, select: { id: true } });
    const { orderReference } = await sales.acceptQuote(customerPrincipal, { requestReference, versionId: version.id });
    const { paymentReference } = await sales.declarePayment(customerPrincipal, orderReference, { methodCode: "mobile_money", externalReference: `MM-HTTP-${run}`, proof: { originalName: "preuve.png", data: PNG } });
    await sales.confirmPayment(admin, paymentReference);
    const proof = await db.payment.findUniqueOrThrow({ where: { reference: paymentReference }, select: { proofFileId: true } });
    const document = await db.document.findFirst({ where: { order: { reference: orderReference } }, select: { fileId: true } });

    // Sessions, opened by the real sign-in. The verified administrator enrols and gives a real code.
    const anonymous: Actor = { label: "visiteur", token: null };
    const forged: Actor = { label: "session forgée", token: randomBytes(32).toString("base64url") };
    const a: Actor = { label: "client A", token: await signIn(customerA.email) };
    const b: Actor = { label: "client B", token: await signIn(customerB.email) };
    const sa: Actor = { label: "vendeur A", token: await signIn(sellerA.account.email) };
    const sb: Actor = { label: "vendeur B", token: await signIn(sellerB.account.email) };
    const pendingAdmin = await user("ADMIN", "admin-sans-code");
    const halfAdmin: Actor = { label: "admin sans 2e facteur", token: await signIn(pendingAdmin.email) };
    const fullAdminUser = await user("ADMIN", "admin-verifie");
    const fullAdminToken = await signIn(fullAdminUser.email);
    const deps = { encryptionKey: getEnv().AUTH_ENCRYPTION_KEY, issuer: "Recette" };
    const enrolling = await identity.resolvePrincipal(fullAdminToken);
    const { secret } = await identity.beginSecondFactorEnrollment(enrolling, deps);
    await identity.confirmSecondFactorEnrollment(await identity.resolvePrincipal(fullAdminToken), totpCode(secret, Date.now()), deps);
    const fullAdmin: Actor = { label: "admin vérifié", token: fullAdminToken };

    const proofPath = `/api/files/${proof.proofFileId}`;
    const reportA = `/vendeur/rapports/export?format=xlsx&periode=annee&annee=${new Date().getFullYear()}&vendeur=${sellerA.company.id}`;
    const checks: Check[] = [
      { name: "Espace client sans session", actor: anonymous, path: "/compte", expect: redirectsTo("/connexion"), expected: "redirection vers /connexion" },
      { name: "Espace vendeur sans session", actor: anonymous, path: "/vendeur", expect: redirectsTo("/connexion"), expected: "redirection vers /connexion" },
      { name: "Administration sans session", actor: anonymous, path: "/admin", expect: redirectsTo("/connexion"), expected: "redirection vers /connexion" },
      { name: "Session forgée", actor: forged, path: "/compte", expect: (r) => notOk(r) && !redirectsTo("/compte")(r), expected: "aucun accès" },
      { name: "Export du journal d'audit sans session", actor: anonymous, path: "/admin/journal/export", expect: notOk, expected: "refus" },
      { name: "Export de rapport admin sans session", actor: anonymous, path: "/admin/rapports/export?format=xlsx", expect: notOk, expected: "refus" },
      { name: "Export de rapport vendeur sans session", actor: anonymous, path: "/vendeur/rapports/export?format=xlsx", expect: notOk, expected: "refus" },
      { name: "Compteur de notifications sans session", actor: anonymous, path: "/api/notifications/unread", expect: notOk, expected: "refus" },
      { name: "Preuve de paiement sans session", actor: anonymous, path: proofPath, expect: status(404, 401), expected: "404" },
      { name: "Preuve de paiement par son client", actor: a, path: proofPath, expect: status(200), expected: "200 (contrôle positif)" },
      { name: "Preuve de paiement du client A par le client B", actor: b, path: proofPath, expect: status(404), expected: "404" },
      { name: "Preuve de paiement du client A par le vendeur B", actor: sb, path: proofPath, expect: status(404), expected: "404" },
      { name: "Commande A par son client", actor: a, path: `/compte/commandes/${orderReference}`, expect: status(200), expected: "200 (contrôle positif)" },
      { name: "Commande A par le client B", actor: b, path: `/compte/commandes/${orderReference}`, expect: status(404), expected: "404", secret: ["Client client-a", "client-a-", "2 000 000", "Modèle 1"] },
      { name: "Vente A par son vendeur", actor: sa, path: `/vendeur/ventes/${orderReference}`, expect: status(200), expected: "200 (contrôle positif)" },
      { name: "Vente A par le vendeur B", actor: sb, path: `/vendeur/ventes/${orderReference}`, expect: status(404), expected: "404", secret: ["Client client-a", "client-a-", "2 000 000", "Modèle 1"] },
      { name: "Annonce A par le vendeur B", actor: sb, path: `/vendeur/annonces/${sold}`, expect: status(404), expected: "404", secret: ["Marque A", "Modèle 1", "Annonce fictive du vendeur A"] },
      {
        name: "Export du vendeur B avec l'identifiant du vendeur A",
        actor: sb,
        path: reportA,
        expect: (r, body) => r.status === 200 && !xlsxText(body).includes(orderReference) && !xlsxText(body).includes(sellerA.company.legalName),
        expected: "200, sans aucune donnée de A",
      },
      { name: "Export du vendeur A", actor: sa, path: reportA, expect: (r) => r.status === 200, expected: "200 (contrôle positif)" },
      { name: "Espace vendeur par un client", actor: a, path: "/vendeur", expect: notOk, expected: "refus" },
      { name: "Administration par un client", actor: a, path: "/admin", expect: notOk, expected: "refus" },
      { name: "Administration par un vendeur", actor: sa, path: "/admin/journal/export", expect: notOk, expected: "refus" },
      { name: "Administration avant le second facteur", actor: halfAdmin, path: "/admin", expect: redirectsTo("/connexion/"), expected: "redirection vers le second facteur" },
      { name: "Export du journal avant le second facteur", actor: halfAdmin, path: "/admin/journal/export", expect: notOk, expected: "refus" },
      { name: "Preuve de paiement par un admin sans second facteur", actor: halfAdmin, path: proofPath, expect: status(404), expected: "404" },
      { name: "Administration après le second facteur", actor: fullAdmin, path: "/admin", expect: status(200), expected: "200 (contrôle positif)" },
      { name: "Export du journal après le second facteur", actor: fullAdmin, path: "/admin/journal/export", expect: status(200), expected: "200 (contrôle positif)" },
      { name: "Annonce publiée, page publique", actor: anonymous, path: `/vehicules/${sold}`, expect: status(200), expected: "200 (contrôle positif)" },
      { name: "Annonce masquée, page publique", actor: anonymous, path: `/vehicules/${hidden}`, expect: status(404), expected: "404", secret: ["Marque A", "Modèle 2", "Annonce fictive du vendeur A"] },
      { name: "Compteur du client A", actor: a, path: "/api/notifications/unread", expect: status(200), expected: "200" },
    ];
    if (document?.fileId) {
      checks.push(
        { name: "Document de la commande A par son client", actor: a, path: `/api/files/${document.fileId}`, expect: status(200), expected: "200 (contrôle positif)" },
        { name: "Document de la commande A par le client B", actor: b, path: `/api/files/${document.fileId}`, expect: status(404), expected: "404" },
      );
    }

    console.log(`Recette HTTP sur ${BASE}, base ${databaseName}\n`);
    console.log("| Contrôle | Acteur | Attendu | Obtenu | Résultat |\n|---|---|---|---|---|");
    let failures = 0;
    for (const check of checks) {
      const { response, body } = await call(check.actor, check.path);
      let ok = check.expect(response, body);
      let note = "OK";
      // A page that started streaming keeps 200 (Next.js): the refusal is then a not-found page with noindex.
      // It passes only if none of the protected data is in the answer.
      if (!ok && check.secret && response.status === 200) {
        const text = body.toString("utf8");
        const soft = /<meta name="robots" content="noindex/.test(text) && check.secret.every((word) => !text.includes(word));
        if (soft) {
          ok = true;
          note = "OK (page introuvable servie en 200, aucune donnée)";
        }
      }
      if (!ok) failures++;
      const location = response.headers.get("location");
      console.log(`| ${check.name} | ${check.actor.label} | ${check.expected} | ${response.status}${location ? ` → ${new URL(location, BASE).pathname}` : ""} | ${ok ? note : "ÉCHEC"} |`);
    }

    const home = await call(anonymous, "/");
    const headers = ["content-security-policy", "x-content-type-options", "referrer-policy", "x-frame-options", "strict-transport-security"];
    console.log(`\nEn-têtes de sécurité de « / » : ${headers.map((h) => `${h} ${home.response.headers.get(h) ? "présent" : "absent"}`).join(" ; ")}`);

    // Times.
    const measured: [Actor, string, string][] = [
      [anonymous, "Accueil", "/"],
      [anonymous, "Catalogue", "/vehicules"],
      [anonymous, "Catalogue, recherche", "/vehicules?q=Toyota"],
      [anonymous, "Catalogue, page 40", "/vehicules?page=40"],
      [anonymous, "Fiche véhicule", `/vehicules/${sold}`],
      [a, "Client : tableau de bord", "/compte"],
      [a, "Client : commande", `/compte/commandes/${orderReference}`],
      [sa, "Vendeur : annonces", "/vendeur/annonces"],
      [sa, "Vendeur : rapport", "/vendeur/rapports"],
      [fullAdmin, "Admin : accueil", "/admin"],
      [fullAdmin, "Admin : commandes", "/admin/commandes"],
      [fullAdmin, "Admin : rapports", "/admin/rapports"],
      [fullAdmin, "Admin : journal d'audit", "/admin/journal"],
      [a, "Compteur de notifications", "/api/notifications/unread"],
    ];
    console.log(`\n${RUNS} appels successifs par page, après 2 appels de chauffe (ms)\n`);
    console.log("| Page | Statut | Médiane | p95 | Max |\n|---|---|---|---|---|");
    for (const [actor, label, path] of measured) {
      await call(actor, path);
      await call(actor, path);
      const times: number[] = [];
      let code = 0;
      for (let i = 0; i < RUNS; i++) {
        const { response, ms } = await call(actor, path);
        code = response.status;
        times.push(ms);
      }
      console.log(`| ${label} | ${code} | ${Math.round(percentile(times, 50))} | ${Math.round(percentile(times, 95))} | ${Math.round(Math.max(...times))} |`);
    }
    for (const parallel of [10, 25]) {
      const started = performance.now();
      const results = await Promise.all(Array.from({ length: parallel * 4 }, (_, i) => call(anonymous, i % 2 ? "/vehicules" : `/vehicules/${sold}`)));
      const elapsed = performance.now() - started;
      const times = results.map((r) => r.ms);
      const errors = results.filter((r) => r.response.status !== 200).length;
      console.log(
        `\nRafale : ${parallel * 4} visites lancées ensemble (catalogue et fiche) : médiane ${Math.round(percentile(times, 50))} ms, p95 ${Math.round(percentile(times, 95))} ms, ` +
          `durée totale ${Math.round(elapsed)} ms, ${errors} réponse(s) autre que 200.`,
      );
    }
    console.log(`\nAccès : ${checks.length - failures} contrôles conformes sur ${checks.length}.`);
    return failures === 0 ? 0 : 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    return 1;
  } finally {
    await db.$disconnect();
  }
}

main().then((code) => process.exit(code));
