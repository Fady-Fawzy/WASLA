import { z } from "zod";
import type { Database } from "../../config/database.js";
import { requireAdminType, requireRole } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { positiveQuantity, requiredText } from "../../shared/http/fields.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { pageQueryFields } from "../../shared/http/pagination.js";
import { createWarehouse, listMaterials, listWarehouses } from "./inventory.repository.js";

// Reference lists: the frontend loads them whole (no query), so they default to the 100-row maximum.
const referenceQuery = z.object(pageQueryFields(100));

/** A new warehouse: the Warehouse columns' limits; the capacity is more than 0 (3 decimals at most). */
const createWarehouseBody = z.strictObject({
  name: requiredText("Name", 150),
  address: requiredText("Address", 500),
  capacity: positiveQuantity,
  phone: z
    .string()
    .trim()
    .max(20, "Phone number must be at most 20 characters.")
    .regex(/^[+0-9 ()-]*$/, "Use digits, spaces and + ( ) - only.")
    .nullish()
    .transform((v) => v || null),
});

/** ADM-008: the whole catalog, for Administrators, Engineers and Suppliers. */
export function createMaterialsRouter({ getDb }: { getDb: () => Database }) {
  return createListRouter({ getDb, roles: ["Administrator", "Engineer", "Supplier"], query: referenceQuery, load: listMaterials });
}

/**
 * ADM-007: every warehouse, for Administrators and Suppliers (Engineer access is not confirmed).
 * ADM-019: only the Super Admin adds one (`POST /`); `requireAdminType()` with no type admits the
 * Super Admin alone.
 */
export function createWarehousesRouter({ getDb }: { getDb: () => Database }) {
  const router = createListRouter({ getDb, roles: ["Administrator", "Supplier"], query: referenceQuery, load: listWarehouses });
  router.post("/", requireRole("Administrator"), requireAdminType(), validateRequest({ body: createWarehouseBody }), async (req, res) => {
    res.status(201).json(await createWarehouse(getDb(), req.body as z.output<typeof createWarehouseBody>));
  });
  return router;
}
