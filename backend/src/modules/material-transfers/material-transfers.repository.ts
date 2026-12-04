import { and, desc, eq, exists, inArray, or, sql, type SQL } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import { material, materialTransfer, project, projectStock, transferredMaterials, transferringDetails, warehouse, warehouseMaterial } from "../../db/index.js";
import type { AuthState } from "../../middleware/authenticate.js";
import { ConflictError, NotFoundError, ValidationError } from "../../shared/errors/app-error.js";
import { countRows, offsetOf, toPage, type PageFilter } from "../../shared/http/pagination.js";
import { groupBy, toIso, toNumber } from "../../shared/utils/dto.js";
import { ledProjectIds } from "../projects/projects.repository.js";

export interface MaterialTransferFilter extends PageFilter {
  projectId?: number;
  warehouseId?: number;
  status?: string;
}

type Details = typeof transferringDetails.$inferSelect;
type MovedLine = typeof transferredMaterials.$inferSelect;

/** MaterialTransferDto (ENG-012): where the material moves (details) and what moves (items). */
function toTransferDto(row: typeof materialTransfer.$inferSelect, details: Details | undefined, lines: MovedLine[]) {
  return {
    id: row.MT_ID,
    date: toIso(row.MTdate),
    status: row.MTstatus,
    type: row.MTtype,
    adminId: row.Admin_id,
    details: {
      sourceProjectId: details?.Source_project ?? null,
      destinationProjectId: details?.Destination_project ?? null,
      involvedWarehouseId: details?.Involved_warehouse_id ?? null,
    },
    items: lines.map((line) => ({ materialCode: line.Material_code, quantity: toNumber(line.Quantity) })),
  };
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
 * Administrators see every transfer; Engineers (read-only) those leaving or reaching a project they
 * lead. Any other role sees none (fail closed).
 */
function transferScope(db: Database, viewer: AuthState): SQL | undefined {
  switch (viewer.role) {
    case "Administrator":
      return undefined;
    case "Engineer": {
      const led = ledProjectIds(db, viewer.userId);
      return detailsWhere(db, or(inArray(transferringDetails.Source_project, led), inArray(transferringDetails.Destination_project, led)));
    }
    default:
      return sql`false`;
  }
}

/** Transfers, newest first, with their details and lines (two extra queries for the page). */
export async function listMaterialTransfers(db: Database, filter: MaterialTransferFilter, viewer: AuthState) {
  const where = and(
    transferScope(db, viewer),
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

/** Transfer types (BD-02 default): which end is a project and which is a warehouse. */
export const TRANSFER_TYPES = ["Warehouse to Project", "Project to Project", "Project to Warehouse"] as const;
export type TransferType = (typeof TRANSFER_TYPES)[number];

export interface NewTransfer {
  adminId: number;
  type: TransferType;
  sourceProjectId: number | null;
  destinationProjectId: number | null;
  involvedWarehouseId: number | null;
  items: { materialCode: string; quantity: number }[];
}

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** The ends each type needs; anything else must be left empty. */
const TYPE_ENDS: Record<TransferType, { source: boolean; destination: boolean; warehouse: boolean }> = {
  "Warehouse to Project": { source: false, destination: true, warehouse: true },
  "Project to Project": { source: true, destination: true, warehouse: false },
  "Project to Warehouse": { source: true, destination: false, warehouse: true },
};

/** Checks the transfer's ends against its type, then that every project, warehouse and material exists. */
async function assertTransferEnds(tx: Tx, input: NewTransfer) {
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

async function loadTransfer(tx: Tx, mtId: number) {
  const [row] = await tx.select().from(materialTransfer).where(eq(materialTransfer.MT_ID, mtId));
  const [details] = await tx.select().from(transferringDetails).where(eq(transferringDetails.Material_transfer_ID, mtId));
  const lines = await tx.select().from(transferredMaterials).where(eq(transferredMaterials.Material_transfer_ID, mtId)).orderBy(transferredMaterials.Material_code);
  return toTransferDto(row!, details, lines);
}

/** ADM-010 (BD-02 default): records a Pending transfer, its ends and its lines in one transaction. */
export async function createMaterialTransfer(db: Database, input: NewTransfer) {
  return db.transaction(async (tx) => {
    await assertTransferEnds(tx, input);
    const [created] = await tx
      .insert(materialTransfer)
      .values({ MTdate: new Date(), MTstatus: "Pending", MTtype: input.type, Admin_id: input.adminId })
      .returning({ id: materialTransfer.MT_ID });
    const mtId = created!.id;
    await tx.insert(transferringDetails).values({
      Material_transfer_ID: mtId,
      Source_project: input.sourceProjectId,
      Destination_project: input.destinationProjectId,
      Involved_warehouse_id: input.involvedWarehouseId,
    });
    await tx.insert(transferredMaterials).values(
      input.items.map((line) => ({ Material_transfer_ID: mtId, Material_code: line.materialCode, Quantity: line.quantity.toFixed(3) })),
    );
    return loadTransfer(tx, mtId);
  });
}

export const TRANSFER_STATUS_CHANGES = ["Approved", "Rejected", "Completed"] as const;
export type TransferStatusChange = (typeof TRANSFER_STATUS_CHANGES)[number];

/** The status a transfer must have for each change (BD-03 default). */
const FROM_STATUS: Record<TransferStatusChange, string> = { Approved: "Pending", Rejected: "Pending", Completed: "Approved" };

/** Takes `quantity` out of the source; refuses when the source does not hold that much. */
async function takeFromSource(tx: Tx, details: typeof transferringDetails.$inferSelect, code: string, quantity: string) {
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
async function addToDestination(tx: Tx, details: typeof transferringDetails.$inferSelect, code: string, quantity: string) {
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
 * exactly once; if any line is short, nothing moves and the transfer stays Approved.
 */
export async function changeTransferStatus(db: Database, mtId: number, status: TransferStatusChange) {
  return db.transaction(async (tx) => {
    const [current] = await tx.select({ status: materialTransfer.MTstatus }).from(materialTransfer).where(eq(materialTransfer.MT_ID, mtId)).for("update");
    if (!current) throw new NotFoundError("No material transfer exists with that ID.", "TRANSFER_NOT_FOUND");
    if (current.status !== FROM_STATUS[status]) {
      throw new ConflictError(`A ${current.status} transfer cannot become ${status}.`, "TRANSFER_STATUS_CONFLICT");
    }

    if (status === "Completed") {
      const [details] = await tx.select().from(transferringDetails).where(eq(transferringDetails.Material_transfer_ID, mtId));
      if (!details) throw new ConflictError("This transfer has no source or destination recorded.", "TRANSFER_INCOMPLETE");
      const lines = await tx.select().from(transferredMaterials).where(eq(transferredMaterials.Material_transfer_ID, mtId));
      for (const line of lines) {
        await takeFromSource(tx, details, line.Material_code, line.Quantity);
        await addToDestination(tx, details, line.Material_code, line.Quantity);
      }
    }
    await tx.update(materialTransfer).set({ MTstatus: status }).where(eq(materialTransfer.MT_ID, mtId));
    return loadTransfer(tx, mtId);
  });
}
