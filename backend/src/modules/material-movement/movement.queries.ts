import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import {
  materialTransfer,
  project,
  projectMaterialRequest,
  projectMaterialRequestsMaterial,
  projectStock,
  transferredMaterials,
  transferringDetails,
  warehouse,
  warehouseMaterial,
} from "../../db/index.js";
import { localIsoDate } from "../../shared/utils/dates.js";
import { toQty, type InboundLine, type Priority, type Qty, type RejectedDecisions, type RequestStatus } from "./allocation.js";

// Set-based reads for the movement planner. Each takes the database or a transaction handle and
// returns plain rows in integer thousandths; no rule lives here.

/** The database or a transaction on it (both read the same way). */
export type Reader = Pick<Database, "select" | "selectDistinctOn">;

/**
 * MTdate as the server's local calendar day, comparable with PMRdate (also written with localIsoDate).
 * Drizzle stores the instant as UTC wall-clock time (BD-11), so `MTdate::date` in SQL would be the UTC
 * day and, near local midnight, a fresh transfer would look older than the request it serves.
 */
const transferDay = (date: Date) => localIsoDate(date);

export interface OpenRequestLine {
  pmrId: number;
  projectId: number;
  projectStatus: string;
  status: RequestStatus;
  priority: Priority;
  neededBy: string;
  requestedOn: string;
  code: string;
  requested: Qty;
}

/** Lines of every non-Rejected request, with the status of their project (optionally for some projects). */
export async function loadRequestLines(db: Reader, projectIds?: readonly number[]): Promise<OpenRequestLine[]> {
  const rows = await db
    .select({
      pmrId: projectMaterialRequest.PMR_ID,
      projectId: projectMaterialRequest.Project_ID,
      projectStatus: project.Pstatus,
      status: projectMaterialRequest.PMRstatus,
      priority: projectMaterialRequest.PMRpriority,
      neededBy: projectMaterialRequest.PMRneeded_by_date,
      requestedOn: projectMaterialRequest.PMRdate,
      code: projectMaterialRequestsMaterial.Material_code,
      quantity: projectMaterialRequestsMaterial.Quantity,
    })
    .from(projectMaterialRequestsMaterial)
    .innerJoin(projectMaterialRequest, eq(projectMaterialRequest.PMR_ID, projectMaterialRequestsMaterial.Project_material_request_id))
    .innerJoin(project, eq(project.P_ID, projectMaterialRequest.Project_ID))
    .where(and(sql`${projectMaterialRequest.PMRstatus} <> 'Rejected'`, projectIds ? inArray(projectMaterialRequest.Project_ID, [...projectIds]) : undefined));
  return rows.map(({ quantity, status, priority, ...row }) => ({ ...row, status: status as RequestStatus, priority: priority as Priority, requested: toQty(quantity) }));
}

/** Transfer lines that reached a project, Approved or Completed (optionally for some projects). */
export async function loadInboundLines(db: Reader, projectIds?: readonly number[]): Promise<InboundLine[]> {
  const rows = await db
    .select({
      projectId: transferringDetails.Destination_project,
      code: transferredMaterials.Material_code,
      quantity: transferredMaterials.Quantity,
      date: materialTransfer.MTdate,
      status: materialTransfer.MTstatus,
    })
    .from(transferredMaterials)
    .innerJoin(materialTransfer, eq(materialTransfer.MT_ID, transferredMaterials.Material_transfer_ID))
    .innerJoin(transferringDetails, eq(transferringDetails.Material_transfer_ID, materialTransfer.MT_ID))
    .where(
      and(
        isNotNull(transferringDetails.Destination_project),
        inArray(materialTransfer.MTstatus, ["Approved", "Completed"]),
        projectIds ? inArray(transferringDetails.Destination_project, [...projectIds]) : undefined,
      ),
    );
  return rows.map((row) => ({
    projectId: row.projectId!,
    code: row.code,
    date: transferDay(row.date),
    status: row.status as InboundLine["status"],
    quantity: toQty(row.quantity),
  }));
}

/** What each warehouse holds, per code (optionally for some codes). */
export async function loadWarehouseStock(db: Reader, codes?: readonly string[]) {
  const rows = await db
    .select()
    .from(warehouseMaterial)
    .where(codes ? inArray(warehouseMaterial.Material_code, [...codes]) : undefined);
  return rows.map((r) => ({ warehouseId: r.Warehouse_id, code: r.Material_code, quantity: toQty(r.Available_Quantity) }));
}

/** Quantity on Pending and Approved transfers leaving each warehouse and each project, per code. */
export async function loadCommittedOutbound(db: Reader, codes?: readonly string[]) {
  const rows = await db
    .select({
      type: materialTransfer.MTtype,
      sourceProjectId: transferringDetails.Source_project,
      warehouseId: transferringDetails.Involved_warehouse_id,
      code: transferredMaterials.Material_code,
      quantity: sql<string>`sum(${transferredMaterials.Quantity})`,
    })
    .from(transferredMaterials)
    .innerJoin(materialTransfer, eq(materialTransfer.MT_ID, transferredMaterials.Material_transfer_ID))
    .innerJoin(transferringDetails, eq(transferringDetails.Material_transfer_ID, materialTransfer.MT_ID))
    .where(and(inArray(materialTransfer.MTstatus, ["Pending", "Approved"]), codes ? inArray(transferredMaterials.Material_code, [...codes]) : undefined))
    .groupBy(materialTransfer.MTtype, transferringDetails.Source_project, transferringDetails.Involved_warehouse_id, transferredMaterials.Material_code);
  return {
    fromWarehouses: rows
      .filter((r) => r.type === "Warehouse to Project" && r.warehouseId !== null)
      .map((r) => ({ warehouseId: r.warehouseId!, code: r.code, quantity: toQty(r.quantity) })),
    fromProjects: rows.filter((r) => r.sourceProjectId !== null).map((r) => ({ projectId: r.sourceProjectId!, code: r.code, quantity: toQty(r.quantity) })),
  };
}

/** Allocated − consumed per project and code, for closed projects only or for every project. */
export async function loadProjectRemaining(db: Reader, scope: { completedOnly: boolean; projectId?: number; codes?: readonly string[] }) {
  const rows = await db
    .select({ projectId: projectStock.Project_ID, code: projectStock.Material_code, allocated: projectStock.Allocated_Quantity, consumed: projectStock.Consumed_Quantity })
    .from(projectStock)
    .innerJoin(project, eq(project.P_ID, projectStock.Project_ID))
    .where(
      and(
        scope.completedOnly ? eq(project.Pstatus, "Completed") : undefined,
        scope.projectId !== undefined ? eq(projectStock.Project_ID, scope.projectId) : undefined,
        scope.codes ? inArray(projectStock.Material_code, [...scope.codes]) : undefined,
      ),
    );
  return rows.map((r) => ({ projectId: r.projectId, code: r.code, quantity: toQty(r.allocated) - toQty(r.consumed) }));
}

/** Every Rejected transfer, read as the three kinds of decision the planner respects (§3.4). */
export async function loadRejectedDecisions(db: Reader): Promise<RejectedDecisions> {
  const rows = await db
    .select({
      type: materialTransfer.MTtype,
      sourceProjectId: transferringDetails.Source_project,
      destinationProjectId: transferringDetails.Destination_project,
      warehouseId: transferringDetails.Involved_warehouse_id,
      code: transferredMaterials.Material_code,
      date: materialTransfer.MTdate,
    })
    .from(transferredMaterials)
    .innerJoin(materialTransfer, eq(materialTransfer.MT_ID, transferredMaterials.Material_transfer_ID))
    .innerJoin(transferringDetails, eq(transferringDetails.Material_transfer_ID, materialTransfer.MT_ID))
    .where(eq(materialTransfer.MTstatus, "Rejected"));
  return {
    warehouseToProject: rows
      .filter((r) => r.type === "Warehouse to Project" && r.warehouseId !== null && r.destinationProjectId !== null)
      .map((r) => ({ warehouseId: r.warehouseId!, projectId: r.destinationProjectId!, code: r.code, date: transferDay(r.date) })),
    projectToProject: rows
      .filter((r) => r.type === "Project to Project" && r.sourceProjectId !== null && r.destinationProjectId !== null)
      .map((r) => ({ sourceProjectId: r.sourceProjectId!, destinationProjectId: r.destinationProjectId!, code: r.code })),
    projectToWarehouse: rows.filter((r) => r.type === "Project to Warehouse" && r.sourceProjectId !== null).map((r) => ({ sourceProjectId: r.sourceProjectId!, code: r.code })),
  };
}

/** Every warehouse ID. */
export async function loadWarehouseIds(db: Reader): Promise<number[]> {
  return (await db.select({ id: warehouse.WAR_ID }).from(warehouse).orderBy(warehouse.WAR_ID)).map((r) => r.id);
}

/** The warehouse of the latest Completed Warehouse to Project transfer per destination project and code (§3.3). */
export async function loadLatestSuppliers(db: Reader) {
  const rows = await db
    .selectDistinctOn([transferringDetails.Destination_project, transferredMaterials.Material_code], {
      projectId: transferringDetails.Destination_project,
      code: transferredMaterials.Material_code,
      warehouseId: transferringDetails.Involved_warehouse_id,
    })
    .from(transferredMaterials)
    .innerJoin(materialTransfer, eq(materialTransfer.MT_ID, transferredMaterials.Material_transfer_ID))
    .innerJoin(transferringDetails, eq(transferringDetails.Material_transfer_ID, materialTransfer.MT_ID))
    .where(and(eq(materialTransfer.MTstatus, "Completed"), eq(materialTransfer.MTtype, "Warehouse to Project"), isNotNull(transferringDetails.Destination_project), isNotNull(transferringDetails.Involved_warehouse_id)))
    .orderBy(transferringDetails.Destination_project, transferredMaterials.Material_code, desc(materialTransfer.MTdate), desc(materialTransfer.MT_ID));
  return rows.map((r) => ({ projectId: r.projectId!, code: r.code, warehouseId: r.warehouseId! }));
}
