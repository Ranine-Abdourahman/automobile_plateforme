import type { DbTransaction } from "@/core/db/transaction";
import type { AttributeDataType, VehicleIdentifierType } from "@/generated/prisma/client";

/**
 * The catalogue referential of the launch (lot 10).
 *
 * Decision PR-03 (2 December 2026): the six categories of the specification
 * open at launch, with their specific fields (§7). Decision BD-08 (same day):
 * the common base is required; the fields of a category are optional, so none
 * is marked required here. Energy and transmission are attributes of the
 * categories where they are relevant (§7, CAT-05).
 *
 * `installLaunchReferential` creates what is missing and never changes what
 * exists: a category or a field adjusted by an administrator stays as adjusted.
 */
type Labels = { fr: string; en: string };

export type LaunchAttribute = {
  code: string;
  labels: Labels;
  dataType: AttributeDataType;
  unit?: string;
  options?: Array<{ code: string; labels: Labels }>;
};

export type LaunchCategory = {
  code: string;
  labels: Labels;
  identifierType: VehicleIdentifierType;
  /** The fields of the category, in form order. All optional at launch (BD-08). */
  attributes: string[];
};

export const LAUNCH_ATTRIBUTES: LaunchAttribute[] = [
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

export const LAUNCH_CATEGORIES: LaunchCategory[] = [
  {
    code: "car-suv",
    labels: { fr: "Voiture et SUV", en: "Car and SUV" },
    identifierType: "VIN",
    attributes: ["body_type", "mileage_km", "seats", "doors", "fuel_type", "transmission"],
  },
  {
    code: "pickup-van",
    labels: { fr: "Pick-up et utilitaire", en: "Pickup and van" },
    identifierType: "VIN",
    attributes: ["payload_kg", "cargo_dimensions", "cab_type", "fuel_type", "transmission"],
  },
  {
    code: "truck",
    labels: { fr: "Camion", en: "Truck" },
    identifierType: "VIN",
    attributes: ["gross_weight_kg", "axles", "payload_kg", "body_type", "fuel_type"],
  },
  {
    code: "bus-minibus",
    labels: { fr: "Bus et minibus", en: "Bus and minibus" },
    identifierType: "VIN",
    attributes: ["seats", "seating_layout", "equipment", "fuel_type"],
  },
  {
    code: "motorcycle",
    labels: { fr: "Moto", en: "Motorcycle" },
    identifierType: "VIN",
    attributes: ["engine_cc", "motorcycle_type", "mileage_km"],
  },
  {
    code: "machinery",
    labels: { fr: "Engin", en: "Machinery" },
    // A machine is identified by its serial number: the car VIN format is not imposed (CAT-06).
    identifierType: "SERIAL_NUMBER",
    attributes: ["machine_type", "operating_hours", "capacity"],
  },
];

/** Creates the missing categories, fields and options of the launch. Never changes or removes what exists. */
export async function installLaunchReferential(tx: DbTransaction): Promise<{ categories: number; attributes: number }> {
  for (const attribute of LAUNCH_ATTRIBUTES) {
    const definition = await tx.attributeDefinition.upsert({
      where: { code: attribute.code },
      create: { code: attribute.code, labels: attribute.labels, dataType: attribute.dataType, unit: attribute.unit },
      update: {},
    });
    for (const [sortOrder, option] of (attribute.options ?? []).entries()) {
      await tx.attributeOption.upsert({
        where: { attributeDefinitionId_code: { attributeDefinitionId: definition.id, code: option.code } },
        create: { attributeDefinitionId: definition.id, code: option.code, labels: option.labels, sortOrder },
        update: {},
      });
    }
  }

  for (const [sortOrder, category] of LAUNCH_CATEGORIES.entries()) {
    const row = await tx.vehicleCategory.upsert({
      where: { code: category.code },
      create: { code: category.code, labels: category.labels, identifierType: category.identifierType, sortOrder },
      update: {},
    });
    for (const [position, attributeCode] of category.attributes.entries()) {
      const definition = await tx.attributeDefinition.findUniqueOrThrow({ where: { code: attributeCode } });
      await tx.categoryAttribute.upsert({
        where: { categoryId_attributeDefinitionId: { categoryId: row.id, attributeDefinitionId: definition.id } },
        create: { categoryId: row.id, attributeDefinitionId: definition.id, isFilterable: true, isRequired: false, sortOrder: position },
        update: {},
      });
    }
  }
  return { categories: LAUNCH_CATEGORIES.length, attributes: LAUNCH_ATTRIBUTES.length };
}
