import { and, desc, eq, exists, inArray, or, sql, type SQL } from "drizzle-orm";
import type { Database, DbTx } from "../../config/database.js";
import { material, materialTransfer, project, projectStock, transferredMaterials, transferringDetails, warehouse, warehouseMaterial } from "../../db/index.js";
import { ConflictError, NotFoundError, ValidationError } from "../../shared/errors/app-error.js";
import { countRows, offsetOf, toPage, type PageFilter } from "../../shared/http/pagination.js";
import { groupBy } from "../../shared/utils/dto.js";
import { assertSourceCanGive, lockMaterialCodes, refreshProjectRequests } from "../material-movement/movement.service.js";
import { lockProjectShared } from "../projects/projects.repository.js";
import { TYPE_ENDS, insertTransfer, loadTransfer, toTransferDto, type NewTransfer } from "./transfer-records.js";

export interface MaterialTransferFilter extends PageFilter {
  projectId?: number;
  warehouseId?: number;
  status?: string;
}

/** Transfers whose details match `condition`. */
const detailsWhere = (db: Database, condition: SQL | undefined) =>
  exists(
    db
      .select({ one: sql`1` })
      .from(transferringDetails)
      .where(and(eq(transferringDetails.Material_transfer_ID, materialTransfer.MT_ID), condition)),
  );

/**
 * Transfers, newest first, with their details and lines (two extra queries for the page). The route
 * lets only Administrators in (D5: engineers see request progress, not transfers).
 */
export async function listMaterialTransfers(db: Database, filter: MaterialTransferFilter) {
  const where = and(
    filter.status ? eq(materialTransfer.MTstatus, filter.status) : undefined,
    filter.projectId
      ? detailsWhere(db, or(eq(transferringDetails.Source_project, filter.projectId), eq(transferringDetails.Destination_project, filter.projectId)))
      : undefined,
    filter.warehouseId ? detailsWhere(db, eq(transferringDetails.Involved_warehouse_id, filter.warehouseId)) : undefined,
  );
  const [total, rows] = await Promise.all([
    countRows(db, materialTransfer, where),
    db
      .select()
      .from(materialTransfer)
      .where(where)
      .orderBy(desc(materialTransfer.MTdate), desc(materialTransfer.MT_ID))
      .limit(filter.pageSize)
      .offset(offsetOf(filter)),
  ]);

  const ids = rows.map((r) => r.MT_ID);
  const [details, lines] = ids.length
    ? await Promise.all([
        db.select().from(transferringDetails).where(inArray(transferringDetails.Material_transfer_ID, ids)),
        db
          .select()
          .from(transferredMaterials)
          .where(inArray(transferredMaterials.Material_transfer_ID, ids))
          .orderBy(transferredMaterials.Material_code),
      ])
    : [[], []];
  const detailsById = new Map(details.map((d) => [d.Material_transfer_ID, d]));
  const linesById = groupBy(lines, (line) => line.Material_transfer_ID);

  const items = rows.map((row) => toTransferDto(row, detailsById.get(row.MT_ID), linesById.get(row.MT_ID) ?? []));
  return toPage(items, total, filter);
}

/** Checks the transfer's ends against its type, then that every project, warehouse and material exists. */
async function assertTransferEnds(tx: DbTx, input: NewTransfer) {
  const ends = TYPE_ENDS[input.type];
  const problems: Record<string, string[]> = {};
  const check = (field: keyof NewTransfer, needed: boolean, label: string) => {
    const given = input[field] != null;
    if (needed && !given) problems[field] = [`A ${input.type} transfer needs a ${label}.`];
    if (!needed && given) problems[field] = [`A ${input.type} transfer has no ${label}.`];
  };
  check("sourceProjectId", ends.source, "source project");
  check("destinationProjectId", ends.destination, "destination project");
  check("involvedWarehouseId", ends.warehouse, "warehouse");
  if (input.sourceProjectId != null && input.sourceProjectId === input.destinationProjectId) {
    problems.destinationProjectId = ["The source and destination projects must differ."];
  }
  if (Object.keys(problems).length) throw new ValidationError(problems);

  const projectIds = [input.sourceProjectId, input.destinationProjectId].filter((id): id is number => id != null);
  const foundProjects = projectIds.length ? await tx.select({ id: project.P_ID }).from(project).where(inArray(project.P_ID, projectIds)) : [];
  if (foundProjects.length !== new Set(projectIds).size) throw new NotFoundError("A project in this transfer does not exist.", "PROJECT_NOT_FOUND");
  if (input.involvedWarehouseId != null) {
    const [found] = await tx.select({ id: warehouse.WAR_ID }).from(warehouse).where(eq(warehouse.WAR_ID, input.involvedWarehouseId));
    if (!found) throw new NotFoundError("No warehouse exists with that ID.", "WAREHOUSE_NOT_FOUND");
  }
  const codes = input.items.map((i) => i.materialCode);
  const foundCodes = await tx.select({ code: material.MAT_code }).from(material).where(inArray(material.MAT_code, codes));
  if (foundCodes.length !== codes.length) {
    const known = new Set(foundCodes.map((m) => m.code));
    throw new NotFoundError(`Unknown material: ${codes.filter((c) => !known.has(c)).join(", ")}.`, "MATERIAL_NOT_FOUND");
  }
}

/**
 * ADM-010 (BD-02 default): records a Pending transfer, its ends and its lines in one transaction.
 * The material locks are taken first, so what the source can still give is checked against every
 * other transfer being recorded at the same time (409 INSUFFICIENT_STOCK).
 */
export async function createMaterialTransfer(db: Database, input: NewTransfer) {
  return db.transaction(async (tx) => {
    await lockMaterialCodes(tx, input.items.map((i) => i.materialCode));
    await assertTransferEnds(tx, input);
    await assertSourceCanGive(tx, { warehouseId: input.involvedWarehouseId, projectId: input.sourceProjectId }, input.items);
    return insertTransfer(tx, input, "Pending");
  });
}

export const TRANSFER_STATUS_CHANGES = ["Approved", "Rejected", "Completed"] as const;
export type TransferStatusChange = (typeof TRANSFER_STATUS_CHANGES)[number];

/** The status a transfer must have for each change (BD-03 default). */
const FROM_STATUS: Record<TransferStatusChange, string> = { Approved: "Pending", Rejected: "Pending", Completed: "Approved" };

/** Takes `quantity` out of the source; refuses when the source does not hold that much. */
async function takeFromSource(tx: DbTx, details: typeof transferringDetails.$inferSelect, code: string, quantity: string) {
  if (details.Source_project != null) {
    // Allocated stock not yet consumed is what a project can give away.
    const [taken] = await tx
      .update(projectStock)
      .set({ Allocated_Quantity: sql`${projectStock.Allocated_Quantity} - ${quantity}` })
      .where(
        and(
          eq(projectStock.Project_ID, details.Source_project),
          eq(projectStock.Material_code, code),
          sql`${projectStock.Allocated_Quantity} - ${projectStock.Consumed_Quantity} >= ${quantity}`,
        ),
      )
      .returning({ code: projectStock.Material_code });
    if (!taken) throw new ConflictError(`The source project does not hold ${quantity} of ${code} unconsumed.`, "INSUFFICIENT_STOCK");
  } else {
    const [taken] = await tx
      .update(warehouseMaterial)
      .set({ Available_Quantity: sql`${warehouseMaterial.Available_Quantity} - ${quantity}` })
      .where(
        and(
          eq(warehouseMaterial.Warehouse_id, details.Involved_warehouse_id!),
          eq(warehouseMaterial.Material_code, code),
          sql`${warehouseMaterial.Available_Quantity} >= ${quantity}`,
        ),
      )
      .returning({ code: warehouseMaterial.Material_code });
    if (!taken) throw new ConflictError(`The warehouse does not hold ${quantity} of ${code}.`, "INSUFFICIENT_STOCK");
  }
}

/** Adds `quantity` to the destination, creating its stock row when it has none. */
async function addToDestination(tx: DbTx, details: typeof transferringDetails.$inferSelect, code: string, quantity: string) {
  if (details.Destination_project != null) {
    await tx
      .insert(projectStock)
      .values({ Project_ID: details.Destination_project, Material_code: code, Allocated_Quantity: quantity, Consumed_Quantity: "0" })
      .onConflictDoUpdate({
        target: [projectStock.Project_ID, projectStock.Material_code],
        set: { Allocated_Quantity: sql`${projectStock.Allocated_Quantity} + ${quantity}` },
      });
  } else {
    await tx
      .insert(warehouseMaterial)
      .values({ Warehouse_id: details.Involved_warehouse_id!, Material_code: code, Available_Quantity: quantity })
      .onConflictDoUpdate({
        target: [warehouseMaterial.Warehouse_id, warehouseMaterial.Material_code],
        set: { Available_Quantity: sql`${warehouseMaterial.Available_Quantity} + ${quantity}` },
      });
  }
}

/**
 * ADM-011 (BD-03 default): Pending → Approved or Rejected, then Approved → Completed. Completing
 * moves every line from the source to the destination in the same transaction, so the stock moves
 * exactly once; if any line is short, nothing moves and the transfer stays Approved. Approving and
 * completing need the destination project In progress (409 TRANSFER_DESTINATION_INACTIVE), and
 * refresh that project's requests afterwards.
 */
export async function changeTransferStatus(db: Database, mtId: number, status: TransferStatusChange) {
  return db.transaction(async (tx) => {
    const [current] = await tx.select({ status: materialTransfer.MTstatus }).from(materialTransfer).where(eq(materialTransfer.MT_ID, mtId)).for("update");
    if (!current) throw new NotFoundError("No material transfer exists with that ID.", "TRANSFER_NOT_FOUND");
    if (current.status !== FROM_STATUS[status]) {
      throw new ConflictError(`A ${current.status} transfer cannot become ${status}.`, "TRANSFER_STATUS_CONFLICT");
    }

    const [details] = await tx.select().from(transferringDetails).where(eq(transferringDetails.Material_transfer_ID, mtId));
    const destination = details?.Destination_project ?? null;
    if (status !== "Rejected" && destination !== null) {
      const found = await lockProjectShared(tx, destination);
      if (found.Pstatus !== "In progress") {
        throw new ConflictError(`The destination project is ${found.Pstatus}; only an In progress project can receive material.`, "TRANSFER_DESTINATION_INACTIVE");
      }
    }
    if (status === "Completed") {
      if (!details) throw new ConflictError("This transfer has no source or destination recorded.", "TRANSFER_INCOMPLETE");
      const lines = await tx.select().from(transferredMaterials).where(eq(transferredMaterials.Material_transfer_ID, mtId));
      for (const line of lines) {
        await takeFromSource(tx, details, line.Material_code, line.Quantity);
        await addToDestination(tx, details, line.Material_code, line.Quantity);
      }
    }
    await tx.update(materialTransfer).set({ MTstatus: status }).where(eq(materialTransfer.MT_ID, mtId));
    if (status !== "Rejected" && destination !== null) await refreshProjectRequests(tx, [destination]);
    return loadTransfer(tx, mtId);
  });
}
