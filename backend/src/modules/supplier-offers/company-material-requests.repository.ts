import { and, eq, exists, inArray, or, sql, type SQL } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import type { AuthState } from "../../middleware/authenticate.js";
import { companyMaterialRequest, companyRequestContainsMaterial, material, supplierOffer, warehouse } from "../../db/index.js";
import { NotFoundError } from "../../shared/errors/app-error.js";
import { countRows, offsetOf, toPage, type PageFilter } from "../../shared/http/pagination.js";
import { groupBy, toNumber } from "../../shared/utils/dto.js";

export interface CompanyRequestListFilter extends PageFilter {
  status?: string;
  warehouseId?: number;
}

type LineRow = typeof companyRequestContainsMaterial.$inferSelect;

/** CompanyMaterialRequestDto (SUP-001). Lines carry a target unit price only — no quantity column exists. */
function toCompanyRequestDto(row: typeof companyMaterialRequest.$inferSelect, lines: LineRow[]) {
  return {
    id: row.CMR_ID,
    issueDate: row.CMRissue_date,
    closingDate: row.CMRclosing_date,
    status: row.CMR_status,
    adminId: row.Admin_id,
    warehouseId: row.Warehouse_id,
    items: lines.map((line) => ({ materialCode: line.Material_code, targetUnitPrice: toNumber(line.Target_unit_price) })),
  };
}

/**
 * Which requests the viewer may see: Administrators all; Suppliers Open requests to bid on, plus any
 * request they already made an offer on. Any other role sees none (fail closed).
 */
function requestScope(db: Database, viewer: AuthState): SQL | undefined {
  switch (viewer.role) {
    case "Administrator":
      return undefined;
    case "Supplier": {
      const offeredOn = exists(
        db
          .select({ one: sql`1` })
          .from(supplierOffer)
          .where(
            and(
              eq(supplierOffer.Company_material_request_id, companyMaterialRequest.CMR_ID),
              eq(supplierOffer.Supplier_id, viewer.userId),
            ),
          ),
      );
      return or(eq(companyMaterialRequest.CMR_status, "Open"), offeredOn);
    }
    default:
      return sql`false`;
  }
}

export async function listCompanyMaterialRequests(db: Database, filter: CompanyRequestListFilter, viewer: AuthState) {
  const where = and(
    requestScope(db, viewer),
    filter.status ? eq(companyMaterialRequest.CMR_status, filter.status) : undefined,
    filter.warehouseId ? eq(companyMaterialRequest.Warehouse_id, filter.warehouseId) : undefined,
  );

  const [total, rows] = await Promise.all([
    countRows(db, companyMaterialRequest, where),
    db
      .select()
      .from(companyMaterialRequest)
      .where(where)
      .orderBy(companyMaterialRequest.CMR_ID)
      .limit(filter.pageSize)
      .offset(offsetOf(filter)),
  ]);

  // One query for every line on this page (no N+1).
  const lines = rows.length
    ? await db
        .select()
        .from(companyRequestContainsMaterial)
        .where(inArray(companyRequestContainsMaterial.Company_material_request_id, rows.map((r) => r.CMR_ID)))
        .orderBy(companyRequestContainsMaterial.Material_code)
    : [];
  const linesByRequest = groupBy(lines, (line) => line.Company_material_request_id);

  return toPage(rows.map((row) => toCompanyRequestDto(row, linesByRequest.get(row.CMR_ID) ?? [])), total, filter);
}

export interface NewCompanyRequest {
  adminId: number;
  warehouseId: number;
  issueDate: string;
  closingDate: string | null;
  items: { materialCode: string; targetUnitPrice: number }[];
}

/**
 * ADM-012: opens a company material request for a warehouse. The header and its target-price
 * lines are written in one transaction; the request starts Open.
 */
export async function createCompanyMaterialRequest(db: Database, input: NewCompanyRequest) {
  return db.transaction(async (tx) => {
    const [foundWarehouse] = await tx
      .select({ id: warehouse.WAR_ID })
      .from(warehouse)
      .where(eq(warehouse.WAR_ID, input.warehouseId))
      .limit(1);
    if (!foundWarehouse) throw new NotFoundError("No warehouse exists with that ID.", "WAREHOUSE_NOT_FOUND");

    const codes = input.items.map((item) => item.materialCode);
    const known = await tx.select({ code: material.MAT_code }).from(material).where(inArray(material.MAT_code, codes));
    const unknown = codes.filter((code) => !known.some((m) => m.code === code));
    if (unknown.length) throw new NotFoundError(`Unknown material code ${unknown.join(", ")}.`, "MATERIAL_NOT_FOUND");

    const [created] = await tx
      .insert(companyMaterialRequest)
      .values({
        CMRissue_date: input.issueDate,
        CMRclosing_date: input.closingDate,
        CMR_status: "Open",
        Admin_id: input.adminId,
        Warehouse_id: input.warehouseId,
      })
      .returning();
    const lines = await tx
      .insert(companyRequestContainsMaterial)
      .values(
        input.items.map((item) => ({
          Company_material_request_id: created!.CMR_ID,
          Material_code: item.materialCode,
          Target_unit_price: item.targetUnitPrice.toFixed(2),
        })),
      )
      .returning();
    return toCompanyRequestDto(created!, lines.sort((a, b) => a.Material_code.localeCompare(b.Material_code)));
  });
}
