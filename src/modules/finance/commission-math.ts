import type { CommissionRounding } from "@/generated/prisma/client";

/**
 * The arithmetic of a commission, exact: amounts are integers of minor units
 * and a rate is an integer of ten-thousandths of a percent (5 % is 50 000), so
 * no floating-point number is ever involved. Only the final division rounds,
 * once, with the rounding of the rule.
 */

/** Ten-thousandths of a percent in 100 %. */
const FULL_RATE = 1_000_000n;
const RATE_TEXT = /^(\d{1,3})(?:[.,](\d{1,4}))?$/;

/**
 * Reads a rate typed by a person ("5", "2,5", "12.3456"): from 0 to 100 %,
 * four decimals at most, nothing rounded. Null when the text is not a rate.
 */
export function parseRatePercent(text: string): bigint | null {
  const match = RATE_TEXT.exec(text.trim().replace(/\s|%/g, ""));
  if (!match) return null;
  const [, whole = "", fraction = ""] = match;
  const rate = BigInt(whole) * 10_000n + BigInt(fraction.padEnd(4, "0"));
  return rate <= FULL_RATE ? rate : null;
}

/** The rate as the database stores it: `5.0000`. */
export function rateToDecimalText(rate: bigint): string {
  const digits = rate.toString().padStart(5, "0");
  return `${digits.slice(0, -4)}.${digits.slice(-4)}`;
}

/** The stored rate (a decimal with four digits) back to ten-thousandths. */
export function rateFromDecimal(value: { toFixed(digits: number): string } | string): bigint {
  const parsed = parseRatePercent(typeof value === "string" ? value : value.toFixed(4));
  if (parsed === null) throw new RangeError(`Stored commission rate "${String(value)}" is not a rate.`);
  return parsed;
}

/** Shortest text of a rate for people: 5, 2.5, 12.3456 (a point; the page localises it). */
export function rateLabel(rate: bigint): string {
  return rateToDecimalText(rate).replace(/\.?0+$/, "");
}

/** Divides two non-negative integers and rounds the quotient as the rule says. */
export function divideRounded(numerator: bigint, denominator: bigint, mode: CommissionRounding): bigint {
  if (numerator < 0n || denominator <= 0n) throw new RangeError("Only non-negative amounts are divided.");
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  if (remainder === 0n) return quotient;
  switch (mode) {
    case "DOWN":
      return quotient;
    case "UP":
      return quotient + 1n;
    case "HALF_UP":
      return remainder * 2n >= denominator ? quotient + 1n : quotient;
    case "HALF_EVEN": {
      const twice = remainder * 2n;
      if (twice > denominator) return quotient + 1n;
      if (twice < denominator) return quotient;
      return quotient % 2n === 0n ? quotient : quotient + 1n;
    }
  }
}

export type CommissionTerms = {
  rate: bigint;
  appliesAfterDiscount: boolean;
  includesFees: boolean;
  roundingMode: CommissionRounding;
};

export type SaleAmounts = {
  vehiclePriceAmountMinor: bigint;
  discountAmountMinor: bigint;
  feesMinor: bigint;
};

export type CommissionCalculation = {
  /** What the seller sold: the vehicle price after the discount. The fees of the quote stay with the platform. */
  saleMinor: bigint;
  baseMinor: bigint;
  commissionMinor: bigint;
  /** What the sale brings to the seller's account: the sale minus the commission. */
  sellerNetMinor: bigint;
};

/** Base, commission and seller's share of one sale under one set of terms. */
export function calculateCommission(sale: SaleAmounts, terms: CommissionTerms): CommissionCalculation {
  const saleMinor = sale.vehiclePriceAmountMinor - sale.discountAmountMinor;
  if (saleMinor <= 0n) throw new RangeError("A sale has a positive price after its discount.");
  const baseMinor = (terms.appliesAfterDiscount ? saleMinor : sale.vehiclePriceAmountMinor) + (terms.includesFees ? sale.feesMinor : 0n);
  const commissionMinor = divideRounded(baseMinor * terms.rate, FULL_RATE, terms.roundingMode);
  return { saleMinor, baseMinor, commissionMinor, sellerNetMinor: saleMinor - commissionMinor };
}
