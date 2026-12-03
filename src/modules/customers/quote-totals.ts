/**
 * The amounts of a quote version, in its own currency (CLI-07). A fee whose
 * amount is not known yet (delivery, BD-04) is listed "to be confirmed": the
 * version then has no final total, and it cannot be accepted.
 */
export type QuoteAmounts = {
  vehiclePriceAmountMinor: bigint;
  discountAmountMinor: bigint;
  fees: { label: string; amountMinor: bigint | null }[];
};

export type QuoteTotals = {
  /** Vehicle price minus the discount. */
  vehicleNetMinor: bigint;
  /** The sum of the fees whose amount is known. */
  knownFeesMinor: bigint;
  /** Labels of the fees still to be confirmed. */
  pendingFees: string[];
  /** The amount to pay, only when every fee is known. */
  totalMinor: bigint | null;
};

export function quoteTotals(version: QuoteAmounts): QuoteTotals {
  const vehicleNetMinor = version.vehiclePriceAmountMinor - version.discountAmountMinor;
  const knownFeesMinor = version.fees.reduce((sum, fee) => sum + (fee.amountMinor ?? 0n), 0n);
  const pendingFees = version.fees.filter((fee) => fee.amountMinor === null).map((fee) => fee.label);
  return { vehicleNetMinor, knownFeesMinor, pendingFees, totalMinor: pendingFees.length === 0 ? vehicleNetMinor + knownFeesMinor : null };
}

/** A sent version whose validity has passed is expired, even before a task records it. */
export function isQuoteExpired(version: { status: string; validUntil: Date | null }, now: Date): boolean {
  return version.status === "EXPIRED" || (version.status === "SENT" && version.validUntil !== null && version.validUntil <= now);
}
