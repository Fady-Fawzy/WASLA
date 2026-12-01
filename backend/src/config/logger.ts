import pino, { type Logger } from "pino";

const REDACTED_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  "res.headers['set-cookie']",
  "password",
  "Upassword",
  "token",
  "resetToken",
  "sessionId",
  "DATABASE_URL",
  "MIGRATION_DATABASE_URL",
  "TEST_DATABASE_URL",
];

/**
 * Creates the structured Pino logger with sensitive credential and header redaction enabled.
 */
export function createLogger(level: string = "info"): Logger {
  return pino({
    level,
    redact: {
      paths: REDACTED_PATHS,
      censor: "[REDACTED]",
    },
  });
}
