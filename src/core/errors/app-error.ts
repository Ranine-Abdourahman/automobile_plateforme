/**
 * Typed application errors. Their messages are written for end users (French)
 * and are safe to display. Any other error is logged and replaced by a generic
 * message (see `error-mapping.ts`).
 */
export class AppError extends Error {
  readonly code: string;
  readonly httpStatus: number;

  constructor(message: string, code: string, httpStatus: number, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export type FieldErrors = Record<string, string[]>;

export class ValidationError extends AppError {
  readonly fieldErrors: FieldErrors;

  constructor(message = "Certaines informations sont invalides.", fieldErrors: FieldErrors = {}) {
    super(message, "VALIDATION_ERROR", 400);
    this.fieldErrors = fieldErrors;
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Votre session a expiré. Veuillez vous reconnecter.") {
    super(message, "UNAUTHORIZED", 401);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Vous n’avez pas les droits nécessaires pour cette action.") {
    super(message, "FORBIDDEN", 403);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Élément introuvable.") {
    super(message, "NOT_FOUND", 404);
  }
}

/** The request conflicts with the current state (unit already reserved, duplicate, replay). */
export class ConflictError extends AppError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, "CONFLICT", 409, options);
  }
}

/** A business rule forbids the operation (pending seller, undecided commercial rule). */
export class BusinessRuleError extends AppError {
  constructor(message: string, code = "BUSINESS_RULE") {
    super(message, code, 422);
  }
}

/** Too many attempts in a short time (sign-in, recovery, codes). The caller must wait. */
export class TooManyRequestsError extends AppError {
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
    super(
      `Trop de tentatives. Veuillez réessayer dans ${minutes} minute${minutes > 1 ? "s" : ""}.`,
      "TOO_MANY_REQUESTS",
      429,
    );
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export type ExternalService = "mail" | "storage" | "second_factor" | "encryption";

const UNAVAILABLE_MESSAGES: Record<ExternalService, string> = {
  mail: "L’envoi d’e-mails n’est pas configuré.",
  storage: "Le stockage des fichiers n’est pas configuré.",
  second_factor: "La double authentification n’est pas configurée sur ce serveur.",
  encryption: "La clé de chiffrement du serveur n’est pas configurée.",
};

/** An external service is missing or not configured. Never replaced by a simulated success. */
export class ServiceUnavailableError extends AppError {
  readonly service: ExternalService;

  constructor(service: ExternalService) {
    super(UNAVAILABLE_MESSAGES[service], "SERVICE_UNAVAILABLE", 503);
    this.service = service;
  }
}
