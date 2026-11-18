import pino, { type DestinationStream, type Logger } from "pino";

/** Field names whose value must never reach the logs. */
const SECRET_KEYS = [
  "password",
  "passwordHash",
  "token",
  "accessToken",
  "refreshToken",
  "otp",
  "otpCode",
  "secret",
  "authorization",
  "cookie",
];

const LEVELS = new Set(["fatal", "error", "warn", "info", "debug", "trace", "silent"]);

type LoggerOptions = {
  level?: string;
  destination?: DestinationStream;
};

/**
 * An unknown LOG_LEVEL is ignored here so that the logger can always start;
 * the environment validation reports it with a readable message.
 */
function defaultLevel(): string {
  const configured = process.env.LOG_LEVEL;
  if (configured && LEVELS.has(configured)) return configured;
  if (process.env.NODE_ENV === "test") return "silent";
  return process.env.NODE_ENV === "production" ? "info" : "debug";
}

/**
 * Structured logger (JSON lines). Secrets are redacted at the top level and up
 * to two levels down (`req.headers.authorization`). Deeper objects must not be
 * logged whole.
 */
export function createLogger(options: LoggerOptions = {}): Logger {
  return pino(
    {
      level: options.level ?? defaultLevel(),
      base: { app: "marketplace-automobile" },
      redact: {
        paths: SECRET_KEYS.flatMap((key) => [key, `*.${key}`, `*.*.${key}`]),
        censor: "[redacted]",
      },
    },
    options.destination,
  );
}

export const logger = createLogger();
