import { z } from "zod";
import { logger } from "../services/logger.js";

const DEV_DEFAULT_SESSION_SECRET = "dev-only-session-secret-change-in-production";
const DEV_DEFAULT_PIN_SECRET = "dev-only-pin-secret-change-in-production";

const booleanFlagSchema = z
  .enum(["true", "false"])
  .optional()
  .transform((val) => val === "true");

const rawEnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATA_STORE: z.enum(["firestore", "memory"]).default("firestore"),
  GEMINI_API_KEY: z.string().trim().optional().default(""),
  GEMINI_MODEL: z.string().trim().optional().default("gemini-2.5-flash"),
  SESSION_SECRET: z.string().trim().optional().default(""),
  PIN_SECRET: z.string().trim().optional().default(""),
  GCS_BUCKET: z.string().trim().optional().default(""),
  GOOGLE_CLOUD_PROJECT: z.string().trim().optional().default(""),
  ENABLE_DEMO_LOGIN: booleanFlagSchema,
  ENABLE_DEMO_SEED: booleanFlagSchema
});

/**
 * Validates and returns runtime environment configuration.
 * Fails fast in production if required secrets are missing.
 */
export function loadEnv(source = process.env) {
  const parsed = rawEnvSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  const config = { ...parsed.data };
  const isProd = config.NODE_ENV === "production";

  if (isProd && config.DATA_STORE === "memory") {
    throw new Error("Startup aborted: DATA_STORE=memory is only available outside production.");
  }

  if (!config.SESSION_SECRET) {
    if (isProd) {
      throw new Error(
        "Startup aborted: SESSION_SECRET must be set when NODE_ENV=production."
      );
    }
    logger.warn("Development-only session secret default in use.", { setting: "SESSION_SECRET" });
    config.SESSION_SECRET = DEV_DEFAULT_SESSION_SECRET;
  }

  if (!config.PIN_SECRET) {
    if (isProd) {
      throw new Error(
        "Startup aborted: PIN_SECRET must be set when NODE_ENV=production."
      );
    }
    logger.warn("Development-only PIN secret default in use.", { setting: "PIN_SECRET" });
    config.PIN_SECRET = DEV_DEFAULT_PIN_SECRET;
  }

  return Object.freeze(config);
}

export const env = loadEnv();
