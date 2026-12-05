import { z } from "zod";
import type { Database } from "../../config/database.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { idFilter, pageQueryFields } from "../../shared/http/pagination.js";
import { listProjectStock, listWarehouseStock } from "./stock.repository.js";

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

/** ENG-008: project stock, scoped to the viewer's role. ENG-009 (log consumption, BD-04) is not built yet. */
export function createProjectStockRouter({ getDb }: { getDb: () => Database }) {
  return createListRouter({
    getDb,
    roles: ["Administrator", "Engineer", "Client"],
    adminTypes: ["material"],
    query: z.object({ projectId: idFilter, materialCode: materialCodeFilter, ...pageQueryFields(100) }),
    load: listProjectStock,
  });
}
