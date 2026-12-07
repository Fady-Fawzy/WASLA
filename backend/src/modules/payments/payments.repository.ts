import { and, count, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import { adminTypeOf, type AuthState } from "../../middleware/authenticate.js";
import { payment, paymentProject, project, supplierOffer, userAccount } from "../../db/index.js";
import { AWARDED_OFFER_STATUSES } from "../../shared/constants/domain.js";
import { ConflictError, ForbiddenError, NotFoundError } from "../../shared/errors/app-error.js";
import { offsetOf, toPage, type PageFilter } from "../../shared/http/pagination.js";
import { toIso, toNumber } from "../../shared/utils/dto.js";
import { clientProjectIds } from "../projects/projects.repository.js";

/**
 * Two kinds of payment, with opposite roles:
 * - supplier payment: an Administrator records it for an awarded supplier offer (a purchase order:
 *   Accepted, Confirmed, Shipped or Delivered), and the supplier
 *   who made that offer verifies or rejects it. Admin_id is the recording administrator.
 * - client payment (no offer): a Client records it for one of their projects, and an
 *   Administrator verifies or rejects it. Admin_id is NULL until then, then the deciding admin.
 */
export const PAYMENT_KINDS = ["supplier", "client"] as const;
export type PaymentKind = (typeof PAYMENT_KINDS)[number];

export interface PaymentListFilter extends PageFilter {
  kind?: PaymentKind;
  supplierOfferId?: number;
  projectId?: number;
  status?: string;
}

/**
 * PaymentDto (SUP-004). `projectId` comes from the PaymentProject row (optional for a supplier
 * payment, always there for a client payment). `adminId` is described on PAYMENT_KINDS and
 * `adminName` is that administrator's name, so a supplier can see who recorded a payment.
 */
function toPaymentDto(row: typeof payment.$inferSelect, projectId: number | null, adminName: string | null = null) {
  return {
    payRef: row.PAY_ref,
    kind: (row.Supplier_offer_id == null ? "client" : "supplier") as PaymentKind,
    amount: toNumber(row.PAYamount),
    date: toIso(row.PAYdate),
    status: row.PAYstatus,
    validationLink: row.PAYvalidation_link,
    supplierOfferId: row.Supplier_offer_id,
    adminId: row.Admin_id,
    adminName,
    verificationDate: toIso(row.Verification_date),
    projectId,
  };
}

const ownOffers = (db: Database, supplierId: number) =>
  db.select({ id: supplierOffer.SO_ID }).from(supplierOffer).where(eq(supplierOffer.Supplier_id, supplierId));

/** Client payments are tied to their project only through PaymentProject. */
const ownClientPaymentRefs = (db: Database, clientId: number) =>
  db.select({ ref: paymentProject.PAY_ref }).from(paymentProject).where(inArray(paymentProject.Project_ID, clientProjectIds(db, clientId)));

/**
 * Which payments the viewer may see: the Super Admin all, the General Admin client payments, the
 * Material Admin supplier payments, Suppliers the payments for their own offers, Clients the client
 * payments for their own projects, anyone else none.
 */
function paymentScope(db: Database, viewer: AuthState): SQL | undefined {
  switch (viewer.role) {
    case "Administrator": {
      const type = adminTypeOf(viewer);
      if (type === "super") return undefined;
      if (type === "general") return isNull(payment.Supplier_offer_id);
      if (type === "material") return isNotNull(payment.Supplier_offer_id);
      return sql`false`;
    }
    case "Supplier":
      return inArray(payment.Supplier_offer_id, ownOffers(db, viewer.userId));
    case "Client":
      return and(isNull(payment.Supplier_offer_id), inArray(payment.PAY_ref, ownClientPaymentRefs(db, viewer.userId)));
    default:
      return sql`false`;
  }
}

/** Payments newest first, narrowed to what the viewer may see. */
export async function listPayments(db: Database, filter: PaymentListFilter, viewer: AuthState) {
  const where = and(
    paymentScope(db, viewer),
    filter.kind === "client" ? isNull(payment.Supplier_offer_id) : filter.kind === "supplier" ? isNotNull(payment.Supplier_offer_id) : undefined,
    filter.supplierOfferId ? eq(payment.Supplier_offer_id, filter.supplierOfferId) : undefined,
    filter.status ? eq(payment.PAYstatus, filter.status) : undefined,
    filter.projectId ? eq(paymentProject.Project_ID, filter.projectId) : undefined,
  );
  // The projectId filter is on the joined table, so the count and the page use the same join.
  const joinProject = eq(paymentProject.PAY_ref, payment.PAY_ref);

  const [[counted], rows] = await Promise.all([
    db.select({ total: count() }).from(payment).leftJoin(paymentProject, joinProject).where(where),
    db
      .select({ payment, projectId: paymentProject.Project_ID, adminName: userAccount.Uname })
      .from(payment)
      .leftJoin(paymentProject, joinProject)
      .leftJoin(userAccount, eq(userAccount.User_ID, payment.Admin_id))
      .where(where)
      .orderBy(desc(payment.PAYdate), payment.PAY_ref)
      .limit(filter.pageSize)
      .offset(offsetOf(filter)),
  ]);

  return toPage(rows.map((row) => toPaymentDto(row.payment, row.projectId, row.adminName)), counted?.total ?? 0, filter);
}

/** The name of the administrator on a payment (null when there is none yet). */
async function adminNameOf(db: Pick<Database, "select">, adminId: number | null) {
  if (adminId == null) return null;
  const [row] = await db.select({ name: userAccount.Uname }).from(userAccount).where(eq(userAccount.User_ID, adminId));
  return row?.name ?? null;
}

interface PaymentFields {
  payRef: string;
  amount: number;
  date: Date;
  validationLink: string | null;
}

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** Inserts a Pending payment and its optional PaymentProject row (inside the caller's transaction). */
async function insertPayment(tx: Tx, fields: PaymentFields, supplierOfferId: number | null, adminId: number | null, projectId: number | null) {
  const [existing] = await tx.select({ ref: payment.PAY_ref }).from(payment).where(eq(payment.PAY_ref, fields.payRef));
  if (existing) throw new ConflictError("A payment with this reference already exists.", "PAYMENT_REF_TAKEN");

  const [created] = await tx
    .insert(payment)
    .values({
      PAY_ref: fields.payRef,
      PAYamount: fields.amount.toFixed(2),
      PAYdate: fields.date,
      PAYstatus: "Pending",
      PAYvalidation_link: fields.validationLink,
      Supplier_offer_id: supplierOfferId,
      Admin_id: adminId,
      Verification_date: null,
    })
    .returning();
  if (projectId != null) await tx.insert(paymentProject).values({ PAY_ref: fields.payRef, Project_ID: projectId });
  return toPaymentDto(created!, projectId, await adminNameOf(tx, adminId));
}

export interface NewSupplierPayment extends PaymentFields {
  adminId: number;
  supplierOfferId: number;
  projectId: number | null;
}

/** ADM-014: an Administrator records a Pending payment for an awarded supplier offer (project link optional). */
export async function createSupplierPayment(db: Database, input: NewSupplierPayment) {
  return db.transaction(async (tx) => {
    const [offer] = await tx.select({ status: supplierOffer.SOstatus }).from(supplierOffer).where(eq(supplierOffer.SO_ID, input.supplierOfferId)).for("share");
    if (!offer) throw new NotFoundError("No supplier offer exists with that ID.", "OFFER_NOT_FOUND");
    if (!(AWARDED_OFFER_STATUSES as readonly string[]).includes(offer.status)) {
      throw new ConflictError(`Payments are recorded for awarded offers (${AWARDED_OFFER_STATUSES.join(", ")}) only; this one is ${offer.status}.`, "OFFER_NOT_ACCEPTED");
    }
    if (input.projectId != null) {
      const [found] = await tx.select({ id: project.P_ID }).from(project).where(eq(project.P_ID, input.projectId)).for("share");
      if (!found) throw new NotFoundError("No project exists with that ID.", "PROJECT_NOT_FOUND");
    }
    return insertPayment(tx, input, input.supplierOfferId, input.adminId, input.projectId);
  });
}

export interface NewClientPayment extends PaymentFields {
  clientId: number;
  projectId: number;
}

/**
 * A Client records a Pending payment for one of their own projects. It has no supplier offer and
 * no administrator until one verifies or rejects it. Someone else's project answers 404, like a
 * missing one, so project IDs are not revealed.
 */
export async function createClientPayment(db: Database, input: NewClientPayment) {
  return db.transaction(async (tx) => {
    const [found] = await tx
      .select({ id: project.P_ID })
      .from(project)
      .where(and(eq(project.P_ID, input.projectId), inArray(project.P_ID, clientProjectIds(tx, input.clientId))))
      .for("share");
    if (!found) throw new NotFoundError("You have no project with that ID.", "PROJECT_NOT_FOUND");
    return insertPayment(tx, input, null, null, input.projectId);
  });
}

export const PAYMENT_DECISIONS = ["Verified", "Rejected"] as const;
export type PaymentDecision = (typeof PAYMENT_DECISIONS)[number];

/**
 * ADM-015 / SUP-004: verifies or rejects a Pending payment. Administrators decide client payments
 * (and become Admin_id); a Supplier decides the supplier payments for their own offers (Admin_id
 * stays the recording admin). One conditional UPDATE does it, so two deciders cannot both succeed.
 */
export async function decidePayment(db: Database, payRef: string, viewer: AuthState, decision: PaymentDecision) {
  const admin = viewer.role === "Administrator";
  const decidable = admin ? isNull(payment.Supplier_offer_id) : inArray(payment.Supplier_offer_id, ownOffers(db, viewer.userId));
  const [updated] = await db
    .update(payment)
    .set({ PAYstatus: decision, Verification_date: new Date(), ...(admin ? { Admin_id: viewer.userId } : {}) })
    .where(and(eq(payment.PAY_ref, payRef), eq(payment.PAYstatus, "Pending"), decidable))
    .returning();

  if (!updated) {
    const [existing] = await db
      .select({ status: payment.PAYstatus, offerId: payment.Supplier_offer_id })
      .from(payment)
      .where(and(eq(payment.PAY_ref, payRef), paymentScope(db, viewer)))
      .limit(1);
    // A supplier gets 404 for payments that are not theirs (client payments included).
    if (!existing) throw new NotFoundError("No payment exists with that reference.", "PAYMENT_NOT_FOUND");
    if (admin && existing.offerId != null) {
      throw new ForbiddenError("A supplier payment is verified by the supplier who made the offer.", "SUPPLIER_VERIFIES");
    }
    throw new ConflictError(`This payment is already ${existing.status}.`, "PAYMENT_ALREADY_DECIDED");
  }

  const [link] = await db
    .select({ projectId: paymentProject.Project_ID })
    .from(paymentProject)
    .where(eq(paymentProject.PAY_ref, payRef))
    .limit(1);
  return toPaymentDto(updated, link?.projectId ?? null, await adminNameOf(db, updated.Admin_id));
}
