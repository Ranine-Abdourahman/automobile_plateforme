import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { getPublicCatalogFigures, getPublicListing, listPublicCategories, listSellerVehicles, searchPublicListings } from "@/modules/catalog";
import { createCategory, createSeller, createVehicle } from "../fixtures";

const db = getDb();
const FIRST_PAGE = { page: 1, pageSize: 20 };

describe("public catalogue", () => {
  it("shows an approved vehicle of an active seller, with its price and its seller's name", async () => {
    const { vehicle, seller } = await createVehicle();

    const page = await searchPublicListings({}, FIRST_PAGE);
    expect(page.total).toBe(1);
    expect(page.items[0]).toMatchObject({
      reference: vehicle.reference,
      brand: "Marque Démo",
      price: { amountMinor: 1_000_000n, currencyCode: "DJF", minorUnitDigits: 0 },
    });

    const detail = await getPublicListing(vehicle.reference);
    expect(detail?.sellerName).toBe(seller.company.legalName);
  });

  it.each(["DRAFT", "IN_REVIEW", "HIDDEN", "ARCHIVED"] as const)("hides a vehicle whose publication is %s, in the list and by reference", async (publicationStatus) => {
    const { vehicle } = await createVehicle({ vehicle: { publicationStatus } });

    expect((await searchPublicListings({}, FIRST_PAGE)).total).toBe(0);
    expect(await getPublicListing(vehicle.reference)).toBeNull();
  });

  it("hides the vehicles of a seller who is no longer active", async () => {
    const seller = await createSeller();
    const { vehicle } = await createVehicle({ seller });
    await db.sellerCompany.update({ where: { id: seller.id }, data: { status: "SUSPENDED" } });

    expect((await searchPublicListings({}, FIRST_PAGE)).total).toBe(0);
    expect(await getPublicListing(vehicle.reference)).toBeNull();
    expect((await getPublicCatalogFigures()).listings).toBe(0);
  });

  it("filters by category and by text, and counts only public vehicles per category", async () => {
    const trucks = await createCategory({ code: "truck-test" });
    const cars = await createCategory({ code: "car-test" });
    const seller = await createSeller();
    const truck = await createVehicle({ seller, vehicle: { categoryId: trucks.id } });
    await createVehicle({ seller, vehicle: { categoryId: cars.id } });
    await createVehicle({ seller, vehicle: { categoryId: cars.id, publicationStatus: "DRAFT" } });

    const inTrucks = await searchPublicListings({ categoryCode: "truck-test" }, FIRST_PAGE);
    expect(inTrucks.items.map((item) => item.reference)).toEqual([truck.vehicle.reference]);

    expect((await searchPublicListings({ query: "marque dém" }, FIRST_PAGE)).total).toBe(2);
    expect((await searchPublicListings({ query: "introuvable" }, FIRST_PAGE)).total).toBe(0);

    const counts = Object.fromEntries((await listPublicCategories()).map((category) => [category.code, category.listingCount]));
    expect(counts).toMatchObject({ "truck-test": 1, "car-test": 1 });
  });
});

describe("seller's own vehicles", () => {
  it("lists the vehicles of the given company only, drafts included", async () => {
    const mine = await createSeller();
    const other = await createSeller();
    const published = await createVehicle({ seller: mine });
    const draft = await createVehicle({ seller: mine, vehicle: { publicationStatus: "DRAFT" } });
    await createVehicle({ seller: other });

    const vehicles = await listSellerVehicles(mine.id);
    expect(vehicles.map((vehicle) => vehicle.reference).sort()).toEqual([published.vehicle.reference, draft.vehicle.reference].sort());
  });
});
