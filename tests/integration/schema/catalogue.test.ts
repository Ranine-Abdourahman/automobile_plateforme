import { describe, expect, it } from "vitest";
import { getDb } from "@/core/db/client";
import { generatePublicReference } from "@/core/references/public-reference";
import {
  SQLSTATE,
  createAdmin,
  createCategory,
  createCurrency,
  createSeller,
  createStoredFile,
  createVehicle,
  fakeVin,
  violation,
} from "../fixtures";

const db = getDb();

async function draftVehicleData(overrides: Record<string, unknown> = {}) {
  const seller = await createSeller();
  const category = await createCategory();
  return {
    reference: generatePublicReference("vehicle"),
    sellerCompanyId: seller.id,
    categoryId: category.id,
    identifierType: "VIN" as const,
    identifier: fakeVin(),
    ...overrides,
  };
}

describe("vehicles", () => {
  it("never change owner", async () => {
    const { vehicle } = await createVehicle();
    const other = await createSeller();

    const refused = await violation(db.vehicle.update({ where: { id: vehicle.id }, data: { sellerCompanyId: other.id } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "vehicles_write_once" });
  });

  it("have a public reference of the expected format, unique across the catalogue", async () => {
    const malformed = await violation(db.vehicle.create({ data: await draftVehicleData({ reference: "voiture 1" }) }));
    const first = await db.vehicle.create({ data: await draftVehicleData() });
    const duplicate = await violation(db.vehicle.create({ data: await draftVehicleData({ reference: first.reference }) }));

    expect(malformed).toEqual({ sqlState: SQLSTATE.check, constraint: "vehicles_reference_format_check" });
    expect(duplicate).toEqual({ sqlState: SQLSTATE.unique, constraint: "vehicles_reference_key" });
  });

  it("refuse a VIN that does not have the 17 characters of the standard", async () => {
    const refused = await violation(db.vehicle.create({ data: await draftVehicleData({ identifier: "ABC123" }) }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "vehicles_vin_format_check" });
  });

  it("accept a machine with a serial number that is not a car VIN", async () => {
    const category = await createCategory({ identifierType: "SERIAL_NUMBER" });

    const machine = await db.vehicle.create({
      data: await draftVehicleData({ categoryId: category.id, identifierType: "SERIAL_NUMBER", identifier: "CAT-320D/8842" }),
    });

    expect(machine.identifier).toBe("CAT-320D/8842");
  });

  it("refuse an identifier that is not upper case and free of spaces", async () => {
    const refused = await violation(
      db.vehicle.create({ data: await draftVehicleData({ identifierType: "SERIAL_NUMBER", identifier: "cat 320d" }) }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "vehicles_identifier_format_check" });
  });

  it("may be a draft without identifier, but cannot leave the draft state without one", async () => {
    const draft = await db.vehicle.create({ data: await draftVehicleData({ identifier: null }) });

    const refused = await violation(db.vehicle.update({ where: { id: draft.id }, data: { publicationStatus: "IN_REVIEW" } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "vehicles_identifier_required_check" });
  });

  it("refuse the same unit twice for one seller, drafts included", async () => {
    const data = await draftVehicleData();
    await db.vehicle.create({ data });

    const refused = await violation(db.vehicle.create({ data: { ...data, reference: generatePublicReference("vehicle") } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "vehicles_seller_identifier_key" });
  });

  it("refuse a VIN already submitted or published by another seller", async () => {
    const published = await createVehicle();
    const draft = await db.vehicle.create({ data: await draftVehicleData({ identifier: published.vehicle.identifier }) });

    const refused = await violation(db.vehicle.update({ where: { id: draft.id }, data: { publicationStatus: "IN_REVIEW" } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "vehicles_published_vin_key" });
  });

  it("let a unit be listed again once its previous listing is archived", async () => {
    const sold = await createVehicle();
    await db.vehicle.update({ where: { id: sold.id }, data: { publicationStatus: "ARCHIVED" } });

    const relisted = await createVehicle({ vehicle: { identifier: sold.vehicle.identifier } });

    expect(relisted.vehicle.identifier).toBe(sold.vehicle.identifier);
  });

  it("cannot be approved without the approved revision the public will see", async () => {
    const draft = await db.vehicle.create({ data: await draftVehicleData() });

    const refused = await violation(db.vehicle.update({ where: { id: draft.id }, data: { publicationStatus: "APPROVED" } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "vehicles_published_revision_check" });
  });

  it("cannot show the revision of another vehicle", async () => {
    const first = await createVehicle();
    const second = await createVehicle();

    const refused = await violation(
      db.vehicle.update({ where: { id: first.id }, data: { currentRevisionId: second.revisionId } }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "vehicles_current_revision_id_id_fkey" });
  });

  it("cannot show the public a revision that is not approved", async () => {
    const { vehicle, seller } = await createVehicle();
    const proposal = await db.listingRevision.create({
      data: { vehicleId: vehicle.id, revisionNumber: 2, createdById: seller.user.id, priceAmountMinor: 1n, currencyCode: "DJF" },
    });

    const refused = await violation(db.vehicle.update({ where: { id: vehicle.id }, data: { currentRevisionId: proposal.id } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "vehicles_current_revision_approved" });
  });

  it("keep publication and commercial states independent", async () => {
    const { vehicle } = await createVehicle();

    const hidden = await db.vehicle.update({ where: { id: vehicle.id }, data: { publicationStatus: "HIDDEN" } });
    const reserved = await db.vehicle.update({ where: { id: vehicle.id }, data: { commercialStatus: "RESERVED" } });

    expect(hidden.commercialStatus).toBe("AVAILABLE");
    expect(reserved.publicationStatus).toBe("HIDDEN");
  });
});

describe("listing revisions", () => {
  it("allow one working revision per vehicle: the pending proposal lives beside the approved one", async () => {
    const { vehicle, seller } = await createVehicle();
    const proposal = { vehicleId: vehicle.id, createdById: seller.user.id };
    await db.listingRevision.create({ data: { ...proposal, revisionNumber: 2 } });

    const refused = await violation(db.listingRevision.create({ data: { ...proposal, revisionNumber: 3 } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "listing_revisions_open_vehicle_key" });
  });

  it("leave the approved revision in place while a proposal is pending", async () => {
    const { vehicle, seller, revisionId } = await createVehicle();

    await db.listingRevision.create({
      data: { vehicleId: vehicle.id, revisionNumber: 2, createdById: seller.user.id, priceAmountMinor: 900_000n, currencyCode: "DJF" },
    });

    const current = await db.vehicle.findUniqueOrThrow({ where: { id: vehicle.id }, include: { currentRevision: true } });
    expect(current.currentRevisionId).toBe(revisionId);
    expect(current.currentRevision?.priceAmountMinor).toBe(1_000_000n);
  });

  it("number the revisions of a vehicle without duplicate", async () => {
    const { vehicle, seller } = await createVehicle();

    const refused = await violation(
      db.listingRevision.create({ data: { vehicleId: vehicle.id, revisionNumber: 1, createdById: seller.user.id } }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "listing_revisions_vehicle_id_revision_number_key" });
  });

  it("cannot be submitted without a price", async () => {
    const { vehicle, seller } = await createVehicle();

    const refused = await violation(
      db.listingRevision.create({
        data: { vehicleId: vehicle.id, revisionNumber: 2, status: "SUBMITTED", submittedAt: new Date(), createdById: seller.user.id },
      }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "listing_revisions_submitted_check" });
  });

  it("keep the decision they received: an approved revision stays approved", async () => {
    const { revisionId } = await createVehicle();

    const refused = await violation(db.listingRevision.update({ where: { id: revisionId }, data: { status: "DRAFT" } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "listing_revisions_final_status" });
  });

  it("refuse a price without its currency", async () => {
    const { vehicle, seller } = await createVehicle();

    const refused = await violation(
      db.listingRevision.create({
        data: { vehicleId: vehicle.id, revisionNumber: 2, createdById: seller.user.id, priceAmountMinor: 500_000n },
      }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "listing_revisions_price_check" });
  });

  it("refuse a price in a currency that is not registered", async () => {
    const { vehicle, seller } = await createVehicle();

    const refused = await violation(
      db.listingRevision.create({
        data: { vehicleId: vehicle.id, revisionNumber: 2, createdById: seller.user.id, priceAmountMinor: 500_000n, currencyCode: "XXX" },
      }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "listing_revisions_currency_code_fkey" });
  });
});

describe("typed attributes", () => {
  async function attributeFixture() {
    const { revisionId } = await createVehicle();
    const mileage = await db.attributeDefinition.create({
      data: { code: "mileage_km", labels: { fr: "Kilométrage" }, dataType: "INTEGER", unit: "km" },
    });
    const body = await db.attributeDefinition.create({
      data: { code: "body_type", labels: { fr: "Carrosserie" }, dataType: "OPTION" },
    });
    const fuel = await db.attributeDefinition.create({ data: { code: "fuel_type", labels: { fr: "Énergie" }, dataType: "OPTION" } });
    const diesel = await db.attributeOption.create({
      data: { attributeDefinitionId: fuel.id, code: "diesel", labels: { fr: "Diesel" } },
    });
    return { revisionId, mileage, body, fuel, diesel };
  }

  it("store a value in the column of the attribute's type", async () => {
    const { revisionId, mileage } = await attributeFixture();

    const value = await db.listingAttributeValue.create({
      data: { listingRevisionId: revisionId, attributeDefinitionId: mileage.id, dataType: "INTEGER", valueInteger: 84_500n },
    });

    expect(value.valueInteger).toBe(84_500n);
  });

  it("refuse a value whose declared type is not the type of its attribute", async () => {
    const { revisionId, mileage } = await attributeFixture();

    const refused = await violation(
      db.listingAttributeValue.create({
        data: { listingRevisionId: revisionId, attributeDefinitionId: mileage.id, dataType: "TEXT", valueText: "beaucoup" },
      }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "listing_attribute_values_attribute_type_fkey" });
  });

  it("refuse a value stored in the column of another type", async () => {
    const { revisionId, mileage } = await attributeFixture();

    const refused = await violation(
      db.listingAttributeValue.create({
        data: { listingRevisionId: revisionId, attributeDefinitionId: mileage.id, dataType: "INTEGER", valueText: "84500" },
      }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "listing_attribute_values_typed_check" });
  });

  it("refuse an option that belongs to another attribute", async () => {
    const { revisionId, body, diesel } = await attributeFixture();

    const refused = await violation(
      db.listingAttributeValue.create({
        data: { listingRevisionId: revisionId, attributeDefinitionId: body.id, dataType: "OPTION", optionId: diesel.id },
      }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.foreignKey, constraint: "listing_attribute_values_option_attribute_fkey" });
  });

  it("give one value per attribute and revision", async () => {
    const { revisionId, mileage } = await attributeFixture();
    const data = { listingRevisionId: revisionId, attributeDefinitionId: mileage.id, dataType: "INTEGER" as const, valueInteger: 1n };
    await db.listingAttributeValue.create({ data });

    const refused = await violation(db.listingAttributeValue.create({ data }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "listing_attribute_values_revision_attribute_key" });
  });

  it("keep a retired attribute readable: it is deactivated, never deleted", async () => {
    const { revisionId, mileage } = await attributeFixture();
    await db.listingAttributeValue.create({
      data: { listingRevisionId: revisionId, attributeDefinitionId: mileage.id, dataType: "INTEGER", valueInteger: 1n },
    });
    await db.attributeDefinition.update({ where: { id: mileage.id }, data: { isActive: false } });

    const refused = await violation(db.attributeDefinition.delete({ where: { id: mileage.id } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.restrict, constraint: "listing_attribute_values_attribute_type_fkey" });
  });

  it("refuse reference labels that are not a set of translations", async () => {
    const refused = await violation(createCategory({ labels: "Voiture" }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "vehicle_categories_labels_check" });
  });
});

describe("moderation decisions", () => {
  it("need a reason unless the revision is approved", async () => {
    const { revisionId } = await createVehicle();
    const admin = await createAdmin();

    const refused = await violation(
      db.moderationDecision.create({ data: { listingRevisionId: revisionId, outcome: "REJECTED", reviewerId: admin.id } }),
    );

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "moderation_decisions_reason_check" });
  });

  it("are permanent: reviewer, date, outcome and reason cannot be rewritten", async () => {
    const { revisionId } = await createVehicle();
    const admin = await createAdmin();
    const decision = await db.moderationDecision.create({
      data: { listingRevisionId: revisionId, outcome: "APPROVED", reviewerId: admin.id },
    });

    const refused = await violation(db.moderationDecision.update({ where: { id: decision.id }, data: { outcome: "REJECTED", reason: "x" } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "moderation_decisions_permanent" });
  });
});

describe("currencies and files", () => {
  it("refuse a currency code that is not three capital letters", async () => {
    const refused = await violation(createCurrency("djf", 0));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "currencies_code_format_check" });
  });

  it("never change the number of decimals of a currency: stored amounts would change meaning", async () => {
    await createCurrency("USD", 2);

    const refused = await violation(db.currency.update({ where: { code: "USD" }, data: { minorUnitDigits: 0 } }));

    expect(refused).toEqual({ sqlState: SQLSTATE.check, constraint: "currencies_write_once" });
  });

  it("refuse two files with the same storage key", async () => {
    await createStoredFile({ storageKey: "demo/photo.jpg" });

    const refused = await violation(createStoredFile({ storageKey: "demo/photo.jpg" }));

    expect(refused).toEqual({ sqlState: SQLSTATE.unique, constraint: "stored_files_storage_key_key" });
  });
});
