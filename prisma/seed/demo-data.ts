/**
 * Fictitious data for local development: one seller, one customer, one
 * administrator and one vehicle on sale per proposed category.
 *
 * It decides nothing for the business. The categories and their fields are the
 * PROPOSAL of the specification (decision BD-08 is open); the currencies are
 * there so that demo prices can exist (BD-11 is open). It creates no rate, fee,
 * payment method, delay, reservation or sale. Running it again changes nothing.
 */
import { hashPassword } from "@/core/security/password-hash";
import type { AttributeDataType, PrismaClient, VehicleIdentifierType } from "@/generated/prisma/client";

type Labels = { fr: string; en: string };

type AttributeSeed = {
  code: string;
  labels: Labels;
  dataType: AttributeDataType;
  unit?: string;
  options?: Array<{ code: string; labels: Labels }>;
};

const ATTRIBUTES: AttributeSeed[] = [
  {
    code: "fuel_type",
    labels: { fr: "Énergie", en: "Fuel" },
    dataType: "OPTION",
    options: [
      { code: "petrol", labels: { fr: "Essence", en: "Petrol" } },
      { code: "diesel", labels: { fr: "Diesel", en: "Diesel" } },
      { code: "hybrid", labels: { fr: "Hybride", en: "Hybrid" } },
      { code: "electric", labels: { fr: "Électrique", en: "Electric" } },
    ],
  },
  {
    code: "transmission",
    labels: { fr: "Transmission", en: "Transmission" },
    dataType: "OPTION",
    options: [
      { code: "manual", labels: { fr: "Manuelle", en: "Manual" } },
      { code: "automatic", labels: { fr: "Automatique", en: "Automatic" } },
    ],
  },
  {
    code: "body_type",
    labels: { fr: "Carrosserie", en: "Body type" },
    dataType: "OPTION",
    options: [
      { code: "sedan", labels: { fr: "Berline", en: "Sedan" } },
      { code: "suv", labels: { fr: "SUV", en: "SUV" } },
      { code: "tipper", labels: { fr: "Benne", en: "Tipper" } },
      { code: "flatbed", labels: { fr: "Plateau", en: "Flatbed" } },
    ],
  },
  { code: "mileage_km", labels: { fr: "Kilométrage", en: "Mileage" }, dataType: "INTEGER", unit: "km" },
  { code: "seats", labels: { fr: "Places", en: "Seats" }, dataType: "INTEGER" },
  { code: "doors", labels: { fr: "Portes", en: "Doors" }, dataType: "INTEGER" },
  { code: "payload_kg", labels: { fr: "Charge utile", en: "Payload" }, dataType: "INTEGER", unit: "kg" },
  { code: "cargo_dimensions", labels: { fr: "Dimensions utiles", en: "Cargo dimensions" }, dataType: "TEXT" },
  {
    code: "cab_type",
    labels: { fr: "Cabine", en: "Cab" },
    dataType: "OPTION",
    options: [
      { code: "single", labels: { fr: "Simple", en: "Single" } },
      { code: "double", labels: { fr: "Double", en: "Double" } },
    ],
  },
  { code: "gross_weight_kg", labels: { fr: "PTAC", en: "Gross vehicle weight" }, dataType: "INTEGER", unit: "kg" },
  { code: "axles", labels: { fr: "Essieux", en: "Axles" }, dataType: "INTEGER" },
  { code: "seating_layout", labels: { fr: "Configuration", en: "Seating layout" }, dataType: "TEXT" },
  { code: "equipment", labels: { fr: "Équipements", en: "Equipment" }, dataType: "TEXT" },
  { code: "engine_cc", labels: { fr: "Cylindrée", en: "Engine displacement" }, dataType: "INTEGER", unit: "cm3" },
  {
    code: "motorcycle_type",
    labels: { fr: "Type de moto", en: "Motorcycle type" },
    dataType: "OPTION",
    options: [
      { code: "road", labels: { fr: "Routière", en: "Road" } },
      { code: "trail", labels: { fr: "Trail", en: "Trail" } },
      { code: "scooter", labels: { fr: "Scooter", en: "Scooter" } },
    ],
  },
  {
    code: "machine_type",
    labels: { fr: "Type d'engin", en: "Machine type" },
    dataType: "OPTION",
    options: [
      { code: "excavator", labels: { fr: "Pelle", en: "Excavator" } },
      { code: "loader", labels: { fr: "Chargeuse", en: "Loader" } },
      { code: "forklift", labels: { fr: "Chariot élévateur", en: "Forklift" } },
    ],
  },
  { code: "operating_hours", labels: { fr: "Heures", en: "Operating hours" }, dataType: "INTEGER", unit: "h" },
  { code: "capacity", labels: { fr: "Capacité", en: "Capacity" }, dataType: "TEXT" },
];

/** A value of the demo vehicle for one attribute: a number, a text, or the code of an option. */
type DemoValue = number | string;

type CategorySeed = {
  code: string;
  labels: Labels;
  identifierType: VehicleIdentifierType;
  /** The fields of the category, with the value of its demo vehicle. */
  attributes: Record<string, DemoValue>;
  vehicle: { identifier: string; brand: string; modelName: string; modelYear: number; priceDjf: bigint };
};

const CATEGORIES: CategorySeed[] = [
  {
    code: "car-suv",
    labels: { fr: "Voiture et SUV", en: "Car and SUV" },
    identifierType: "VIN",
    attributes: { body_type: "suv", mileage_km: 84_500, seats: 5, doors: 5, fuel_type: "diesel", transmission: "automatic" },
    vehicle: { identifier: "VF1TEST0000000001", brand: "Marque Démo", modelName: "SUV Démo", modelYear: 2021, priceDjf: 3_200_000n },
  },
  {
    code: "pickup-van",
    labels: { fr: "Pick-up et utilitaire", en: "Pickup and van" },
    identifierType: "VIN",
    attributes: { payload_kg: 1_000, cargo_dimensions: "1,5 m x 1,5 m", cab_type: "double", fuel_type: "diesel", transmission: "manual" },
    vehicle: { identifier: "VF1TEST0000000002", brand: "Marque Démo", modelName: "Pick-up Démo", modelYear: 2019, priceDjf: 2_600_000n },
  },
  {
    code: "truck",
    labels: { fr: "Camion", en: "Truck" },
    identifierType: "VIN",
    attributes: { gross_weight_kg: 19_000, axles: 2, payload_kg: 11_000, body_type: "tipper", fuel_type: "diesel" },
    vehicle: { identifier: "VF1TEST0000000003", brand: "Marque Démo", modelName: "Camion Démo", modelYear: 2017, priceDjf: 7_500_000n },
  },
  {
    code: "bus-minibus",
    labels: { fr: "Bus et minibus", en: "Bus and minibus" },
    identifierType: "VIN",
    attributes: { seats: 30, seating_layout: "2 + 2", equipment: "Climatisation", fuel_type: "diesel" },
    vehicle: { identifier: "VF1TEST0000000004", brand: "Marque Démo", modelName: "Minibus Démo", modelYear: 2018, priceDjf: 6_100_000n },
  },
  {
    code: "motorcycle",
    labels: { fr: "Moto", en: "Motorcycle" },
    identifierType: "VIN",
    attributes: { engine_cc: 150, motorcycle_type: "scooter", mileage_km: 12_000 },
    vehicle: { identifier: "VF1TEST0000000005", brand: "Marque Démo", modelName: "Scooter Démo", modelYear: 2023, priceDjf: 280_000n },
  },
  {
    code: "machinery",
    labels: { fr: "Engin", en: "Machinery" },
    identifierType: "SERIAL_NUMBER",
    attributes: { machine_type: "excavator", operating_hours: 4_200, capacity: "Godet de 1 m3" },
    vehicle: { identifier: "SERIE-DEMO-0001", brand: "Marque Démo", modelName: "Pelle Démo", modelYear: 2015, priceDjf: 9_800_000n },
  },
];

const DEMO_SELLER_EMAIL = "vendeur@example.test";
/**
 * The demo accounts that can be given a password. The demo administrator is
 * not one of them: an administrator who can sign in is created with
 * `pnpm admin:create`, with a password of its own.
 */
const DEMO_SIGN_IN_EMAILS = ["client@example.test", DEMO_SELLER_EMAIL];

export type SeedSummary = { categories: number; attributes: number; vehicles: number; passwordsSet: number };

async function seedReferenceData(db: PrismaClient): Promise<void> {
  for (const [code, minorUnitDigits] of [
    ["DJF", 0],
    ["USD", 2],
  ] as const) {
    await db.currency.upsert({ where: { code }, create: { code, minorUnitDigits }, update: {} });
  }

  for (const attribute of ATTRIBUTES) {
    const definition = await db.attributeDefinition.upsert({
      where: { code: attribute.code },
      create: { code: attribute.code, labels: attribute.labels, dataType: attribute.dataType, unit: attribute.unit },
      update: {},
    });
    for (const [sortOrder, option] of (attribute.options ?? []).entries()) {
      await db.attributeOption.upsert({
        where: { attributeDefinitionId_code: { attributeDefinitionId: definition.id, code: option.code } },
        create: { attributeDefinitionId: definition.id, code: option.code, labels: option.labels, sortOrder },
        update: {},
      });
    }
  }

  for (const [sortOrder, category] of CATEGORIES.entries()) {
    const row = await db.vehicleCategory.upsert({
      where: { code: category.code },
      create: { code: category.code, labels: category.labels, identifierType: category.identifierType, sortOrder },
      update: {},
    });
    for (const [position, attributeCode] of Object.keys(category.attributes).entries()) {
      const definition = await db.attributeDefinition.findUniqueOrThrow({ where: { code: attributeCode } });
      await db.categoryAttribute.upsert({
        where: { categoryId_attributeDefinitionId: { categoryId: row.id, attributeDefinitionId: definition.id } },
        create: { categoryId: row.id, attributeDefinitionId: definition.id, isFilterable: true, sortOrder: position },
        update: {},
      });
    }
  }
}

async function seedPeople(db: PrismaClient) {
  const admin = await db.user.upsert({
    where: { email: "admin@example.test" },
    create: { email: "admin@example.test", role: "ADMIN", fullName: "Admin Démo", emailVerifiedAt: new Date() },
    update: {},
  });

  const customer = await db.user.upsert({
    where: { email: "client@example.test" },
    create: { email: "client@example.test", role: "CUSTOMER", fullName: "Client Démo", emailVerifiedAt: new Date() },
    update: {},
  });
  await db.customerProfile.upsert({ where: { userId: customer.id }, create: { userId: customer.id }, update: {} });

  const application =
    (await db.sellerApplication.findFirst({ where: { email: DEMO_SELLER_EMAIL } })) ??
    (await db.sellerApplication.create({
      data: {
        companyName: "Garage Démo SARL",
        email: DEMO_SELLER_EMAIL,
        phone: "+25377000000",
        status: "ACCEPTED",
        decidedById: admin.id,
        decidedAt: new Date(),
      },
    }));
  const company = await db.sellerCompany.upsert({
    where: { applicationId: application.id },
    create: {
      applicationId: application.id,
      status: "ACTIVE",
      legalName: "Garage Démo SARL",
      tradeName: "Garage Démo",
      countryCode: "DJ",
      city: "Djibouti",
      contactEmail: DEMO_SELLER_EMAIL,
      submittedAt: new Date(),
      activatedAt: new Date(),
      activatedById: admin.id,
    },
    update: {},
  });
  const sellerUser = await db.user.upsert({
    where: { email: DEMO_SELLER_EMAIL },
    create: {
      email: DEMO_SELLER_EMAIL,
      role: "SELLER",
      fullName: "Vendeur Démo",
      sellerCompanyId: company.id,
      emailVerifiedAt: new Date(),
    },
    update: {},
  });

  return { company, sellerUser };
}

/** Columns of an attribute value: the one of the attribute's type holds the demo value. */
async function attributeValueColumns(db: PrismaClient, attributeCode: string, value: DemoValue) {
  const definition = await db.attributeDefinition.findUniqueOrThrow({ where: { code: attributeCode } });
  const base = { attributeDefinitionId: definition.id, dataType: definition.dataType };

  if (definition.dataType === "OPTION") {
    const option = await db.attributeOption.findUniqueOrThrow({
      where: { attributeDefinitionId_code: { attributeDefinitionId: definition.id, code: String(value) } },
    });
    return { ...base, optionId: option.id };
  }
  if (definition.dataType === "INTEGER") return { ...base, valueInteger: BigInt(value) };
  return { ...base, valueText: String(value) };
}

async function seedVehicles(db: PrismaClient, sellerCompanyId: string, sellerUserId: string): Promise<void> {
  for (const [index, category] of CATEGORIES.entries()) {
    const reference = `VEH-DEMO${String(index + 1).padStart(4, "0")}`;
    if (await db.vehicle.findUnique({ where: { reference } })) continue;

    const categoryRow = await db.vehicleCategory.findUniqueOrThrow({ where: { code: category.code } });
    const values = await Promise.all(
      Object.entries(category.attributes).map(([attributeCode, value]) => attributeValueColumns(db, attributeCode, value)),
    );

    // The vehicle, its approved revision and its publication appear together or not at all.
    await db.$transaction(async (tx) => {
      const vehicle = await tx.vehicle.create({
        data: {
          reference,
          sellerCompanyId,
          categoryId: categoryRow.id,
          identifierType: category.identifierType,
          identifier: category.vehicle.identifier,
        },
      });
      const revision = await tx.listingRevision.create({
        data: {
          vehicleId: vehicle.id,
          revisionNumber: 1,
          status: "APPROVED",
          brand: category.vehicle.brand,
          modelName: category.vehicle.modelName,
          modelYear: category.vehicle.modelYear,
          condition: "USED",
          description: "Véhicule fictif, créé pour la démonstration. Il n'est pas à vendre.",
          priceAmountMinor: category.vehicle.priceDjf,
          currencyCode: "DJF",
          locationCity: "Djibouti",
          locationCountryCode: "DJ",
          submittedAt: new Date(),
          createdById: sellerUserId,
          attributeValues: { create: values },
        },
      });
      await tx.vehicle.update({
        where: { id: vehicle.id },
        data: { currentRevisionId: revision.id, publicationStatus: "APPROVED" },
      });
    });
  }
}

/**
 * Gives the demo customer and the demo seller a password, so that one can sign
 * in locally. The password is chosen by whoever runs the seed
 * (SEED_DEMO_PASSWORD): none is written in the repository. An account that
 * already has a password keeps it.
 */
async function seedDemoPasswords(db: PrismaClient, password: string): Promise<number> {
  const passwordHash = await hashPassword(password);
  const accounts = await db.user.findMany({
    where: { email: { in: DEMO_SIGN_IN_EMAILS }, credential: null },
    select: { id: true },
  });
  for (const account of accounts) {
    await db.userCredential.create({ data: { userId: account.id, passwordHash } });
  }
  return accounts.length;
}

export async function seedDemoData(db: PrismaClient, options: { demoPassword?: string } = {}): Promise<SeedSummary> {
  await seedReferenceData(db);
  const { company, sellerUser } = await seedPeople(db);
  await seedVehicles(db, company.id, sellerUser.id);
  const passwordsSet = options.demoPassword ? await seedDemoPasswords(db, options.demoPassword) : 0;

  return {
    categories: await db.vehicleCategory.count(),
    attributes: await db.attributeDefinition.count(),
    vehicles: await db.vehicle.count(),
    passwordsSet,
  };
}
