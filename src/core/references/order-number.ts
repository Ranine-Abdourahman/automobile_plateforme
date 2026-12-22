import { PUBLIC_REFERENCE_PATTERN } from "./public-reference";

/**
 * Order numbers, e.g. `DJ00001TO`: the country where the vehicle is, a number
 * that goes up by one with each order of the platform (at least five digits),
 * and the first two letters of the brand (decision of 22 December 2026).
 *
 * Unlike the other public references, they follow each other: knowing one says
 * how many orders came before. They never give access to anything by
 * themselves; every page checks who is asking.
 */

/** Same format as `orders_reference_format_check` for the orders created since this rule. */
export const ORDER_NUMBER_PATTERN = /^[A-Z]{2}[0-9]{5,}[A-Z]{2}$/;

/** Country of the platform, when the listing does not say where the vehicle is. */
const DEFAULT_COUNTRY = "DJ";
const MIN_DIGITS = 5;
/** Stands for a letter the brand does not have (a one-letter brand, or one not written in Latin letters). */
const MISSING_LETTER = "X";

/** Two letters: "Toyota" gives TO, "Citroën" CI, "Škoda" SK. */
export function brandLetters(brand: string | null | undefined): string {
  const letters = (brand ?? "")
    .normalize("NFD")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
  return letters.slice(0, 2).padEnd(2, MISSING_LETTER);
}

export function formatOrderNumber(order: { countryCode: string | null; number: number; brand: string | null }): string {
  if (!Number.isSafeInteger(order.number) || order.number < 1) throw new RangeError("An order number starts at 1.");
  const country = order.countryCode && /^[A-Z]{2}$/.test(order.countryCode) ? order.countryCode : DEFAULT_COUNTRY;
  return `${country}${String(order.number).padStart(MIN_DIGITS, "0")}${brandLetters(order.brand)}`;
}

/** Whether a text can be the reference of an order: a number, or the random reference of the orders created before. */
export function isOrderReference(value: string): boolean {
  return ORDER_NUMBER_PATTERN.test(value) || PUBLIC_REFERENCE_PATTERN.test(value);
}
