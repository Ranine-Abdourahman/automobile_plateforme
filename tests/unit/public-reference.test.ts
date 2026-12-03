import { describe, expect, it } from "vitest";
import {
  PUBLIC_REFERENCE_PATTERN,
  REFERENCE_PREFIXES,
  type ReferenceKind,
  generatePublicReference,
} from "@/core/references/public-reference";

const KINDS: ReferenceKind[] = ["vehicle", "request", "quote", "order", "payment", "refund", "payout", "claim", "document"];

describe("generatePublicReference", () => {
  it.each(KINDS)("gives a %s reference its own prefix and the format the database accepts", (kind) => {
    const reference = generatePublicReference(kind);

    expect(reference.startsWith(`${REFERENCE_PREFIXES[kind]}-`)).toBe(true);
    expect(reference).toMatch(PUBLIC_REFERENCE_PATTERN);
  });

  it("uses a different prefix for every kind of object", () => {
    expect(new Set(Object.values(REFERENCE_PREFIXES)).size).toBe(KINDS.length);
  });

  it("never uses the letters that are misread as digits (I, L, O, U)", () => {
    const suffixes = Array.from({ length: 500 }, () => generatePublicReference("order").slice(4)).join("");

    expect(suffixes).toMatch(/^[0-9A-HJKMNP-TV-Z]+$/);
  });

  it("does not repeat itself", () => {
    const references = Array.from({ length: 2000 }, () => generatePublicReference("vehicle"));

    expect(new Set(references).size).toBe(references.length);
  });
});
