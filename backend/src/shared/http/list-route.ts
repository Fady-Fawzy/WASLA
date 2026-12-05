import { Router } from "express";
import type { z, ZodType } from "zod";
import type { Database } from "../../config/database.js";
import { requireAdminType, requireAuth, requireRole, type AdminType, type AuthState } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import type { UserRole } from "../constants/domain.js";

export interface ListRouterOptions<S extends ZodType> {
  getDb: () => Database;
  /** Schema for the query string; its output is what `load` receives. */
  query: S;
  load: (db: Database, query: z.output<S>, auth: AuthState) => Promise<unknown>;
  /**
   * Roles allowed to list; `load` gets the viewer and must narrow the rows to what that role may
   * see. Omit to allow any signed-in Active user. This guards the list only: writes added to the
   * router check their own roles.
   */
  roles?: UserRole[];
  /** Admin types that may list (the Super Admin always may). Omit to allow every admin type. */
  adminTypes?: AdminType[];
}

/**
 * A router answering `GET /` with a validated, authenticated list. Other methods fall through to
 * the API's 501 handler, so writes that aren't built yet stay honestly unavailable.
 */
export function createListRouter<S extends ZodType>({ getDb, query, load, roles, adminTypes }: ListRouterOptions<S>): Router {
  const router = Router();
  router.use(requireAuth(getDb));
  const guards = [...(roles ? [requireRole(...roles)] : []), ...(adminTypes ? [requireAdminType(...adminTypes)] : [])];
  router.get("/", ...guards, validateRequest({ query }), async (_req, res, next) => {
    try {
      const parsed = res.locals.validated!.query as z.output<S>;
      res.status(200).json(await load(getDb(), parsed, res.locals.auth!));
    } catch (error) {
      next(error);
    }
  });
  return router;
}
