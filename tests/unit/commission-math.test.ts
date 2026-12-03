/** The arithmetic of a commission (lot 16). Rates here are fictitious test values. */
import { describe, expect, it } from "vitest";
import { calculateCommission, divideRounded, parseRatePercent, rateLabel } from "@/modules/finance";

describe("parseRatePercent", () => {
  it.each([
    ["5", 50_000n],
    ["2,5", 25_000n],
    ["12.3456", 123_456n],
    [" 7.5 % ", 75_000n],
    ["0", 0n],
    ["100", 1_000_000n],
  ])("reads %s", (text, rate) => expect(parseRatePercent(text)).toBe(rate));

  it.each(["", "-1", "100.0001", "5.12345", "abc", "1e2"])("refuses %s", (text) => expect(parseRatePercent(text)).toBeNull());

  it("writes a rate back in its shortest form", () => {
    expect([50_000n, 25_000n, 123_456n, 0n, 1_000_000n].map(rateLabel)).toEqual(["5", "2.5", "12.3456", "0", "100"]);
  });
});

describe("divideRounded", () => {
  it.each([
    ["HALF_UP", [95_000_025n, 1_000n], 95_000n],
    ["HALF_UP", [95_000_500n, 1_000n], 95_001n],
    ["HALF_EVEN", [95_000_500n, 1_000n], 95_000n],
    ["HALF_EVEN", [95_001_500n, 1_000n], 95_002n],
    ["DOWN", [95_000_999n, 1_000n], 95_000n],
    ["UP", [95_000_001n, 1_000n], 95_001n],
    ["UP", [95_000_000n, 1_000n], 95_000n],
  ] as const)("%s of %s", (mode, [numerator, denominator], expected) => expect(divideRounded(numerator, denominator, mode)).toBe(expected));
});

describe("calculateCommission", () => {
  const sale = { vehiclePriceAmountMinor: 1_000_000n, discountAmountMinor: 50_000n, feesMinor: 30_000n };
  const decided = { rate: 50_000n, appliesAfterDiscount: true, includesFees: false, roundingMode: "HALF_UP" as const };

  it("takes the decided base: price after the discount, fees excluded (BD-01)", () => {
    expect(calculateCommission(sale, decided)).toEqual({ saleMinor: 950_000n, baseMinor: 950_000n, commissionMinor: 47_500n, sellerNetMinor: 902_500n });
  });

  it("follows the terms a rule froze, whatever they are", () => {
    expect(calculateCommission(sale, { ...decided, appliesAfterDiscount: false }).baseMinor).toBe(1_000_000n);
    expect(calculateCommission(sale, { ...decided, includesFees: true }).baseMinor).toBe(980_000n);
  });

  it("rounds half up to the franc", () => {
    expect(calculateCommission({ vehiclePriceAmountMinor: 950_050n, discountAmountMinor: 0n, feesMinor: 0n }, decided).commissionMinor).toBe(47_503n);
    expect(calculateCommission({ vehiclePriceAmountMinor: 950_049n, discountAmountMinor: 0n, feesMinor: 0n }, decided).commissionMinor).toBe(47_502n);
  });

  it("refuses a sale without a positive price", () => {
    expect(() => calculateCommission({ vehiclePriceAmountMinor: 10n, discountAmountMinor: 10n, feesMinor: 0n }, decided)).toThrow(RangeError);
  });
});
