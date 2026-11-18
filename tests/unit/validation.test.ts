import { describe, expect, it } from "vitest";
import { z } from "zod";
import { type FieldErrors, ValidationError } from "@/core/errors/app-error";
import { parseInput } from "@/core/validation/parse-input";

const schema = z.object({
  companyName: z.string().min(1, "Le nom de la société est obligatoire."),
  contact: z.object({ email: z.email("Adresse e-mail invalide.") }),
});

/** Runs `parse` and returns the field errors of the validation error it must throw. */
function fieldErrorsOf(parse: () => unknown): FieldErrors {
  try {
    parse();
  } catch (error) {
    if (error instanceof ValidationError) return error.fieldErrors;
    throw error;
  }
  throw new Error("Expected a ValidationError, but nothing was thrown.");
}

describe("parseInput", () => {
  it("returns the typed value when the input is valid", () => {
    const input = { companyName: "Garage du Port", contact: { email: "contact@example.com" } };

    expect(parseInput(schema, input)).toEqual(input);
  });

  it("throws a validation error keyed by field path", () => {
    const errors = fieldErrorsOf(() => parseInput(schema, { companyName: "", contact: { email: "nope" } }));

    expect(errors).toEqual({
      companyName: ["Le nom de la société est obligatoire."],
      "contact.email": ["Adresse e-mail invalide."],
    });
  });

  it("reports an error on the whole input under the form key", () => {
    const errors = fieldErrorsOf(() => parseInput(schema, null));

    expect(Object.keys(errors)).toEqual(["_form"]);
  });
});
