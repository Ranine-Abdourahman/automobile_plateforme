import { toActionFailure } from "@/core/errors/error-mapping";
import type { Locale } from "@/app/_i18n/locale";
import { translateFieldErrors, translateServerMessage } from "@/app/_i18n/server-messages";

/** What a form action returns to its form. */
export type FormState =
  | { status: "idle" }
  | { status: "done"; message: string }
  | { status: "error"; message: string; fieldErrors: Record<string, string[]> };

export const IDLE: FormState = { status: "idle" };

/**
 * Turns any thrown value into a message that is safe to show, with its field
 * errors, in the language of the page (`getLocale()` of the action).
 */
export function toFormError(error: unknown, locale: Locale): FormState {
  const failure = toActionFailure(error);
  return {
    status: "error",
    message: translateServerMessage(failure.error.message, locale),
    fieldErrors: translateFieldErrors(failure.error.fieldErrors ?? {}, locale),
  };
}
