import { Router } from "express";

/**
 * Root composition router for the PERN Backend foundation.
 * Exposes GET /health preserving the public plain-text process-liveness contract.
 * Domain /api/v1 routers will be registered here as Developer A/B/C modules are implemented.
 */
export function createRootRouter(): Router {
  const router = Router();

  router.get("/health", (_req, res) => {
    res.status(200).type("text/plain; charset=utf-8").send("Healthy");
  });

  return router;
}
