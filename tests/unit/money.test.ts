import { describe, expect, it } from "vitest";
import { ValidationError } from "@/core/errors/app-error";
import {
  type CurrencyDefinition,
  addMoney,
  formatMoney,
  money,
  parseDecimalAmount,
  subtractMoney,
  toDecimalString,
} from "@/core/money/money";

const DJF: CurrencyDefinition = { code: "DJF", minorUnitDigits: 0 };
const USD: CurrencyDefinition = { code: "USD", minorUnitDigits: 2 };

describe("money", () => {
  it("keeps the amount as an exact integer of minor units", () => {
    expect(money(1_000_000n, "DJF")).toEqual({ amountMinor: 1_000_000n, currencyCode: "DJF" });
  });

  it.each(["djf", "DJ", "DJFX", ""])("rejects the malformed currency code %j", (code) => {
    expect(() => money(1n, code)).toThrowError(RangeError);
  });
});

describe("addMoney and subtractMoney", () => {
  it("adds two amounts of the same currency without rounding", () => {
    const total = addMoney(money(9_007_199_254_740_993n, "USD"), money(7n, "USD"));

    expect(total).toEqual(money(9_007_199_254_741_000n, "USD"));
  });

  it("subtracts and may go below zero, which the caller decides how to treat", () => {
    expect(subtractMoney(money(500n, "DJF"), money(800n, "DJF"))).toEqual(money(-300n, "DJF"));
  });

  it("refuses to combine two different currencies", () => {
    expect(() => addMoney(money(1n, "DJF"), money(1n, "USD"))).toThrowError(/DJF.*USD/);
    expect(() => subtractMoney(money(1n, "USD"), money(1n, "DJF"))).toThrowError(/USD.*DJF/);
  });
});

describe("toDecimalString", () => {
  it("writes a currency without minor units as a whole number", () => {
    expect(toDecimalString(money(1_020_000n, "DJF"), DJF)).toBe("1020000");
  });

  it("places the decimal point for a currency with two minor digits", () => {
    expect(toDecimalString(money(123_456n, "USD"), USD)).toBe("1234.56");
    expect(toDecimalString(money(5n, "USD"), USD)).toBe("0.05");
    expect(toDecimalString(money(-250n, "USD"), USD)).toBe("-2.50");
  });

  it("refuses a definition that describes another currency", () => {
    expect(() => toDecimalString(money(1n, "USD"), DJF)).toThrowError(/USD.*DJF/);
  });
});

describe("parseDecimalAmount", () => {
  it("reads an amount typed with spaces as thousands separators", () => {
    expect(parseDecimalAmount("1 000 000", DJF)).toEqual(money(1_000_000n, "DJF"));
  });

  it("reads a decimal amount written with a point or a comma", () => {
    expect(parseDecimalAmount("1234.5", USD)).toEqual(money(123_450n, "USD"));
    expect(parseDecimalAmount("1234,56", USD)).toEqual(money(123_456n, "USD"));
  });

  it("is exact beyond the range of floating-point numbers", () => {
    expect(parseDecimalAmount("90071992547409.93", USD)).toEqual(money(9_007_199_254_740_993n, "USD"));
  });

  it.each([
    ["more decimals than the currency allows", "10.5", DJF],
    ["three decimals in a two-decimal currency", "10.555", USD],
    ["a negative amount", "-5", DJF],
    ["letters", "12abc", DJF],
    ["an empty value", "  ", DJF],
    ["two separators", "1.2.3", USD],
    ["an amount too large to store", "99999999999999999999", DJF],
  ])("rejects %s", (_label, text, currency) => {
    expect(() => parseDecimalAmount(text, currency)).toThrowError(ValidationError);
  });
});

describe("formatMoney", () => {
  it("always shows the currency next to the amount", () => {
    const text = formatMoney(money(1_020_000n, "DJF"), DJF, "fr");

    expect(text).toContain("DJF");
    expect(text.replace(/\s/g, "")).toContain("1020000");
  });

  it("shows the minor units of the currency", () => {
    const text = formatMoney(money(123_456n, "USD"), USD, "en");

    expect(text).toContain("USD");
    expect(text).toContain("1,234.56");
  });

  it("does not lose precision on very large amounts", () => {
    const text = formatMoney(money(9_007_199_254_740_993n, "USD"), USD, "en");

    expect(text).toContain("90,071,992,547,409.93");
  });
});
