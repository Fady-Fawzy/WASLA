import type { Database } from "../../config/database.js";
import { material, warehouse } from "../../db/index.js";
import { countRows, offsetOf, toPage, type PageFilter } from "../../shared/http/pagination.js";
import { toNumber } from "../../shared/utils/dto.js";

/** MaterialDto list (ADM-008), ordered by code. */
export async function listMaterials(db: Database, filter: PageFilter) {
  const [total, rows] = await Promise.all([
    countRows(db, material, undefined),
    db.select().from(material).orderBy(material.MAT_code).limit(filter.pageSize).offset(offsetOf(filter)),
  ]);
  const items = rows.map((row) => ({ code: row.MAT_code, name: row.MATname, unitOfMeasure: row.MATunit_of_measure }));
  return toPage(items, total, filter);
}

/** WarehouseDto list (ADM-007), ordered by ID. */
export async function listWarehouses(db: Database, filter: PageFilter) {
  const [total, rows] = await Promise.all([
    countRows(db, warehouse, undefined),
    db.select().from(warehouse).orderBy(warehouse.WAR_ID).limit(filter.pageSize).offset(offsetOf(filter)),
  ]);
  const items = rows.map((row) => ({
    id: row.WAR_ID,
    name: row.WARname,
    address: row.WARaddress,
    capacity: toNumber(row.WARcapacity),
    phone: row.WARphone,
  }));
  return toPage(items, total, filter);
}
