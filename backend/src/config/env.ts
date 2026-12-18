import "dotenv/config";
import { z } from "zod";

const NODE_ENVS = ["development", "test", "production"] as const;
const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;

function parseAllowedOrigins(raw: string): string[] {
  return raw
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

function isValidHttpOrigin(origin: string): boolean {
  if (origin === "*") {
    return false;
  }
  try {
    const parsed = new URL(origin);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.origin === origin;
  } catch {
    return false;
  }
}

function isValidPostgresUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "postgresql:" || parsed.protocol === "postgres:";
  } catch {
    return false;
  }
}

const envSchema = z.object({
  NODE_ENV: z.enum(NODE_ENVS).default("development"),
  WASLA_CATALOG_DIR: z.string().trim().min(1).optional(),
  WASLA_CATALOG_STORE: z.enum(["files", "postgres"]).optional(),
  PORT: z.coerce.number().int().min(1).max(65535).default(5080),
  LOG_LEVEL: z.enum(LOG_LEVELS).default("info"),
  ALLOWED_ORIGINS: z
    .string()
    .default("http://localhost:5173")
    .transform(parseAllowedOrigins)
    .refine((origins) => origins.length > 0, {
      message: "ALLOWED_ORIGINS must specify at least one explicit origin.",
    })
    .refine((origins) => origins.every(isValidHttpOrigin), {
      message:
        "ALLOWED_ORIGINS must contain exact http(s) origins without wildcards or trailing paths.",
    }),
  DATABASE_URL: z
    .string()
    .optional()
    .transform((value) => (value && value.trim().length > 0 ? value.trim() : undefined))
    .refine((value) => value === undefined || isValidPostgresUrl(value), {
      message: "DATABASE_URL must be a valid postgresql:// or postgres:// connection string.",
    }),
  MIGRATION_DATABASE_URL: z
    .string()
    .optional()
    .transform((value) => (value && value.trim().length > 0 ? value.trim() : undefined))
    .refine((value) => value === undefined || isValidPostgresUrl(value), {
      message:
        "MIGRATION_DATABASE_URL must be a valid postgresql:// or postgres:// connection string.",
    }),
  TEST_DATABASE_URL: z
    .string()
    .optional()
    .transform((value) => (value && value.trim().length > 0 ? value.trim() : undefined))
    .refine((value) => value === undefined || isValidPostgresUrl(value), {
      message: "TEST_DATABASE_URL must be a valid postgresql:// or postgres:// connection string.",
    }),
  /** Absolute lifetime of a normal sign-in session (default 12 hours). */
  SESSION_ABSOLUTE_SECONDS: z.coerce.number().int().min(300).max(2_592_000).default(43_200),
  /** Absolute lifetime when "Remember me" is ticked (default 30 days). */
  REMEMBER_ME_SECONDS: z.coerce.number().int().min(300).max(7_776_000).default(2_592_000),
});

export type AppEnv = z.infer<typeof envSchema>;

/**
 * Validates environment variables strictly against the backend foundation schema.
 */
export function parseEnv(rawEnv: Record<string, string | undefined> = process.env): AppEnv {
  const result = envSchema.safeParse(rawEnv);
  if (!result.success) {
    const summary = result.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid backend environment configuration: ${summary}`);
  }
  return result.data;
}

/**
 * Returns the validated runtime DATABASE_URL or throws explicitly when DB access is requested without configuration.
 */
export function requireDatabaseUrl(env: AppEnv): string {
  if (!env.DATABASE_URL) {
    throw new Error(
      "DATABASE_URL is not configured. Copy backend/.env.example to backend/.env and point DATABASE_URL to an isolated PostgreSQL 17 instance.",
    );
  }
  return env.DATABASE_URL;
}
