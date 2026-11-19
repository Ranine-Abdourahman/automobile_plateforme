import { ValidationError } from "@/core/errors/app-error";

/**
 * An exact amount: an integer number of minor units (centimes, or whole units
 * for a currency without subdivision such as DJF) and its currency. Amounts are
 * never floating-point numbers and never travel without their currency.
 */
export type Money = {
  readonly amountMinor: bigint;
  readonly currencyCode: string;
};

/** A row of the `currencies` reference table. */
export type CurrencyDefinition = {
  readonly code: string;
  /** Number of digits after the decimal point: 0 for DJF, 2 for USD. */
  readonly minorUnitDigits: number;
};

const CURRENCY_CODE = /^[A-Z]{3}$/;
/** Largest value of a PostgreSQL BIGINT column. */
const MAX_AMOUNT_MINOR = 9_223_372_036_854_775_807n;

export function money(amountMinor: bigint, currencyCode: string): Money {
  if (!CURRENCY_CODE.test(currencyCode)) {
    throw new RangeError(`Invalid currency code "${currencyCode}": three capital letters are expected.`);
  }
  return { amountMinor, currencyCode };
}

function assertSameCurrency(left: Money, right: Money): void {
  if (left.currencyCode !== right.currencyCode) {
    throw new RangeError(
      `Cannot combine ${left.currencyCode} with ${right.currencyCode}: amounts in different currencies are never added without a validated conversion.`,
    );
  }
}

export function addMoney(left: Money, right: Money): Money {
  assertSameCurrency(left, right);
  return money(left.amountMinor + right.amountMinor, left.currencyCode);
}

/** The result may be negative: the caller decides whether that is an error. */
export function subtractMoney(left: Money, right: Money): Money {
  assertSameCurrency(left, right);
  return money(left.amountMinor - right.amountMinor, left.currencyCode);
}

/** Exact decimal text of an amount, e.g. `1234.56`, without any grouping or symbol. */
export function toDecimalString(value: Money, currency: CurrencyDefinition): string {
  if (value.currencyCode !== currency.code) {
    throw new RangeError(`An amount in ${value.currencyCode} cannot be written with the ${currency.code} definition.`);
  }

  const sign = value.amountMinor < 0n ? "-" : "";
  const digits = (value.amountMinor < 0n ? -value.amountMinor : value.amountMinor).toString();
  if (currency.minorUnitDigits === 0) return `${sign}${digits}`;

  const padded = digits.padStart(currency.minorUnitDigits + 1, "0");
  return `${sign}${padded.slice(0, -currency.minorUnitDigits)}.${padded.slice(-currency.minorUnitDigits)}`;
}

/**
 * Reads an amount typed by a person ("1 000 000", "1234,56"). Spaces group
 * thousands; one point or comma starts the decimals. The amount is positive and
 * cannot have more decimals than the currency allows: nothing is rounded.
 */
export function parseDecimalAmount(text: string, currency: CurrencyDefinition): Money {
  const compact = text.replace(/\s/g, "").replace(",", ".");
  const match = /^(\d+)(?:\.(\d+))?$/.exec(compact);
  if (!match) {
    throw new ValidationError("Montant invalide.");
  }

  const [, whole = "", fraction = ""] = match;
  if (fraction.length > currency.minorUnitDigits) {
    throw new ValidationError(
      currency.minorUnitDigits === 0
        ? `Un montant en ${currency.code} ne comporte pas de décimales.`
        : `Un montant en ${currency.code} comporte au plus ${currency.minorUnitDigits} décimales.`,
    );
  }

  const amountMinor = BigInt(whole + fraction.padEnd(currency.minorUnitDigits, "0"));
  if (amountMinor > MAX_AMOUNT_MINOR) {
    throw new ValidationError("Montant trop élevé.");
  }
  return money(amountMinor, currency.code);
}

function isDecimalLiteral(text: string): text is `${number}` {
  return /^-?\d+(?:\.\d+)?$/.test(text);
}

/** Text for display. The currency code is always shown next to the amount. */
export function formatMoney(value: Money, currency: CurrencyDefinition, locale: string): string {
  const decimal = toDecimalString(value, currency);
  if (!isDecimalLiteral(decimal)) {
    throw new RangeError("The amount could not be written as a decimal number.");
  }

  // A decimal string is formatted exactly, where a JavaScript number would round large amounts.
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: currency.code,
    currencyDisplay: "code",
    minimumFractionDigits: currency.minorUnitDigits,
    maximumFractionDigits: currency.minorUnitDigits,
  }).format(decimal);
}
