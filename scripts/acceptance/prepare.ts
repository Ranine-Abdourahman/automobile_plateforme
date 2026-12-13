/**
 * Prepares the acceptance database (lot 24): created if needed, migrated, then
 * filled with fictitious data through the real functions of the platform, so
 * that pages and lists are measured on a representative volume.
 *
 *   pnpm acceptance:prepare [--vehicles 2000] [--sellers 40] [--sales 150]
 *
 * The volume is a measurement choice, not a forecast (BD-12 is open). The
 * settings written here (rate, hold, payment method, codes) are test values
 * of this database only, never decisions. Refuses a database already filled.
 */
import { execSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { enterAcceptanceEnvironment } from "./environment";

const { databaseName, url } = enterAcceptanceEnvironment();

function option(name: string, fallback: number): number {
  const index = process.argv.indexOf(`--${name}`);
  const value = index >= 0 ? Number(process.argv[index + 1]) : fallback;
  if (!Number.isInteger(value) || value < 0) throw new Error(`--${name} doit être un entier positif.`);
  return value;
}

const VEHICLES = option("vehicles", 2000);
const SELLERS = Math.max(1, option("sellers", 40));
const SALES = Math.min(option("sales", 150), VEHICLES);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(2048)]);
const VIN_CHARS = "ABCDEFGHJKLMNPRSTUVWXYZ0123456789";

async function createDatabase() {
  const { Client } = await import("pg");
  const admin = new URL(url);
  admin.pathname = "/postgres";
  const client = new Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    const exists = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [databaseName]);
    if (exists.rowCount === 0) await client.query(`CREATE DATABASE "${databaseName.replace(/"/g, '""')}"`);
  } finally {
    await client.end();
  }
  execSync("pnpm prisma migrate deploy", { stdio: "pipe", env: { ...process.env } });
}

function vin(n: number): string {
  let rest = n;
  let tail = "";
  for (let i = 0; i < 9; i++) {
    tail = VIN_CHARS[rest % VIN_CHARS.length] + tail;
    rest = Math.floor(rest / VIN_CHARS.length);
  }
  return `VF1RCT00${tail}`;
}

async function main(): Promise<number> {
  await createDatabase();
  const { getDb } = await import("../../src/core/db/client");
  const { setOnboardingSettings } = await import("../../src/modules/admissions");
  const catalog = await import("../../src/modules/catalog");
  const { createCustomerRequest, sendQuoteVersion } = await import("../../src/modules/customers");
  const sales = await import("../../src/modules/sales");
  const db = getDb();
  try {
    if ((await db.user.count()) > 0) {
      console.error(`La base ${databaseName} contient déjà des données : rien n’est ajouté. Supprimez-la pour repartir de zéro.`);
      return 1;
    }
    const started = Date.now();
    await db.currency.create({ data: { code: "DJF", minorUnitDigits: 0, isActive: true } });
    await db.$transaction((tx) => catalog.installLaunchReferential(tx));
    const team = await db.user.create({ data: { email: "equipe@recette.example.test", role: "ADMIN", fullName: "Équipe de recette", emailVerifiedAt: new Date() } });
    const admin = { kind: "admin" as const, userId: team.id, sessionId: randomUUID(), secondFactor: "verified" as const };
    // Test values of this database only.
    await setOnboardingSettings({ invitationHours: 48, codeMinutes: 10, codeMaxAttempts: 5, codeResendSeconds: 60 }, null);
    await sales.setOrderHoldHours(48, null);
    await sales.setPaymentMethod({ code: "mobile_money", labels: { fr: "Mobile money (recette)", en: "Mobile money (acceptance)" }, instructions: null, isActive: true });
    await db.commissionRule.create({ data: { ratePercent: "5.0000", appliesAfterDiscount: true, includesFees: false, roundingMode: "HALF_UP", effectiveFrom: new Date("2026-01-01T00:00:00Z"), createdById: team.id } });

    const categories = await db.vehicleCategory.findMany({ select: { id: true, code: true } });
    const sellers = [];
    for (let s = 0; s < SELLERS; s++) {
      const application = await db.sellerApplication.create({
        data: { companyName: `Vendeur recette ${s + 1}`, email: `vendeur-${s + 1}@recette.example.test`, phone: "+25377000000", status: "ACCEPTED", decidedById: team.id, decidedAt: new Date() },
      });
      const company = await db.sellerCompany.create({
        data: { applicationId: application.id, status: "ACTIVE", legalName: application.companyName, contactEmail: application.email, submittedAt: new Date(), activatedAt: new Date(), activatedById: team.id },
      });
      await db.sellerCompanyCategory.createMany({ data: categories.map((category) => ({ sellerCompanyId: company.id, categoryId: category.id })) });
      await db.sellerPayoutDetails.create({
        data: { sellerCompanyId: company.id, accountHolderName: company.legalName, institutionName: "Banque fictive", accountIdentifier: `DJ00-RECETTE-${s + 1}`, status: "VALIDATED", validatedById: team.id, validatedAt: new Date() },
      });
      const user = await db.user.create({ data: { email: application.email, role: "SELLER", fullName: `Représentant ${s + 1}`, sellerCompanyId: company.id, emailVerifiedAt: new Date() } });
      sellers.push({ kind: "seller" as const, userId: user.id, sessionId: randomUUID(), sellerCompanyId: company.id, companyStatus: "ACTIVE" as const });
    }

    const ATTRIBUTES: Record<string, Record<string, string>> = {
      "car-suv": { body_type: "suv", mileage_km: "84500", seats: "5", doors: "5", fuel_type: "diesel", transmission: "automatic" },
      "pickup-van": { payload_kg: "1000", cargo_dimensions: "1,5 m x 1,5 m", cab_type: "double", fuel_type: "diesel", transmission: "manual" },
      truck: { gross_weight_kg: "19000", axles: "2", payload_kg: "11000", body_type: "tipper", fuel_type: "diesel" },
      "bus-minibus": { seats: "30", seating_layout: "2 + 2", equipment: "Climatisation", fuel_type: "diesel" },
    };
    const usable = categories.filter((category) => ATTRIBUTES[category.code]);
    const references: string[] = [];
    for (let v = 0; v < VEHICLES; v++) {
      const owner = sellers[v % sellers.length]!;
      const category = usable[v % usable.length]!;
      const draft = await catalog.createListingDraft(owner, {
        categoryId: category.id,
        brand: ["Toyota", "Nissan", "Isuzu", "Mitsubishi", "Hyundai"][v % 5],
        modelName: `Modèle ${v % 37}`,
        modelYear: String(2005 + (v % 20)),
        condition: "USED",
        price: String(1_000_000 + (v % 50) * 100_000),
        currencyCode: "DJF",
        locationCity: "Djibouti",
        locationCountryCode: "DJ",
        description: `Véhicule fictif de recette n° ${v + 1}.`,
        identifier: vin(v + 1),
        attributes: ATTRIBUTES[category.code],
      });
      await catalog.addListingMedia(owner, draft.reference, { kind: "PHOTO", originalName: "photo.png", data: PNG });
      await catalog.submitListing(owner, draft.reference);
      const revision = await db.listingRevision.findFirstOrThrow({ where: { vehicle: { reference: draft.reference }, status: "SUBMITTED" }, select: { id: true } });
      await catalog.decideListingRevision(admin, revision.id, { decision: "approve" });
      references.push(draft.reference);
      if ((v + 1) % 250 === 0) console.log(`${v + 1} annonces publiées…`);
    }

    const validUntil = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    for (let n = 0; n < SALES; n++) {
      const user = await db.user.create({ data: { email: `client-${n + 1}@recette.example.test`, role: "CUSTOMER", fullName: `Client recette ${n + 1}`, emailVerifiedAt: new Date() } });
      await db.customerProfile.create({ data: { userId: user.id } }).catch(() => undefined);
      const customer = { kind: "customer" as const, userId: user.id, sessionId: randomUUID() };
      const { reference } = await createCustomerRequest(customer, { vehicleReference: references[n]!, kind: "QUOTE", message: "Demande fictive de recette." });
      await sendQuoteVersion(admin, reference, { price: "1000000", currencyCode: "DJF", discount: "", fees: [], validUntil, paymentTerms: "Paiement fictif.", deliveryTerms: "Livraison fictive.", message: "" });
      const version = await db.quoteVersion.findFirstOrThrow({ where: { quote: { request: { reference } }, status: "SENT" }, select: { id: true } });
      const { orderReference } = await sales.acceptQuote(customer, { requestReference: reference, versionId: version.id });
      if (n % 3 !== 0) {
        const { paymentReference } = await sales.declarePayment(customer, orderReference, { methodCode: "mobile_money", externalReference: `MM-RECETTE-${n + 1}`, proof: null });
        if (n % 3 === 1) await sales.confirmPayment(admin, paymentReference);
      }
    }
    console.log(`Base ${databaseName} prête en ${Math.round((Date.now() - started) / 1000)} s : ${SELLERS} vendeurs, ${VEHICLES} annonces publiées, ${SALES} commandes.`);
    return 0;
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    return 1;
  } finally {
    await db.$disconnect();
  }
}

main().then((code) => process.exit(code));
