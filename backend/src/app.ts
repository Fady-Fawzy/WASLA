import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import type { Logger } from "pino";
import { getDatabase, type Database } from "./config/database.js";
import { parseEnv, type AppEnv } from "./config/env.js";
import { createLogger } from "./config/logger.js";
import { createErrorHandler } from "./middleware/error-handler.js";
import { notFoundHandler } from "./middleware/not-found.js";
import type { SignInLimiter } from "./modules/auth/rate-limit.js";
import { createRootRouter } from "./routes/index.js";
import { resolveTraceId } from "./shared/utils/trace-id.js";

export interface CreateAppOptions {
  env?: AppEnv;
  logger?: Logger;
  /** Database accessor; defaults to the shared pool built from DATABASE_URL on first use. */
  getDb?: () => Database;
  signInLimiter?: SignInLimiter;
  configureRoutes?: (app: Express) => void;
}

/**
 * Builds the configured Express 5 application without binding a network port or opening database connections.
 */
export function createApp(options: CreateAppOptions = {}): Express {
  const env = options.env ?? parseEnv();
  const logger = options.logger ?? createLogger(env.LOG_LEVEL);
  const allowedOrigins = new Set(env.ALLOWED_ORIGINS);

  const app = express();
  app.disable("x-powered-by");

  app.use((req, res, next) => {
    const traceId = resolveTraceId(req);
    res.locals.traceId = traceId;
    res.setHeader("X-Trace-Id", traceId);
    next();
  });

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
      methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Accept", "X-CSRF-Token", "X-Request-Id"],
    }),
  );

  app.use(express.json({ limit: "1mb" }));

  app.use(
    createRootRouter({
      env,
      getDb: options.getDb ?? (() => getDatabase(env)),
      signInLimiter: options.signInLimiter,
    }),
  );

  if (options.configureRoutes) {
    options.configureRoutes(app);
  }

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}
