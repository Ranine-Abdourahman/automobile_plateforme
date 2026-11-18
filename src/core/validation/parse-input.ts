import type { z } from "zod";
import { type FieldErrors, ValidationError } from "@/core/errors/app-error";

/** Key used for an error that concerns the whole input rather than one field. */
export const FORM_ERROR_KEY = "_form";

/**
 * Validates an external input (form, query string, request body) on the server.
 * Returns the typed value or throws a `ValidationError` keyed by field path.
 */
export function parseInput<Schema extends z.ZodType>(schema: Schema, input: unknown): z.output<Schema> {
  const result = schema.safeParse(input);
  if (result.success) {
    return result.data;
  }

  const fieldErrors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : FORM_ERROR_KEY;
    (fieldErrors[key] ??= []).push(issue.message);
  }
  throw new ValidationError(undefined, fieldErrors);
}
