import { eq, sql } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import { material, warehouse } from "../../db/index.js";
import { countRows, offsetOf, toPage, type PageFilter } from "../../shared/http/pagination.js";
import { toNumber } from "../../shared/utils/dto.js";
import { callProcedure } from "../../shared/utils/procedures.js";

/** MaterialDto list (ADM-008), ordered by code. */
export async function listMaterials(db: Database, filter: PageFilter) {
  const [total, rows] = await Promise.all([
    countRows(db, material, undefined),
    db.select().from(material).orderBy(material.MAT_code).limit(filter.pageSize).offset(offsetOf(filter)),
  ]);
  const items = rows.map((row) => ({ code: row.MAT_code, name: row.MATname, unitOfMeasure: row.MATunit_of_measure }));
  return toPage(items, total, filter);
}

/** WarehouseDto: one Warehouse row as the API shows it. */
function toWarehouseDto(row: typeof warehouse.$inferSelect) {
  return {
    id: row.WAR_ID,
    name: row.WARname,
    address: row.WARaddress,
    capacity: toNumber(row.WARcapacity),
    phone: row.WARphone,
  };
}

/** WarehouseDto list (ADM-007), ordered by ID. */
export async function listWarehouses(db: Database, filter: PageFilter) {
  const [total, rows] = await Promise.all([
    countRows(db, warehouse, undefined),
    db.select().from(warehouse).orderBy(warehouse.WAR_ID).limit(filter.pageSize).offset(offsetOf(filter)),
  ]);
  return toPage(rows.map(toWarehouseDto), total, filter);
}

export interface NewWarehouse {
  name: string;
  address: string;
  /** NUMERIC(18,3), more than 0. */
  capacity: number;
  phone: string | null;
}

/** ADM-019: the Super Admin adds a warehouse. It starts with no stock. */
export async function createWarehouse(db: Database, input: NewWarehouse) {
  const { p_warehouse_id } = await callProcedure<{ p_warehouse_id: number }>(
    db,
    sql`CALL dbo.sp_add_warehouse(${input.name}, ${input.address}, ${input.capacity.toFixed(3)}, ${input.phone}, NULL)`,
  );
  const [created] = await db.select().from(warehouse).where(eq(warehouse.WAR_ID, p_warehouse_id));
  return toWarehouseDto(created!);
}
