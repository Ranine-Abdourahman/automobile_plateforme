import { toActionFailure } from "@/core/errors/error-mapping";

/** What a form action returns to its form. */
export type FormState =
  | { status: "idle" }
  | { status: "done"; message: string }
  | { status: "error"; message: string; fieldErrors: Record<string, string[]> };

export const IDLE: FormState = { status: "idle" };

/** Turns any thrown value into a message that is safe to show, with its field errors. */
export function toFormError(error: unknown): FormState {
  const failure = toActionFailure(error);
  return { status: "error", message: failure.error.message, fieldErrors: failure.error.fieldErrors ?? {} };
}
