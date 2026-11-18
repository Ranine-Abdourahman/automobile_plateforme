import { z } from "zod";

/** An empty variable (`NAME=""`) means "not set". */
const emptyAsUndefined = (value: unknown) => (value === "" ? undefined : value);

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
  // No e-mail provider is chosen yet (CT-03): "disabled" is the only honest value.
  MAIL_TRANSPORT: z.preprocess(
    emptyAsUndefined,
    z.enum(["disabled"], "ne peut valoir que disabled tant que le fournisseur n'est pas choisi").default("disabled"),
  ),
  STORAGE_DRIVER: z.preprocess(
    emptyAsUndefined,
    z.enum(["disabled", "local"], "doit valoir disabled ou local").default("disabled"),
  ),
  STORAGE_LOCAL_DIR: z.preprocess(emptyAsUndefined, z.string("doit être un chemin de dossier").default(".storage")),
});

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
