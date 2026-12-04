import { and, count, desc, eq } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import { payment, paymentProject } from "../../db/index.js";
import { ConflictError, NotFoundError } from "../../shared/errors/app-error.js";
import { offsetOf, toPage, type PageFilter } from "../../shared/http/pagination.js";
import { toIso, toNumber } from "../../shared/utils/dto.js";

export interface PaymentListFilter extends PageFilter {
  supplierOfferId?: number;
  projectId?: number;
  status?: string;
}

/**
 * PaymentDto (SUP-004). `projectId` comes from the optional PaymentProject row. `adminId` is the
 * verifying administrator; BD-01 (how an unverified payment is stored) is still open.
 */
function toPaymentDto(row: typeof payment.$inferSelect, projectId: number | null) {
  return {
    payRef: row.PAY_ref,
    amount: toNumber(row.PAYamount),
    date: toIso(row.PAYdate),
    status: row.PAYstatus,
    validationLink: row.PAYvalidation_link,
    supplierOfferId: row.Supplier_offer_id,
    adminId: row.Admin_id,
    verificationDate: toIso(row.Verification_date),
    projectId,
  };
}

export async function listPayments(db: Database, filter: PaymentListFilter) {
  const where = and(
    filter.supplierOfferId ? eq(payment.Supplier_offer_id, filter.supplierOfferId) : undefined,
    filter.status ? eq(payment.PAYstatus, filter.status) : undefined,
    filter.projectId ? eq(paymentProject.Project_ID, filter.projectId) : undefined,
  );
  // The projectId filter is on the joined table, so the count and the page use the same join.
  const joinProject = eq(paymentProject.PAY_ref, payment.PAY_ref);

  const [[counted], rows] = await Promise.all([
    db.select({ total: count() }).from(payment).leftJoin(paymentProject, joinProject).where(where),
    db
      .select({ payment, projectId: paymentProject.Project_ID })
      .from(payment)
      .leftJoin(paymentProject, joinProject)
      .where(where)
      .orderBy(desc(payment.PAYdate), payment.PAY_ref)
      .limit(filter.pageSize)
      .offset(offsetOf(filter)),
  ]);

  return toPage(rows.map((row) => toPaymentDto(row.payment, row.projectId)), counted?.total ?? 0, filter);
}

/**
 * ADM-015 (Verified only): marks a Pending payment Verified by `adminId`, now. One conditional
 * UPDATE does it, so two admins verifying at once cannot both succeed.
 */
export async function verifyPayment(db: Database, payRef: string, adminId: number) {
  const [updated] = await db
    .update(payment)
    .set({ PAYstatus: "Verified", Admin_id: adminId, Verification_date: new Date() })
    .where(and(eq(payment.PAY_ref, payRef), eq(payment.PAYstatus, "Pending")))
    .returning();

  if (!updated) {
    const [existing] = await db.select({ status: payment.PAYstatus }).from(payment).where(eq(payment.PAY_ref, payRef)).limit(1);
    if (!existing) throw new NotFoundError("No payment exists with that reference.", "PAYMENT_NOT_FOUND");
    throw new ConflictError(`This payment is already ${existing.status}.`, "PAYMENT_ALREADY_DECIDED");
  }

  const [link] = await db
    .select({ projectId: paymentProject.Project_ID })
    .from(paymentProject)
    .where(eq(paymentProject.PAY_ref, payRef))
    .limit(1);
  return toPaymentDto(updated, link?.projectId ?? null);
}
