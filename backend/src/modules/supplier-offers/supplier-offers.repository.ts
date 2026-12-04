import { and, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import { companyMaterialRequest, offerContainsMaterial, supplierOffer } from "../../db/index.js";
import type { AuthState } from "../../middleware/authenticate.js";
import { ConflictError, NotFoundError } from "../../shared/errors/app-error.js";
import { localIsoDate } from "../../shared/utils/dates.js";
import { countRows, offsetOf, toPage, type PageFilter } from "../../shared/http/pagination.js";
import { groupBy, toIso, toNumber } from "../../shared/utils/dto.js";

export interface SupplierOfferListFilter extends PageFilter {
  companyMaterialRequestId?: number;
  supplierId?: number;
  status?: string;
}

type OfferLine = typeof offerContainsMaterial.$inferSelect;

/** SupplierOfferDto (SUP-002). Each line carries the offered quantity and unit price. */
function toOfferDto(row: typeof supplierOffer.$inferSelect, lines: OfferLine[]) {
  return {
    id: row.SO_ID,
    submissionDate: toIso(row.SOsubmission_date),
    status: row.SOstatus,
    validityDays: row.SOvalidity_days,
    supplierId: row.Supplier_id,
    companyMaterialRequestId: row.Company_material_request_id,
    items: lines.map((line) => ({ materialCode: line.Material_code, qty: toNumber(line.Qty), unitPrice: toNumber(line.Unit_Price) })),
  };
}

/** Administrators see every offer, Suppliers only their own, anyone else none. */
function offerScope(viewer: AuthState): SQL | undefined {
  switch (viewer.role) {
    case "Administrator":
      return undefined;
    case "Supplier":
      return eq(supplierOffer.Supplier_id, viewer.userId);
    default:
      return sql`false`;
  }
}

/** Offers, newest first, each with its material lines (one extra query for the page). */
export async function listSupplierOffers(db: Database, filter: SupplierOfferListFilter, viewer: AuthState) {
  const where = and(
    offerScope(viewer),
    filter.companyMaterialRequestId ? eq(supplierOffer.Company_material_request_id, filter.companyMaterialRequestId) : undefined,
    filter.supplierId ? eq(supplierOffer.Supplier_id, filter.supplierId) : undefined,
    filter.status ? eq(supplierOffer.SOstatus, filter.status) : undefined,
  );
  const [total, rows] = await Promise.all([
    countRows(db, supplierOffer, where),
    db
      .select()
      .from(supplierOffer)
      .where(where)
      .orderBy(desc(supplierOffer.SOsubmission_date), desc(supplierOffer.SO_ID))
      .limit(filter.pageSize)
      .offset(offsetOf(filter)),
  ]);

  const lines = rows.length
    ? await db
        .select()
        .from(offerContainsMaterial)
        .where(inArray(offerContainsMaterial.Supplier_offer_id, rows.map((r) => r.SO_ID)))
        .orderBy(offerContainsMaterial.Material_code)
    : [];
  const linesByOffer = groupBy(lines, (line) => line.Supplier_offer_id);

  return toPage(rows.map((row) => toOfferDto(row, linesByOffer.get(row.SO_ID) ?? [])), total, filter);
}

export const OFFER_DECISIONS = ["Accepted", "Rejected"] as const;
export type OfferDecision = (typeof OFFER_DECISIONS)[number];

/**
 * ADM-013 (BD-16 default): decides a Submitted offer while its request is Open. Accepting it is
 * allowed up to the request's closing date; it rejects the request's other Submitted offers and
 * marks the request Awarded. The request row is locked, so two decisions on it run one at a time.
 */
export async function decideSupplierOffer(db: Database, soId: number, decision: OfferDecision) {
  return db.transaction(async (tx) => {
    const [offer] = await tx.select().from(supplierOffer).where(eq(supplierOffer.SO_ID, soId)).limit(1);
    if (!offer) throw new NotFoundError("No supplier offer exists with that ID.", "OFFER_NOT_FOUND");

    const [request] = await tx
      .select({ status: companyMaterialRequest.CMR_status, closingDate: companyMaterialRequest.CMRclosing_date })
      .from(companyMaterialRequest)
      .where(eq(companyMaterialRequest.CMR_ID, offer.Company_material_request_id))
      .for("update");
    // Read the offer again under the request lock: another decision may have changed it meanwhile.
    const [current] = await tx.select({ status: supplierOffer.SOstatus }).from(supplierOffer).where(eq(supplierOffer.SO_ID, soId));
    if (current!.status !== "Submitted") {
      throw new ConflictError(`Only Submitted offers can be decided; this one is ${current!.status}.`, "OFFER_ALREADY_DECIDED");
    }
    if (request!.status !== "Open") {
      throw new ConflictError(`The material request is ${request!.status}, so its offers can no longer be decided.`, "REQUEST_NOT_OPEN");
    }

    if (decision === "Accepted") {
      if (request!.closingDate && localIsoDate() > request!.closingDate) {
        throw new ConflictError("The material request closed on " + request!.closingDate + "; offers can no longer be accepted.", "REQUEST_CLOSED");
      }
      await tx
        .update(supplierOffer)
        .set({ SOstatus: "Rejected" })
        .where(and(eq(supplierOffer.Company_material_request_id, offer.Company_material_request_id), eq(supplierOffer.SOstatus, "Submitted")));
      await tx.update(companyMaterialRequest).set({ CMR_status: "Awarded" }).where(eq(companyMaterialRequest.CMR_ID, offer.Company_material_request_id));
    }
    const [updated] = await tx.update(supplierOffer).set({ SOstatus: decision }).where(eq(supplierOffer.SO_ID, soId)).returning();
    const lines = await tx.select().from(offerContainsMaterial).where(eq(offerContainsMaterial.Supplier_offer_id, soId)).orderBy(offerContainsMaterial.Material_code);
    return toOfferDto(updated!, lines);
  });
}
