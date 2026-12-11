import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import { projectStock, warehouseMaterial } from "../../db/index.js";
import type { AuthState } from "../../middleware/authenticate.js";
import { ConflictError, ForbiddenError, NotFoundError } from "../../shared/errors/app-error.js";
import { countRows, offsetOf, toPage, type PageFilter } from "../../shared/http/pagination.js";
import { toNumber } from "../../shared/utils/dto.js";
import { assertProjectInProgress, clientProjectIds, ledProjectIds, lockProjectShared } from "../projects/projects.repository.js";

export interface WarehouseStockFilter extends PageFilter {
  warehouseId?: number;
  materialCode?: string;
}

export interface ProjectStockFilter extends PageFilter {
  projectId?: number;
  materialCode?: string;
}

/** WarehouseStockDto list (ADM-009): what each warehouse holds, by warehouse then material. */
export async function listWarehouseStock(db: Database, filter: WarehouseStockFilter) {
  const where = and(
    filter.warehouseId ? eq(warehouseMaterial.Warehouse_id, filter.warehouseId) : undefined,
    filter.materialCode ? eq(warehouseMaterial.Material_code, filter.materialCode) : undefined,
  );
  const [total, rows] = await Promise.all([
    countRows(db, warehouseMaterial, where),
    db
      .select()
      .from(warehouseMaterial)
      .where(where)
      .orderBy(warehouseMaterial.Warehouse_id, warehouseMaterial.Material_code)
      .limit(filter.pageSize)
      .offset(offsetOf(filter)),
  ]);
  const items = rows.map((row) => ({
    warehouseId: row.Warehouse_id,
    materialCode: row.Material_code,
    availableQuantity: toNumber(row.Available_Quantity),
  }));
  return toPage(items, total, filter);
}

/** Administrators see all project stock; Engineers the projects they lead; Clients their own projects. */
function projectStockScope(db: Database, viewer: AuthState): SQL | undefined {
  switch (viewer.role) {
    case "Administrator":
      return undefined;
    case "Engineer":
      return inArray(projectStock.Project_ID, ledProjectIds(db, viewer.userId));
    case "Client":
      return inArray(projectStock.Project_ID, clientProjectIds(db, viewer.userId));
    default:
      return sql`false`;
  }
}

/** A NUMERIC(18,3) string in thousandths, so differences carry no float error. */
const thousandths = (value: string) => Math.round(Number(value) * 1000);

/** ProjectStockDto (ENG-008). `remainingQuantity` (allocated − consumed) is the surplus a project could hand back; the schema stores no reserved or surplus column. */
function toStockDto(row: typeof projectStock.$inferSelect) {
  return {
    projectId: row.Project_ID,
    materialCode: row.Material_code,
    allocatedQuantity: toNumber(row.Allocated_Quantity),
    consumedQuantity: toNumber(row.Consumed_Quantity),
    remainingQuantity: (thousandths(row.Allocated_Quantity) - thousandths(row.Consumed_Quantity)) / 1000,
  };
}

/** ProjectStockDto list (ENG-008), scoped to the viewer. */
export async function listProjectStock(db: Database, filter: ProjectStockFilter, viewer: AuthState) {
  const where = and(
    projectStockScope(db, viewer),
    filter.projectId ? eq(projectStock.Project_ID, filter.projectId) : undefined,
    filter.materialCode ? eq(projectStock.Material_code, filter.materialCode) : undefined,
  );
  const [total, rows] = await Promise.all([
    countRows(db, projectStock, where),
    db
      .select()
      .from(projectStock)
      .where(where)
      .orderBy(projectStock.Project_ID, projectStock.Material_code)
      .limit(filter.pageSize)
      .offset(offsetOf(filter)),
  ]);
  return toPage(rows.map(toStockDto), total, filter);
}

/**
 * ENG-009 (BD-04): sets how much of a material a project has used. The project's leader engineer
 * or a material-handling Administrator may, on an In progress project. Consumed can never exceed
 * allocated (409 CONSUMPTION_EXCEEDS_ALLOCATED); the engineer's log only grows (an Administrator
 * may also correct it downwards). The project is share-locked and the stock row locked while the
 * balance is checked and saved, so two logs at once cannot overspend it.
 */
export async function logConsumption(db: Database, actor: AuthState, projectId: number, materialCode: string, consumedQuantity: number) {
  return db.transaction(async (tx) => {
    const found = await lockProjectShared(tx, projectId);
    const isAdmin = actor.role === "Administrator";
    if (!isAdmin && !(actor.role === "Engineer" && actor.userId === found.Leader_eng_id)) {
      throw new ForbiddenError("Only the project's leader engineer or an administrator can log consumption.", "NOT_PROJECT_LEADER");
    }
    assertProjectInProgress(found.Pstatus);

    const [stock] = await tx
      .select()
      .from(projectStock)
      .where(and(eq(projectStock.Project_ID, projectId), eq(projectStock.Material_code, materialCode)))
      .for("update");
    if (!stock) throw new NotFoundError("This material is not allocated to the project.", "STOCK_NOT_FOUND");

    const next = Math.round(consumedQuantity * 1000);
    if (next > thousandths(stock.Allocated_Quantity)) {
      throw new ConflictError(`Consumed cannot exceed the allocated ${toNumber(stock.Allocated_Quantity)}.`, "CONSUMPTION_EXCEEDS_ALLOCATED");
    }
    if (!isAdmin && next < thousandths(stock.Consumed_Quantity)) {
      throw new ConflictError(`Consumption already logged is ${toNumber(stock.Consumed_Quantity)}; it cannot be lowered.`, "CONSUMPTION_CANNOT_DECREASE");
    }
    const [updated] = await tx
      .update(projectStock)
      .set({ Consumed_Quantity: (next / 1000).toFixed(3) })
      .where(and(eq(projectStock.Project_ID, projectId), eq(projectStock.Material_code, materialCode)))
      .returning();
    return toStockDto(updated!);
  });
}
