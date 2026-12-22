import { randomInt } from "node:crypto";

/**
 * Public references shown to customers, sellers and administrators, e.g.
 * `VEH-7K3M9Q2X`. They are random, so they reveal neither volumes nor order;
 * uniqueness is guaranteed by a unique index, and a collision is simply retried.
 * Orders have their own numbers since 22 December 2026 (`order-number.ts`); `CMD`
 * is the prefix of those created before.
 */
export const REFERENCE_PREFIXES = {
  vehicle: "VEH",
  request: "DEM",
  quote: "DEV",
  order: "CMD",
  payment: "PAI",
  refund: "RMB",
  payout: "REV",
  claim: "REC",
  document: "DOC",
} as const;

export type ReferenceKind = keyof typeof REFERENCE_PREFIXES;

/** Same format as the `*_reference_format_check` constraints of the database. */
export const PUBLIC_REFERENCE_PATTERN = /^[A-Z]{3}-[0-9A-Z]{8,12}$/;

/** Crockford base 32: no I, L, O or U, which are misread as digits or as each other. */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const SUFFIX_LENGTH = 8;

export function generatePublicReference(kind: ReferenceKind): string {
  let suffix = "";
  for (let index = 0; index < SUFFIX_LENGTH; index += 1) {
    suffix += ALPHABET.charAt(randomInt(ALPHABET.length));
  }
  return `${REFERENCE_PREFIXES[kind]}-${suffix}`;
}
