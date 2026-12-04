import { z } from "zod";
import type { Database } from "../../config/database.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { pageQueryFields } from "../../shared/http/pagination.js";
import { listMaterials, listWarehouses } from "./inventory.repository.js";

// Reference lists: the frontend loads them whole (no query), so they default to the 100-row maximum.
const referenceQuery = z.object(pageQueryFields(100));

/** ADM-008 for Administrators. */
export function createMaterialsRouter({ getDb }: { getDb: () => Database }) {
  return createListRouter({ getDb, roles: ["Administrator"], query: referenceQuery, load: listMaterials });
}

/** ADM-007 for Administrators. */
export function createWarehousesRouter({ getDb }: { getDb: () => Database }) {
  return createListRouter({ getDb, roles: ["Administrator"], query: referenceQuery, load: listWarehouses });
}
