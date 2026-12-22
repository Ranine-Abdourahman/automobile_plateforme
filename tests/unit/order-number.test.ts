import { describe, expect, it } from "vitest";
import { ORDER_NUMBER_PATTERN, brandLetters, formatOrderNumber, isOrderReference } from "@/core/references/order-number";
import { generatePublicReference } from "@/core/references/public-reference";

describe("order numbers (decision of 22 December 2026)", () => {
  it("joins the country, the running number and the brand", () => {
    expect(formatOrderNumber({ countryCode: "DJ", number: 1, brand: "Toyota" })).toBe("DJ00001TO");
    expect(formatOrderNumber({ countryCode: "CN", number: 42, brand: "BYD" })).toBe("CN00042BY");
  });

  it("uses Djibouti when the listing gives no country", () => {
    expect(formatOrderNumber({ countryCode: null, number: 7, brand: "Nissan" })).toBe("DJ00007NI");
  });

  it("keeps growing after 99999", () => {
    const reference = formatOrderNumber({ countryCode: "DJ", number: 100_000, brand: "Toyota" });

    expect(reference).toBe("DJ100000TO");
    expect(reference).toMatch(ORDER_NUMBER_PATTERN);
  });

  it("always finds two letters in the brand", () => {
    expect(brandLetters("Citroën")).toBe("CI");
    expect(brandLetters("Škoda")).toBe("SK");
    expect(brandLetters("élan")).toBe("EL");
    expect(brandLetters("3M")).toBe("MX");
    expect(brandLetters("比亚迪")).toBe("XX");
    expect(brandLetters(null)).toBe("XX");
  });

  it("refuses a number below 1", () => {
    expect(() => formatOrderNumber({ countryCode: "DJ", number: 0, brand: "Toyota" })).toThrow(RangeError);
  });

  it("recognises the new numbers and the references of the first orders, nothing else", () => {
    expect(isOrderReference("DJ00001TO")).toBe(true);
    expect(isOrderReference(generatePublicReference("order"))).toBe(true);
    for (const wrong of ["", "dj00001to", "DJ0001TO", "DJ00001", "DJ00001TO'", " DJ00001TO"]) expect(isOrderReference(wrong)).toBe(false);
  });
});
