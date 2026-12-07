import { z } from "zod";
import type { Database } from "../../config/database.js";
import { requireAdminType, requireRole } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { positiveId } from "../../shared/http/fields.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { idFilter, pageQueryFields } from "../../shared/http/pagination.js";
import { listProjectStock, listWarehouseStock, logConsumption } from "./stock.repository.js";

// The frontend loads stock lists whole (no paging), so they default to the 100-row maximum.
const materialCodeFilter = z.string().trim().min(1).max(50).optional();

/** ADM-009: warehouse stock, for Administrators. */
export function createWarehouseStockRouter({ getDb }: { getDb: () => Database }) {
  return createListRouter({
    getDb,
    roles: ["Administrator"],
    adminTypes: ["material"],
    query: z.object({ warehouseId: idFilter, materialCode: materialCodeFilter, ...pageQueryFields(100) }),
    load: listWarehouseStock,
  });
}

const consumptionParams = z.object({ projectId: positiveId, materialCode: z.string().trim().min(1).max(50) });

/** NUMERIC(18,3): 0 or more, at most three decimals. */
const consumedQuantity = z
  .number({ error: "Consumed quantity must be a number." })
  .finite()
  .min(0, "Consumed quantity must be 0 or more.")
  .max(999_999_999_999_999, "Is too large.")
  .refine((v) => Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-6, "Use at most 3 decimal places.");

const consumptionBody = z.strictObject({ consumedQuantity });

/**
 * ENG-008: project stock, scoped to the viewer's role. ENG-009 (BD-04) `PATCH
 * /:projectId/:materialCode/consumption`: the project's leader engineer or a material-handling
 * Administrator sets the consumed quantity on an In progress project (never above allocated).
 */
export function createProjectStockRouter({ getDb }: { getDb: () => Database }) {
  const router = createListRouter({
    getDb,
    roles: ["Administrator", "Engineer", "Client"],
    adminTypes: ["material"],
    query: z.object({ projectId: idFilter, materialCode: materialCodeFilter, ...pageQueryFields(100) }),
    load: listProjectStock,
  });

  router.patch(
    "/:projectId/:materialCode/consumption",
    requireRole("Administrator", "Engineer"),
    requireAdminType("material"),
    validateRequest({ params: consumptionParams, body: consumptionBody }),
    async (req, res) => {
      const { projectId, materialCode } = res.locals.validated!.params as z.output<typeof consumptionParams>;
      const { consumedQuantity: consumed } = req.body as z.output<typeof consumptionBody>;
      res.status(200).json(await logConsumption(getDb(), res.locals.auth!, projectId, materialCode, consumed));
    },
  );

  return router;
}
