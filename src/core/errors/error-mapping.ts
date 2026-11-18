import { logger } from "@/core/logging/logger";
import { AppError, type FieldErrors, ValidationError } from "./app-error";

export type ErrorPayload = {
  code: string;
  message: string;
  fieldErrors?: FieldErrors;
};

export type ErrorResponse = {
  status: number;
  body: { error: ErrorPayload };
};

export type ActionFailure = { ok: false; error: ErrorPayload };
export type ActionResult<T> = { ok: true; data: T } | ActionFailure;

/** Receives every error that is not an `AppError`, before it is hidden from the user. */
export type UnexpectedErrorReporter = (error: unknown) => void;

const INTERNAL_ERROR: ErrorPayload = {
  code: "INTERNAL_ERROR",
  message: "Une erreur inattendue est survenue. Veuillez réessayer.",
};

const logUnexpectedError: UnexpectedErrorReporter = (error) => {
  logger.error({ err: error }, "unexpected error");
};

function toPayload(error: AppError): ErrorPayload {
  const payload: ErrorPayload = { code: error.code, message: error.message };
  if (error instanceof ValidationError && Object.keys(error.fieldErrors).length > 0) {
    payload.fieldErrors = error.fieldErrors;
  }
  return payload;
}

/**
 * Converts any thrown value into an HTTP status and a body that is safe to
 * send. An unexpected error is reported here, so no caller can forget to log it.
 */
export function toErrorResponse(
  error: unknown,
  reportUnexpected: UnexpectedErrorReporter = logUnexpectedError,
): ErrorResponse {
  if (error instanceof AppError) {
    return { status: error.httpStatus, body: { error: toPayload(error) } };
  }
  reportUnexpected(error);
  return { status: 500, body: { error: INTERNAL_ERROR } };
}

/** Same mapping for Server Actions, which return a result instead of a status. */
export function toActionFailure(
  error: unknown,
  reportUnexpected: UnexpectedErrorReporter = logUnexpectedError,
): ActionFailure {
  return { ok: false, error: toErrorResponse(error, reportUnexpected).body.error };
}
