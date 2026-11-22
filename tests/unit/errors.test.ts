import { describe, expect, it } from "vitest";
import {
  BusinessRuleError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  TooManyRequestsError,
  UnauthorizedError,
  ValidationError,
} from "@/core/errors/app-error";
import { toActionFailure, toErrorResponse } from "@/core/errors/error-mapping";

describe("toErrorResponse", () => {
  it.each([
    [new ValidationError("Champ invalide."), 400, "VALIDATION_ERROR"],
    [new UnauthorizedError(), 401, "UNAUTHORIZED"],
    [new ForbiddenError(), 403, "FORBIDDEN"],
    [new NotFoundError(), 404, "NOT_FOUND"],
    [new ConflictError("Déjà réservé."), 409, "CONFLICT"],
    [new BusinessRuleError("Compte en attente de validation."), 422, "BUSINESS_RULE"],
    [new ServiceUnavailableError("mail"), 503, "SERVICE_UNAVAILABLE"],
  ])("maps %o to its HTTP status and code", (error, status, code) => {
    const response = toErrorResponse(error);

    expect(response.status).toBe(status);
    expect(response.body.error.code).toBe(code);
    expect(response.body.error.message).toBe(error.message);
  });

  it("carries field errors of a validation error", () => {
    const error = new ValidationError("Champ invalide.", { email: ["Adresse invalide."] });

    expect(toErrorResponse(error).body.error.fieldErrors).toEqual({ email: ["Adresse invalide."] });
  });

  it("hides the details of an unexpected error", () => {
    const response = toErrorResponse(new Error("connection to 10.0.0.5 refused for user admin"), () => undefined);

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe("INTERNAL_ERROR");
    expect(JSON.stringify(response.body)).not.toContain("10.0.0.5");
  });

  it("reports an unexpected error so that it is never lost", () => {
    const reported: unknown[] = [];
    const failure = new Error("connection refused");

    toErrorResponse(failure, (error) => reported.push(error));

    expect(reported).toEqual([failure]);
  });

  it("does not report an expected application error", () => {
    const reported: unknown[] = [];

    toErrorResponse(new NotFoundError(), (error) => reported.push(error));

    expect(reported).toEqual([]);
  });

  it("names the unavailable service without claiming success", () => {
    const error = new ServiceUnavailableError("storage");

    expect(error.service).toBe("storage");
    expect(toErrorResponse(error).status).toBe(503);
  });

  it("says when the second factor cannot work because the server has no encryption key", () => {
    const response = toErrorResponse(new ServiceUnavailableError("second_factor"));

    expect(response.status).toBe(503);
    expect(response.body.error.message).toMatch(/double authentification/i);
  });

  it("tells a caller who tries too often to wait, and for how long", () => {
    const error = new TooManyRequestsError(90);
    const response = toErrorResponse(error);

    expect(response.status).toBe(429);
    expect(response.body.error.code).toBe("TOO_MANY_REQUESTS");
    expect(error.retryAfterSeconds).toBe(90);
    expect(response.body.error.message).toContain("2 minutes");
  });
});

describe("toActionFailure", () => {
  it("returns a failed result with the same code and message", () => {
    const failure = toActionFailure(new NotFoundError("Véhicule introuvable."));

    expect(failure).toEqual({
      ok: false,
      error: { code: "NOT_FOUND", message: "Véhicule introuvable." },
    });
  });
});
