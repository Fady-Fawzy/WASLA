import { z } from "zod";
import type { Database } from "../../config/database.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { pageQueryFields } from "../../shared/http/pagination.js";
import { listMaterials, listWarehouses } from "./inventory.repository.js";

// Reference lists: the frontend loads them whole (no query), so they default to the 100-row maximum.
const referenceQuery = z.object(pageQueryFields(100));

/** ADM-008: the whole catalog, for Administrators, Engineers and Suppliers. */
export function createMaterialsRouter({ getDb }: { getDb: () => Database }) {
  return createListRouter({ getDb, roles: ["Administrator", "Engineer", "Supplier"], query: referenceQuery, load: listMaterials });
}

/** ADM-007: every warehouse, for Administrators and Suppliers (Engineer access is not confirmed). */
export function createWarehousesRouter({ getDb }: { getDb: () => Database }) {
  return createListRouter({ getDb, roles: ["Administrator", "Supplier"], query: referenceQuery, load: listWarehouses });
}
