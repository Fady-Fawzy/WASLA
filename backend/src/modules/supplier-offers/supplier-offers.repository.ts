import { and, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { Database, DbTx } from "../../config/database.js";
import { administrator, companyMaterialRequest, companyRequestContainsMaterial, offerContainsMaterial, supplierOffer, userAccount, warehouseMaterial } from "../../db/index.js";
import { ADMIN_TITLES, type AuthState } from "../../middleware/authenticate.js";
import { ORDER_STATUS_STEPS, type OrderStatusStep } from "../../shared/constants/domain.js";
import { ConflictError, NotFoundError, ValidationError } from "../../shared/errors/app-error.js";
import { localIsoDate } from "../../shared/utils/dates.js";
import { countRows, offsetOf, toPage, type PageFilter } from "../../shared/http/pagination.js";
import { groupBy, toIso, toNumber } from "../../shared/utils/dto.js";
import { createMessages } from "../messages/messages.repository.js";

export interface SupplierOfferListFilter extends PageFilter {
  companyMaterialRequestId?: number;
  supplierId?: number;
  status?: string;
}

type OfferLine = typeof offerContainsMaterial.$inferSelect;

/** SupplierOfferDto (SUP-002). Each line carries the offered quantity and unit price; `totalValue` is their sum. */
function toOfferDto(row: typeof supplierOffer.$inferSelect, lines: OfferLine[]) {
  // Cents-exact: every line is NUMERIC(18,3) x NUMERIC(18,2), summed and rounded once.
  const totalValue = Math.round(lines.reduce((sum, line) => sum + toNumber(line.Qty) * toNumber(line.Unit_Price), 0) * 100) / 100;
  return {
    id: row.SO_ID,
    submissionDate: toIso(row.SOsubmission_date),
    status: row.SOstatus,
    validityDays: row.SOvalidity_days,
    supplierId: row.Supplier_id,
    companyMaterialRequestId: row.Company_material_request_id,
    items: lines.map((line) => ({ materialCode: line.Material_code, qty: toNumber(line.Qty), unitPrice: toNumber(line.Unit_Price) })),
    totalValue,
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

export interface OfferLineInput {
  materialCode: string;
  qty: number;
  unitPrice: number;
}

const offerLines = (db: Database | DbTx, soId: number) =>
  db.select().from(offerContainsMaterial).where(eq(offerContainsMaterial.Supplier_offer_id, soId)).orderBy(offerContainsMaterial.Material_code);

/** Every offered material must be a line of the request being bid on. */
async function assertLinesBelongToRequest(tx: DbTx, requestId: number, items: OfferLineInput[]) {
  const wanted = await tx
    .select({ code: companyRequestContainsMaterial.Material_code })
    .from(companyRequestContainsMaterial)
    .where(eq(companyRequestContainsMaterial.Company_material_request_id, requestId));
  const allowed = new Set(wanted.map((row) => row.code));
  const errors: Record<string, string[]> = {};
  items.forEach((item, index) => {
    if (!allowed.has(item.materialCode)) errors[`items.${index}.materialCode`] = [`${item.materialCode} is not one of the materials this request asks for.`];
  });
  if (Object.keys(errors).length) throw new ValidationError(errors);
}

/** The request must be Open and not past its closing date; both are checked under the caller's lock on the request row. */
function assertRequestAcceptsOffers(request: { status: string; closingDate: string | null }) {
  if (request.status !== "Open") {
    throw new ConflictError(`The material request is ${request.status}, so its offers can no longer be changed.`, "REQUEST_NOT_OPEN");
  }
  if (request.closingDate && localIsoDate() > request.closingDate) {
    throw new ConflictError(`The material request closed on ${request.closingDate}.`, "REQUEST_CLOSED");
  }
}

const lockRequest = async (tx: DbTx, requestId: number) => {
  const [request] = await tx
    .select({ status: companyMaterialRequest.CMR_status, closingDate: companyMaterialRequest.CMRclosing_date })
    .from(companyMaterialRequest)
    .where(eq(companyMaterialRequest.CMR_ID, requestId))
    .for("update");
  return request;
};

const toLineRows = (soId: number, items: OfferLineInput[]) =>
  items.map((item) => ({ Supplier_offer_id: soId, Material_code: item.materialCode, Qty: item.qty.toFixed(3), Unit_Price: item.unitPrice.toFixed(2) }));

export interface NewSupplierOffer {
  companyMaterialRequestId: number;
  validityDays: number;
  items: OfferLineInput[];
}

/**
 * SUP-003: the signed-in supplier submits an offer on an Open request that has not passed its
 * closing date. The offer starts Submitted and is stamped now. A supplier has one active offer per
 * request: with a Submitted one already there they must edit it (withdrawn or rejected offers do not
 * block a new one). The request row is locked, so a double submit or a decision racing the submit
 * cannot slip an offer onto a request that has just been awarded.
 */
export async function createSupplierOffer(db: Database, supplierId: number, input: NewSupplierOffer) {
  return db.transaction(async (tx) => {
    const request = await lockRequest(tx, input.companyMaterialRequestId);
    if (!request) throw new NotFoundError("No material request exists with that ID.", "REQUEST_NOT_FOUND");
    assertRequestAcceptsOffers(request);
    const [existing] = await tx
      .select({ id: supplierOffer.SO_ID })
      .from(supplierOffer)
      .where(
        and(
          eq(supplierOffer.Company_material_request_id, input.companyMaterialRequestId),
          eq(supplierOffer.Supplier_id, supplierId),
          eq(supplierOffer.SOstatus, "Submitted"),
        ),
      )
      .limit(1);
    if (existing) {
      throw new ConflictError("You already have a submitted offer on this request. Edit or withdraw it instead.", "OFFER_ALREADY_SUBMITTED");
    }
    await assertLinesBelongToRequest(tx, input.companyMaterialRequestId, input.items);

    const [created] = await tx
      .insert(supplierOffer)
      .values({
        SOsubmission_date: new Date(),
        SOstatus: "Submitted",
        SOvalidity_days: input.validityDays,
        Supplier_id: supplierId,
        Company_material_request_id: input.companyMaterialRequestId,
      })
      .returning();
    const lines = await tx.insert(offerContainsMaterial).values(toLineRows(created!.SO_ID, input.items)).returning();
    return toOfferDto(created!, lines.sort((a, b) => a.Material_code.localeCompare(b.Material_code)));
  });
}

/**
 * Loads a supplier's own offer for a change that depends on its request: the request is locked first
 * (the same order as an administrator's decision), then the offer is read again under its own lock.
 * Someone else's offer answers 404 exactly like a missing one.
 */
async function lockOwnOffer(tx: DbTx, supplierId: number, soId: number) {
  const [peek] = await tx
    .select({ requestId: supplierOffer.Company_material_request_id, supplierId: supplierOffer.Supplier_id })
    .from(supplierOffer)
    .where(eq(supplierOffer.SO_ID, soId));
  if (!peek || peek.supplierId !== supplierId) throw new NotFoundError("You have no supplier offer with that ID.", "OFFER_NOT_FOUND");
  const request = (await lockRequest(tx, peek.requestId))!;
  const [offer] = await tx.select().from(supplierOffer).where(eq(supplierOffer.SO_ID, soId)).for("update");
  return { offer: offer!, request };
}

function assertSubmitted(status: string, action: string) {
  if (status !== "Submitted") {
    throw new ConflictError(`Only Submitted offers can be ${action}; this one is ${status}.`, "OFFER_NOT_SUBMITTED");
  }
}

export interface SupplierOfferChanges {
  validityDays?: number;
  /** Replaces every line of the offer. */
  items?: OfferLineInput[];
}

/**
 * SUP-005: the supplier changes their own Submitted offer's validity and/or replaces its lines,
 * while the request is Open and before its closing date. The submission date is kept.
 */
export async function updateSupplierOffer(db: Database, supplierId: number, soId: number, changes: SupplierOfferChanges) {
  return db.transaction(async (tx) => {
    const { offer, request } = await lockOwnOffer(tx, supplierId, soId);
    assertSubmitted(offer.SOstatus, "edited");
    assertRequestAcceptsOffers(request);
    if (changes.items) {
      await assertLinesBelongToRequest(tx, offer.Company_material_request_id, changes.items);
      await tx.delete(offerContainsMaterial).where(eq(offerContainsMaterial.Supplier_offer_id, soId));
      await tx.insert(offerContainsMaterial).values(toLineRows(soId, changes.items));
    }
    const [updated] =
      changes.validityDays === undefined
        ? [offer]
        : await tx.update(supplierOffer).set({ SOvalidity_days: changes.validityDays }).where(eq(supplierOffer.SO_ID, soId)).returning();
    return toOfferDto(updated!, await offerLines(tx, soId));
  });
}

/**
 * The supplier withdraws their own Submitted offer. Allowed whatever the request's status or closing
 * date is: a supplier can always take back an offer nobody has accepted yet.
 */
export async function withdrawSupplierOffer(db: Database, supplierId: number, soId: number) {
  return db.transaction(async (tx) => {
    const { offer } = await lockOwnOffer(tx, supplierId, soId);
    assertSubmitted(offer.SOstatus, "withdrawn");
    const [updated] = await tx.update(supplierOffer).set({ SOstatus: "Withdrawn" }).where(eq(supplierOffer.SO_ID, soId)).returning();
    return toOfferDto(updated!, await offerLines(tx, soId));
  });
}

export interface OrderStatusChange {
  status: OrderStatusStep;
  deliveryNotes: string | null;
}

const SUBJECT_MAX = 255;

/**
 * The supplier moves their purchase order (an offer an administrator Accepted) one step on:
 * Accepted -> Confirmed -> Shipped -> Delivered; any other jump answers 409 ORDER_STATUS_CONFLICT.
 * The status is stored on the offer. There is no column for delivery details, so every change is also
 * sent as a message from the supplier to each Active Super and Material administrator, carrying the
 * delivery notes. With notes and nobody to receive them the change is refused (409
 * NO_ADMIN_AVAILABLE) so the notes are never lost; without notes it goes through unannounced. The offer
 * row is locked, so two updates cannot both pass the transition check.
 */
export async function updateOrderStatus(db: Database, actor: AuthState, soId: number, input: OrderStatusChange) {
  return db.transaction(async (tx) => {
    const [offer] = await tx.select().from(supplierOffer).where(eq(supplierOffer.SO_ID, soId)).for("update");
    if (!offer || offer.Supplier_id !== actor.userId) throw new NotFoundError("You have no supplier offer with that ID.", "OFFER_NOT_FOUND");
    if (ORDER_STATUS_STEPS[input.status] !== offer.SOstatus) {
      throw new ConflictError(
        `This order is ${offer.SOstatus}; it cannot be set to ${input.status}.`,
        "ORDER_STATUS_CONFLICT",
      );
    }

    const [updated] = await tx.update(supplierOffer).set({ SOstatus: input.status }).where(eq(supplierOffer.SO_ID, soId)).returning();

    // A delivered order is stock in the receiving warehouse of its company request: add every offer line
    // to it in this transaction, so the inventory and the suggested movements see the delivery at once.
    if (input.status === "Delivered") {
      const [request] = await tx
        .select({ warehouseId: companyMaterialRequest.Warehouse_id })
        .from(companyMaterialRequest)
        .where(eq(companyMaterialRequest.CMR_ID, offer.Company_material_request_id));
      for (const line of await offerLines(tx, soId)) {
        await tx
          .insert(warehouseMaterial)
          .values({ Warehouse_id: request!.warehouseId, Material_code: line.Material_code, Available_Quantity: line.Qty })
          .onConflictDoUpdate({
            target: [warehouseMaterial.Warehouse_id, warehouseMaterial.Material_code],
            set: { Available_Quantity: sql`${warehouseMaterial.Available_Quantity} + ${line.Qty}` },
          });
      }
    }

    const admins = await tx
      .select({ id: administrator.User_ID })
      .from(administrator)
      .innerJoin(userAccount, eq(userAccount.User_ID, administrator.User_ID))
      .where(and(eq(userAccount.Uacc_status, "Active"), inArray(administrator.Atitle, [ADMIN_TITLES.super, ADMIN_TITLES.material])))
      .orderBy(administrator.User_ID);
    if (!admins.length && input.deliveryNotes) {
      throw new ConflictError("No administrator is available to receive the delivery notes right now.", "NO_ADMIN_AVAILABLE");
    }
    const ref = `SO-${soId}`;
    const body = [
      `${actor.account.name} set order ${ref} (material request #${offer.Company_material_request_id}) to ${input.status}.`,
      input.deliveryNotes ? `Delivery notes: ${input.deliveryNotes}` : null,
    ]
      .filter(Boolean)
      .join("\n\n");
    await createMessages(
      tx,
      admins.map((admin) => ({ senderId: actor.userId, recipientId: admin.id, subject: `Order ${ref} — ${input.status}`.slice(0, SUBJECT_MAX), body })),
    );
    return toOfferDto(updated!, await offerLines(tx, soId));
  });
}
