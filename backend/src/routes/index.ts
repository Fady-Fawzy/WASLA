import { Router } from "express";
import type { Database } from "../config/database.js";
import type { AppEnv } from "../config/env.js";
import { requireTrustedOrigin } from "../middleware/origin-check.js";
import { createAuthRouter } from "../modules/auth/auth.routes.js";
import { SignInLimiter } from "../modules/auth/rate-limit.js";
import { createComplaintsRouter } from "../modules/complaints/complaints.routes.js";
import { createInspectionsRouter } from "../modules/inspections/inspections.routes.js";
import { createMaterialsRouter, createWarehousesRouter } from "../modules/inventory/inventory.routes.js";
import { createProjectStockRouter, createWarehouseStockRouter } from "../modules/inventory/stock.routes.js";
import { createMaterialMovementsRouter } from "../modules/material-movement/movement.routes.js";
import { createProjectMaterialRequestsRouter } from "../modules/material-requests/project-material-requests.routes.js";
import { createMaterialTransfersRouter } from "../modules/material-transfers/material-transfers.routes.js";
import { createMessagesRouter } from "../modules/messages/messages.routes.js";
import { createPaymentsRouter } from "../modules/payments/payments.routes.js";
import { createProjectsRouter } from "../modules/projects/projects.routes.js";
import { createQuotationsRouter } from "../modules/quotations/quotations.routes.js";
import { createReportsRouter } from "../modules/reports/reports.routes.js";
import { createCompanyMaterialRequestsRouter } from "../modules/supplier-offers/company-material-requests.routes.js";
import { createSupplierOffersRouter } from "../modules/supplier-offers/supplier-offers.routes.js";
import { createSupplierCatalogRouter } from "../modules/suppliers/catalog.routes.js";
import { createTasksRouter } from "../modules/tasks/tasks.routes.js";
import { createAccountsRouter } from "../modules/users/accounts.routes.js";
import { createWorkRequestsRouter } from "../modules/work-requests/work-requests.routes.js";
import { createWorkersRouter } from "../modules/workers/workers.routes.js";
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
  api.use("/work-requests", createWorkRequestsRouter({ getDb }));
  api.use("/projects", createProjectsRouter({ getDb }));
  api.use("/inspections", createInspectionsRouter({ getDb }));
  api.use("/materials", createMaterialsRouter({ getDb }));
  api.use("/warehouses", createWarehousesRouter({ getDb }));
  api.use("/company-material-requests", createCompanyMaterialRequestsRouter({ getDb }));
  api.use("/payments", createPaymentsRouter({ getDb }));
  api.use("/complaints", createComplaintsRouter({ getDb }));
  api.use("/messages", createMessagesRouter({ getDb }));
  api.use("/quotations", createQuotationsRouter({ getDb }));
  api.use("/tasks", createTasksRouter({ getDb }));
  api.use("/supplier-offers", createSupplierOffersRouter({ getDb }));
  api.use("/supplier-catalog", createSupplierCatalogRouter({ env, getDb }));
  api.use("/inventory/warehouse-stock", createWarehouseStockRouter({ getDb }));
  api.use("/inventory/project-stock", createProjectStockRouter({ getDb }));
  api.use("/project-material-requests", createProjectMaterialRequestsRouter({ getDb }));
  api.use("/material-transfers", createMaterialTransfersRouter({ getDb }));
  api.use("/material-movements", createMaterialMovementsRouter({ getDb }));
  api.use("/workers", createWorkersRouter({ getDb }));
  api.use("/reports", createReportsRouter({ getDb }));
  // Domain endpoints that aren't built yet answer 501, which the frontend renders as an honest
  // "not available yet" notice instead of a hard connection error (API-DATA-CONTRACTS §0.3).
  // Writes the routers above do not define also fall through to here.
  api.use((req, _res, next) => {
    next(new NotImplementedError(`${req.method} ${req.baseUrl}${req.path} is not available on the server yet.`));
  });
  router.use("/api/v1", api);

  return router;
}
