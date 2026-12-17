import { z } from "zod";

/** An empty variable (`NAME=""`) means "not set". */
const emptyAsUndefined = (value: unknown) => (value === "" ? undefined : value);

const PROXY_HOPS_MESSAGE = "doit être un nombre entier entre 0 et 10";

const envSchema = z.object({
  NODE_ENV: z.preprocess(
    emptyAsUndefined,
    z.enum(["development", "test", "production"], "doit valoir development, test ou production").default("development"),
  ),
  DATABASE_URL: z
    .string("est obligatoire")
    .regex(/^postgres(ql)?:\/\//, "doit être une URL postgresql://"),
  LOG_LEVEL: z.preprocess(
    emptyAsUndefined,
    z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"], "n'est pas un niveau de journalisation connu")
      .optional(),
  ),
  // E-mails go through any SMTP service (CT-03, 9 December 2026), or nowhere:
  // "disabled" refuses every message and the delivery log says so.
  MAIL_TRANSPORT: z.preprocess(emptyAsUndefined, z.enum(["disabled", "smtp"], "doit valoir disabled ou smtp").default("disabled")),
  SMTP_HOST: z.preprocess(emptyAsUndefined, z.string().optional()),
  SMTP_PORT: z.preprocess(
    emptyAsUndefined,
    z.coerce.number("doit être un numéro de port").int("doit être un numéro de port").min(1, "doit être un numéro de port").max(65535, "doit être un numéro de port").optional(),
  ),
  // "implicit": TLS from the first byte (usually port 465). "starttls": the
  // connection must switch to TLS before anything is sent (usually 587).
  // "none": no encryption, for a local test server only; refused in production.
  SMTP_TLS: z.preprocess(emptyAsUndefined, z.enum(["implicit", "starttls", "none"], "doit valoir implicit, starttls ou none").default("starttls")),
  SMTP_USER: z.preprocess(emptyAsUndefined, z.string().optional()),
  SMTP_PASSWORD: z.preprocess(emptyAsUndefined, z.string().optional()),
  // Sender of every e-mail: an address, or "Name <address>".
  MAIL_FROM: z.preprocess(emptyAsUndefined, z.string().optional()),
  // "vercel-blob": a private Vercel Blob store (lot 25, demo on Vercel); its token is read by the SDK itself.
  STORAGE_DRIVER: z.preprocess(
    emptyAsUndefined,
    z.enum(["disabled", "local", "vercel-blob"], "doit valoir disabled, local ou vercel-blob").default("disabled"),
  ),
  STORAGE_LOCAL_DIR: z.preprocess(emptyAsUndefined, z.string("doit être un chemin de dossier").default(".storage")),
  // Public address of the site, used to build the links sent by e-mail. It is
  // never taken from the request: a forged Host header must not end up in a link.
  APP_URL: z.preprocess(
    emptyAsUndefined,
    z
      .string()
      .refine((value) => URL.canParse(value) && ["http:", "https:"].includes(new URL(value).protocol), {
        message: "doit être une adresse complète, en http:// ou https://",
      })
      .optional(),
  ),
  // Secret of the scheduled call that replaces the worker on a host without one
  // (lot 25, `/api/cron/background`). Without it the route refuses every call.
  CRON_SECRET: z.preprocess(emptyAsUndefined, z.string().min(16, "doit compter 16 caractères au moins").optional()),
  // "on": each private page also starts a short background pass after its
  // response, for a host whose schedule runs too rarely (Vercel Hobby: once a day).
  BACKGROUND_ON_REQUEST: z.preprocess(emptyAsUndefined, z.enum(["off", "on"], "doit valoir off ou on").default("off")),
  // Whether search engines may index the public pages (lot 12). Closed until
  // the catalogue holds real listings and the operator opens it on purpose.
  SEARCH_INDEXING: z.preprocess(emptyAsUndefined, z.enum(["closed", "open"], "doit valoir closed ou open").default("closed")),
  // Encrypts the secret of an administrator's authenticator app. Without it the
  // second factor cannot be set up, and administrators cannot reach their space.
  AUTH_ENCRYPTION_KEY: z.preprocess(
    emptyAsUndefined,
    z
      .string()
      .refine((value) => Buffer.from(value, "base64").length === 32, "doit être une clé de 32 octets écrite en base 64")
      .optional(),
  ),
  // Number of proxies we run or rent in front of the application. Each one
  // appends the address it saw to X-Forwarded-For, so the caller's address is
  // that many entries from the end; everything before it was written by the
  // caller and is ignored. 0 means the header is not believed at all: sign-in
  // attempts are then counted per e-mail only, not per network address.
  // Production must state it, even as 0, so that it is a decision and not an
  // oversight.
  TRUSTED_PROXY_HOPS: z.preprocess(
    emptyAsUndefined,
    z.coerce
      .number(PROXY_HOPS_MESSAGE)
      .int(PROXY_HOPS_MESSAGE)
      .min(0, PROXY_HOPS_MESSAGE)
      .max(10, PROXY_HOPS_MESSAGE)
      .optional(),
  ),
}).superRefine((env, context) => {
  if (env.MAIL_TRANSPORT === "smtp") {
    for (const name of ["SMTP_HOST", "SMTP_PORT", "MAIL_FROM"] as const) {
      if (env[name] === undefined) context.addIssue({ code: "custom", path: [name], message: "est obligatoire avec MAIL_TRANSPORT=smtp" });
    }
    if ((env.SMTP_USER === undefined) !== (env.SMTP_PASSWORD === undefined)) {
      context.addIssue({ code: "custom", path: ["SMTP_PASSWORD"], message: "va avec SMTP_USER : les deux, ou aucun" });
    }
    if (env.NODE_ENV === "production" && env.SMTP_TLS === "none") {
      context.addIssue({ code: "custom", path: ["SMTP_TLS"], message: "ne peut pas valoir none en production" });
    }
  }
  if (env.NODE_ENV !== "production") return;
  for (const name of ["AUTH_ENCRYPTION_KEY", "APP_URL", "TRUSTED_PROXY_HOPS"] as const) {
    if (env[name] === undefined) {
      context.addIssue({ code: "custom", path: [name], message: "est obligatoire en production" });
    }
  }
}).transform((env) => ({ ...env, TRUSTED_PROXY_HOPS: env.TRUSTED_PROXY_HOPS ?? 0 }));

export type Env = z.infer<typeof envSchema>;

/**
 * Validates a set of environment variables. The error lists variable names and
 * reasons only, never the configured values, so it is safe to log.
 */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues.map((issue) => `  - ${issue.path.join(".")} ${issue.message}`).join("\n");
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  return result.data;
}

let cached: Env | undefined;

/** Validated process environment, read once. */
export function getEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
