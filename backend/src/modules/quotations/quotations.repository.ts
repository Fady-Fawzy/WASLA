import { and, desc, eq, inArray, ne, sql, type SQL } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import { clientQuotation, workRequest } from "../../db/index.js";
import type { AuthState } from "../../middleware/authenticate.js";
import { ConflictError, NotFoundError, ValidationError } from "../../shared/errors/app-error.js";
import { countRows, offsetOf, toPage, type PageFilter } from "../../shared/http/pagination.js";
import { toNumber } from "../../shared/utils/dto.js";
import { localIsoDate } from "../../shared/utils/dates.js";

export interface QuotationListFilter extends PageFilter {
  workRequestId?: number;
  status?: string;
}

/** ClientQuotationDto (CLIENT-003). */
function toQuotationDto(row: typeof clientQuotation.$inferSelect) {
  return {
    id: row.CQ_ID,
    issueDate: row.CQissue_date,
    validUntilDate: row.CQvalid_until_date,
    proposedTotalAmount: toNumber(row.CQproposed_total_amount),
    summary: row.QCsummary,
    decisionStatus: row.QCdecision_status,
    adminId: row.Admin_id,
    workRequestId: row.Work_request_id,
  };
}

/** Administrators see every quotation, Clients those for their own work requests, anyone else none. */
function quotationScope(db: Database, viewer: AuthState): SQL | undefined {
  switch (viewer.role) {
    case "Administrator":
      return undefined;
    case "Client": {
      const ownRequests = db.select({ id: workRequest.WR_ID }).from(workRequest).where(eq(workRequest.Client_id, viewer.userId));
      return inArray(clientQuotation.Work_request_id, ownRequests);
    }
    default:
      return sql`false`;
  }
}

/** Quotations, newest issue date first. */
export async function listQuotations(db: Database, filter: QuotationListFilter, viewer: AuthState) {
  const where = and(
    quotationScope(db, viewer),
    filter.workRequestId ? eq(clientQuotation.Work_request_id, filter.workRequestId) : undefined,
    filter.status ? eq(clientQuotation.QCdecision_status, filter.status) : undefined,
  );
  const [total, rows] = await Promise.all([
    countRows(db, clientQuotation, where),
    db
      .select()
      .from(clientQuotation)
      .where(where)
      .orderBy(desc(clientQuotation.CQissue_date), desc(clientQuotation.CQ_ID))
      .limit(filter.pageSize)
      .offset(offsetOf(filter)),
  ]);
  return toPage(rows.map(toQuotationDto), total, filter);
}

export interface NewQuotation {
  adminId: number;
  workRequestId: number;
  issueDate: string;
  validUntilDate: string;
  proposedTotalAmount: number;
  summary: string | null;
}

/**
 * ADM-004: issues a Pending quotation for an Approved work request. A request can have several
 * quotations (options), but none once one of them has been Accepted. The request row is locked so a
 * concurrent decision on it cannot slip in between the checks and the insert.
 */
export async function createQuotation(db: Database, input: NewQuotation) {
  return db.transaction(async (tx) => {
    const [request] = await tx
      .select({ status: workRequest.WRstatus })
      .from(workRequest)
      .where(eq(workRequest.WR_ID, input.workRequestId))
      .for("update");
    if (!request) throw new NotFoundError("No work request exists with that ID.", "WORK_REQUEST_NOT_FOUND");
    if (request.status !== "Approved") {
      throw new ConflictError(`Quotations can only be issued for Approved work requests; this one is ${request.status}.`, "WORK_REQUEST_NOT_APPROVED");
    }
    const [accepted] = await tx
      .select({ id: clientQuotation.CQ_ID })
      .from(clientQuotation)
      .where(and(eq(clientQuotation.Work_request_id, input.workRequestId), eq(clientQuotation.QCdecision_status, "Accepted")))
      .limit(1);
    if (accepted) throw new ConflictError("The client has already accepted a quotation for this work request.", "QUOTATION_ALREADY_ACCEPTED");

    const [created] = await tx
      .insert(clientQuotation)
      .values({
        CQissue_date: input.issueDate,
        CQvalid_until_date: input.validUntilDate,
        CQproposed_total_amount: input.proposedTotalAmount.toFixed(2),
        QCsummary: input.summary,
        QCdecision_status: "Pending",
        Admin_id: input.adminId,
        Work_request_id: input.workRequestId,
      })
      .returning();
    return toQuotationDto(created!);
  });
}

export interface QuotationPatch {
  issueDate?: string;
  validUntilDate?: string;
  proposedTotalAmount?: number;
  summary?: string | null;
}

/**
 * Updates a quotation while it is still Pending (the client has not decided). The row is locked,
 * so the dates are checked against what is stored when the change lands.
 */
export async function updateQuotation(db: Database, cqId: number, patch: QuotationPatch) {
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(clientQuotation).where(eq(clientQuotation.CQ_ID, cqId)).for("update");
    if (!current) throw new NotFoundError("No quotation exists with that ID.", "QUOTATION_NOT_FOUND");
    if (current.QCdecision_status !== "Pending") {
      throw new ConflictError(`Only Pending quotations can be changed; this one is ${current.QCdecision_status}.`, "QUOTATION_ALREADY_DECIDED");
    }
    const issueDate = patch.issueDate ?? current.CQissue_date;
    const validUntilDate = patch.validUntilDate ?? current.CQvalid_until_date;
    if (validUntilDate < issueDate) {
      throw new ValidationError({ validUntilDate: ["The valid-until date cannot be before the issue date."] });
    }

    const [updated] = await tx
      .update(clientQuotation)
      .set({
        CQissue_date: issueDate,
        CQvalid_until_date: validUntilDate,
        ...(patch.proposedTotalAmount !== undefined ? { CQproposed_total_amount: patch.proposedTotalAmount.toFixed(2) } : {}),
        ...(patch.summary !== undefined ? { QCsummary: patch.summary } : {}),
      })
      .where(eq(clientQuotation.CQ_ID, cqId))
      .returning();
    return toQuotationDto(updated!);
  });
}

export const QUOTATION_DECISIONS = ["Accepted", "Rejected"] as const;
export type QuotationDecision = (typeof QUOTATION_DECISIONS)[number];

/**
 * CLIENT-004: a Client accepts or rejects a quotation for one of their own work requests. It must
 * still be Pending and not past its valid-until date, and no other quotation of the request may be
 * Accepted already. The work request row is locked first (the same lock the administrator takes to
 * issue a quotation), so two acceptances cannot race; accepting rejects the request's other
 * Pending quotations in the same transaction. Someone else's quotation answers 404.
 */
export async function decideQuotation(db: Database, cqId: number, clientId: number, decision: QuotationDecision) {
  return db.transaction(async (tx) => {
    const [owned] = await tx
      .select({ workRequestId: clientQuotation.Work_request_id })
      .from(clientQuotation)
      .innerJoin(workRequest, eq(workRequest.WR_ID, clientQuotation.Work_request_id))
      .where(and(eq(clientQuotation.CQ_ID, cqId), eq(workRequest.Client_id, clientId)));
    if (!owned) throw new NotFoundError("You have no quotation with that ID.", "QUOTATION_NOT_FOUND");

    await tx.select({ id: workRequest.WR_ID }).from(workRequest).where(eq(workRequest.WR_ID, owned.workRequestId)).for("update");
    const [current] = await tx.select().from(clientQuotation).where(eq(clientQuotation.CQ_ID, cqId)).for("update");
    if (!current) throw new NotFoundError("You have no quotation with that ID.", "QUOTATION_NOT_FOUND");
    if (current.QCdecision_status !== "Pending") {
      throw new ConflictError(`This quotation is already ${current.QCdecision_status}.`, "QUOTATION_ALREADY_DECIDED");
    }
    if (current.CQvalid_until_date < localIsoDate()) {
      throw new ConflictError("This quotation has expired.", "QUOTATION_EXPIRED");
    }
    if (decision === "Accepted") {
      const [accepted] = await tx
        .select({ id: clientQuotation.CQ_ID })
        .from(clientQuotation)
        .where(and(eq(clientQuotation.Work_request_id, owned.workRequestId), eq(clientQuotation.QCdecision_status, "Accepted")))
        .limit(1);
      if (accepted) throw new ConflictError("Another quotation for this work request has already been accepted.", "QUOTATION_ALREADY_ACCEPTED");
      await tx
        .update(clientQuotation)
        .set({ QCdecision_status: "Rejected" })
        .where(and(eq(clientQuotation.Work_request_id, owned.workRequestId), eq(clientQuotation.QCdecision_status, "Pending"), ne(clientQuotation.CQ_ID, cqId)));
    }
    const [updated] = await tx.update(clientQuotation).set({ QCdecision_status: decision }).where(eq(clientQuotation.CQ_ID, cqId)).returning();
    return toQuotationDto(updated!);
  });
}
