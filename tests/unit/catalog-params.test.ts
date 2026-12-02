import { describe, expect, it } from "vitest";
import { catalogHref, readCatalogParams, toListingSearch } from "@/app/(public)/vehicules/catalog-params";

const CURRENCIES = [
  { code: "DJF", minorUnitDigits: 0 },
  { code: "USD", minorUnitDigits: 2 },
];

describe("filters of the catalogue read from the address (lot 12)", () => {
  it("keeps known values and sane ranges, and ignores the rest", () => {
    const params = readCatalogParams({
      q: "  Toyota ",
      etat: "occasion",
      dispo: "vendu",
      annee_min: "2022",
      annee_max: "2015",
      devise: "usd",
      f_fuel_type: "diesel",
      "f_<script>": "x",
      f_transmission: "auto matic",
    });

    expect(params).toMatchObject({ query: "Toyota", conditionKey: "occasion", availabilityKey: "", yearMin: 2015, yearMax: 2022, currencyCode: "" });
    expect(params.options).toEqual({ fuel_type: "diesel" });
  });

  it("filters by price only in a chosen currency, in its minor units", () => {
    const withCurrency = toListingSearch(readCatalogParams({ devise: "USD", prix_min: "1 000,50", prix_max: "abc" }), CURRENCIES);
    const withoutCurrency = toListingSearch(readCatalogParams({ prix_min: "1000" }), CURRENCIES);

    expect(withCurrency).toMatchObject({ currencyCode: "USD", priceMinMinor: 100050n, priceMaxMinor: undefined });
    expect(withoutCurrency).toMatchObject({ currencyCode: undefined, priceMinMinor: undefined });
  });

  it("puts the same filters in the address of another page", () => {
    const params = readCatalogParams({ categorie: "car-suv", ville: "Djibouti", f_fuel_type: "diesel" });

    expect(catalogHref(params, "price_asc", 2)).toBe("/vehicules?categorie=car-suv&ville=Djibouti&f_fuel_type=diesel&tri=price_asc&page=2");
    expect(catalogHref(readCatalogParams({}), "recent", 1)).toBe("/vehicules");
  });
});
