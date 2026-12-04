import { Router } from "express";
import type { Database } from "../config/database.js";
import type { AppEnv } from "../config/env.js";
import { requireTrustedOrigin } from "../middleware/origin-check.js";
import { createAuthRouter } from "../modules/auth/auth.routes.js";
import { SignInLimiter } from "../modules/auth/rate-limit.js";
import { createAccountsRouter } from "../modules/users/accounts.routes.js";
import { NotImplementedError } from "../shared/errors/app-error.js";

export interface RootRouterDeps {
  env: AppEnv;
  /** Lazily resolves the database so building the app (e.g. for /health tests) opens no connection. */
  getDb: () => Database;
  signInLimiter?: SignInLimiter;
}

/**
 * Root composition router: GET /health (plain-text liveness) plus the /api/v1 domain routers.
 */
export function createRootRouter({ env, getDb, signInLimiter }: RootRouterDeps): Router {
  const router = Router();

  router.get("/health", (_req, res) => {
    res.status(200).type("text/plain; charset=utf-8").send("Healthy");
  });

  const api = Router();
  api.use(requireTrustedOrigin(env.ALLOWED_ORIGINS));
  api.use("/auth", createAuthRouter({ env, getDb, limiter: signInLimiter }));
  api.use("/accounts", createAccountsRouter({ getDb }));
  // Domain endpoints that aren't built yet answer 501, which the frontend renders as an honest
  // "not available yet" notice instead of a hard connection error (API-DATA-CONTRACTS §0.3).
  api.use((req, _res, next) => {
    next(new NotImplementedError(`${req.method} ${req.baseUrl}${req.path} is not available on the server yet.`));
  });
  router.use("/api/v1", api);

  return router;
}
