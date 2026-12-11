import { eq } from "drizzle-orm";
import type { DbTx } from "../../config/database.js";
import { materialTransfer, transferredMaterials, transferringDetails } from "../../db/index.js";
import { toIso, toNumber } from "../../shared/utils/dto.js";

// The rows of one transfer, shared by the manual transfers and the automatic movement decisions.

/** Transfer types (BD-02 default): which end is a project and which is a warehouse. */
export const TRANSFER_TYPES = ["Warehouse to Project", "Project to Project", "Project to Warehouse"] as const;
export type TransferType = (typeof TRANSFER_TYPES)[number];

/** The ends each type needs; anything else must be left empty. */
export const TYPE_ENDS: Record<TransferType, { source: boolean; destination: boolean; warehouse: boolean }> = {
  "Warehouse to Project": { source: false, destination: true, warehouse: true },
  "Project to Project": { source: true, destination: true, warehouse: false },
  "Project to Warehouse": { source: true, destination: false, warehouse: true },
};

export interface NewTransfer {
  adminId: number;
  type: TransferType;
  sourceProjectId: number | null;
  destinationProjectId: number | null;
  involvedWarehouseId: number | null;
  items: { materialCode: string; quantity: number }[];
}

type Details = typeof transferringDetails.$inferSelect;
type MovedLine = typeof transferredMaterials.$inferSelect;

/** MaterialTransferDto (ENG-012): where the material moves (details) and what moves (items). */
export function toTransferDto(row: typeof materialTransfer.$inferSelect, details: Details | undefined, lines: MovedLine[]) {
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

export async function loadTransfer(tx: DbTx, mtId: number) {
  const [row] = await tx.select().from(materialTransfer).where(eq(materialTransfer.MT_ID, mtId));
  const [details] = await tx.select().from(transferringDetails).where(eq(transferringDetails.Material_transfer_ID, mtId));
  const lines = await tx.select().from(transferredMaterials).where(eq(transferredMaterials.Material_transfer_ID, mtId)).orderBy(transferredMaterials.Material_code);
  return toTransferDto(row!, details, lines);
}

/** Writes a transfer, its ends and its lines (the caller's transaction) and returns its DTO. */
export async function insertTransfer(tx: DbTx, input: NewTransfer, status: "Pending" | "Approved" | "Rejected") {
  const [created] = await tx
    .insert(materialTransfer)
    .values({ MTdate: new Date(), MTstatus: status, MTtype: input.type, Admin_id: input.adminId })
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
}
