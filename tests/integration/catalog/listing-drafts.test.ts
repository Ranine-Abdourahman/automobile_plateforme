import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { ForbiddenError, NotFoundError, ValidationError } from "@/core/errors/app-error";
import {
  LAUNCH_ATTRIBUTES,
  LAUNCH_CATEGORIES,
  createListingDraft,
  getListingDraft,
  getListingFormReferential,
  getReferentialForAdministration,
  installLaunchReferential,
  setCategoryFieldActive,
  setCategoryOpen,
  updateListingDraft,
} from "@/modules/catalog";
import type { Principal } from "@/modules/identity";
import { createAdmin, createCurrency, createSeller } from "../fixtures";

const db = getDb();
type SellerPrincipal = Extract<Principal, { kind: "seller" }>;

async function sellerPrincipal(status: "ACTIVE" | "PENDING_VALIDATION" = "ACTIVE"): Promise<SellerPrincipal> {
  const seller = await createSeller(status === "ACTIVE" ? {} : { status, activatedAt: null, activatedById: null });
  return { kind: "seller", userId: seller.user.id, sessionId: "00000000-0000-7000-8000-000000000002", sellerCompanyId: seller.id, companyStatus: status };
}

async function admin(): Promise<Extract<Principal, { kind: "admin" }>> {
  const user = await createAdmin();
  return { kind: "admin", userId: user.id, sessionId: "00000000-0000-7000-8000-000000000003", secondFactor: "verified" };
}

const categoryId = async (code: string) => (await db.vehicleCategory.findUniqueOrThrow({ where: { code } })).id;

const BASE = {
  brand: "Toyota",
  modelName: "Land Cruiser",
  modelYear: "2019",
  condition: "USED",
  price: "4 500 000",
  currencyCode: "DJF",
  locationCity: "Djibouti",
  locationCountryCode: "DJ",
  description: "Véhicule entretenu, carnet à jour.",
};

/** A typed value for each field of a launch category. */
const SAMPLE: Record<string, string> = {
  fuel_type: "diesel",
  transmission: "automatic",
  body_type: "suv",
  mileage_km: "84 500",
  seats: "5",
  doors: "5",
  payload_kg: "1000",
  cargo_dimensions: "1,5 m x 1,5 m",
  cab_type: "double",
  gross_weight_kg: "19000",
  axles: "2",
  seating_layout: "2 + 2",
  equipment: "Climatisation",
  engine_cc: "150",
  motorcycle_type: "scooter",
  machine_type: "excavator",
  operating_hours: "4200",
  capacity: "Godet de 1 m3",
};

beforeEach(async () => {
  await createCurrency("DJF", 0);
  await createCurrency("USD", 2);
  await installLaunchReferential(db);
});

describe("the launch referential (PR-03, BD-08)", () => {
  it("installs the six categories and their fields, all optional, and changes nothing when run again", async () => {
    await installLaunchReferential(db);

    expect(await db.vehicleCategory.count()).toBe(LAUNCH_CATEGORIES.length);
    expect(await db.attributeDefinition.count()).toBe(LAUNCH_ATTRIBUTES.length);
    expect(await db.categoryAttribute.count({ where: { isRequired: true } })).toBe(0);
    expect((await db.vehicleCategory.findUniqueOrThrow({ where: { code: "machinery" } })).identifierType).toBe("SERIAL_NUMBER");
  });

  it("keeps what an administrator adjusted", async () => {
    await setCategoryOpen(await admin(), await categoryId("truck"), false);

    await installLaunchReferential(db);

    expect((await db.vehicleCategory.findUniqueOrThrow({ where: { code: "truck" } })).isActive).toBe(false);
  });
});

describe("the vehicle form (lot 10)", () => {
  it("creates one vehicle of each category with the fields of that category", async () => {
    const seller = await sellerPrincipal();
    const { categories } = await getListingFormReferential();

    for (const [index, category] of categories.entries()) {
      const identifier = category.identifierType === "VIN" ? `VF1TEST000000000${index}` : `SERIE-${index}`;
      const attributes = Object.fromEntries(category.fields.map((field) => [field.code, SAMPLE[field.code]!]));
      await createListingDraft(seller, { ...BASE, categoryId: category.id, identifier, attributes });
    }

    const vehicles = await db.vehicle.findMany({ include: { category: true, revisions: { include: { attributeValues: true } } } });
    expect(vehicles).toHaveLength(6);
    for (const vehicle of vehicles) {
      const expected = LAUNCH_CATEGORIES.find((category) => category.code === vehicle.category.code)!.attributes.length;
      expect(vehicle.revisions[0]!.attributeValues).toHaveLength(expected);
      expect(vehicle.publicationStatus).toBe("DRAFT");
    }
  });

  it("accepts a machine with a serial number, and refuses a car without a proper VIN", async () => {
    const seller = await sellerPrincipal();

    await expect(createListingDraft(seller, { ...BASE, categoryId: await categoryId("machinery"), identifier: "cat-320d/0042" })).resolves.toBeTruthy();
    const refused = (await createListingDraft(seller, { ...BASE, categoryId: await categoryId("car-suv"), identifier: "CAT-320D-0042" }).catch(
      (e: unknown) => e,
    )) as ValidationError;

    expect(refused.fieldErrors.identifier?.[0]).toContain("17 caractères");
    expect((await db.vehicle.findFirstOrThrow()).identifier).toBe("CAT-320D/0042");
  });

  it("checks every field on the server, with its unit and type", async () => {
    const seller = await sellerPrincipal();
    const refused = (await createListingDraft(seller, {
      ...BASE,
      categoryId: await categoryId("car-suv"),
      modelYear: "1800",
      price: "1500,50",
      attributes: { mileage_km: "beaucoup", body_type: "fusee" },
    }).catch((e: unknown) => e)) as ValidationError;

    expect(Object.keys(refused.fieldErrors).sort()).toEqual(["attr:body_type", "attr:mileage_km", "modelYear", "price"]);
    expect(await db.vehicle.count()).toBe(0);
  });

  it("stores the price exactly, in the minor unit of its currency", async () => {
    const seller = await sellerPrincipal();
    await createListingDraft(seller, { ...BASE, categoryId: await categoryId("car-suv"), price: "12 500,75", currencyCode: "USD" });

    const revision = await db.listingRevision.findFirstOrThrow();
    expect(revision).toMatchObject({ priceAmountMinor: 1_250_075n, currencyCode: "USD" });
  });

  it("names the fields that no longer apply when the category changes, and does not keep them", async () => {
    const seller = await sellerPrincipal();
    const saved = await createListingDraft(seller, { ...BASE, categoryId: await categoryId("car-suv"), attributes: { doors: "5", seats: "5" } });

    const changed = await updateListingDraft(seller, saved.reference, {
      ...BASE,
      categoryId: await categoryId("bus-minibus"),
      attributes: { doors: "5", seats: "30" },
    });

    expect(changed.dropped).toEqual(["doors"]);
    expect((await getListingDraft(seller, saved.reference)).attributes).toEqual({ seats: "30" });
  });

  it("refuses the same unit twice for one seller, and tells when another seller has it", async () => {
    const [first, second] = [await sellerPrincipal(), await sellerPrincipal()];
    const car = { ...BASE, categoryId: await categoryId("car-suv"), identifier: "VF1TEST0000000099" };
    await createListingDraft(first, car);

    const twice = (await createListingDraft(first, car).catch((e: unknown) => e)) as ValidationError;
    const elsewhere = await createListingDraft(second, car);

    expect(twice.fieldErrors.identifier?.[0]).toContain("déjà dans vos annonces");
    expect(elsewhere.duplicateElsewhere).toBe(true);
  });

  it("is for active sellers only, and a seller reaches only its own vehicles", async () => {
    const pending = await sellerPrincipal("PENDING_VALIDATION");
    const [owner, other] = [await sellerPrincipal(), await sellerPrincipal()];
    const saved = await createListingDraft(owner, { ...BASE, categoryId: await categoryId("car-suv") });

    await expect(createListingDraft(pending, { ...BASE, categoryId: await categoryId("car-suv") })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(getListingDraft(other, saved.reference)).rejects.toBeInstanceOf(NotFoundError);
    await expect(updateListingDraft(other, saved.reference, { ...BASE, categoryId: await categoryId("car-suv") })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("tells what the common base still lacks before submission (BD-08)", async () => {
    const seller = await sellerPrincipal();
    const saved = await createListingDraft(seller, { categoryId: await categoryId("motorcycle"), brand: "Yamaha" });

    const draft = await getListingDraft(seller, saved.reference);

    expect(draft.missing).toEqual(["modelName", "modelYear", "condition", "locationCity", "locationCountryCode", "description", "price", "identifier"]);
  });
});

describe("management of the referential", () => {
  it("closes a category to new listings without touching its vehicles", async () => {
    const seller = await sellerPrincipal();
    const truck = await categoryId("truck");
    const saved = await createListingDraft(seller, { ...BASE, categoryId: truck });

    await setCategoryOpen(await admin(), truck, false);

    expect((await getListingFormReferential()).categories.map((c) => c.code)).not.toContain("truck");
    await expect(createListingDraft(seller, { ...BASE, categoryId: truck })).rejects.toBeInstanceOf(ValidationError);
    expect((await getListingDraft(seller, saved.reference)).categoryId).toBe(truck);
  });

  it("retires a field from the form and keeps the values already given", async () => {
    const seller = await sellerPrincipal();
    const car = await categoryId("car-suv");
    const saved = await createListingDraft(seller, { ...BASE, categoryId: car, attributes: { doors: "3" } });
    const doors = await db.attributeDefinition.findUniqueOrThrow({ where: { code: "doors" } });

    await setCategoryFieldActive(await admin(), car, doors.id, false);

    const form = (await getListingFormReferential()).categories.find((c) => c.id === car)!;
    expect(form.fields.map((f) => f.code)).not.toContain("doors");
    expect(await db.listingAttributeValue.count({ where: { attributeDefinitionId: doors.id } })).toBe(1);
    expect((await getListingDraft(seller, saved.reference)).attributes.doors).toBe("3");
  });

  it("is for administrators only", async () => {
    const seller = await sellerPrincipal();
    await expect(getReferentialForAdministration(seller)).rejects.toBeInstanceOf(NotFoundError);
    await expect(setCategoryOpen(seller, await categoryId("truck"), false)).rejects.toBeInstanceOf(NotFoundError);
  });
});
