import { and, count, desc, eq, ilike, inArray, ne, notExists, or, sql } from "drizzle-orm";
import type { Database, DbTx } from "../../config/database.js";
import type { AuthState } from "../../middleware/authenticate.js";
import { clientQuotation, siteInspection, userAccount, workRequest, workRequestSiteInspection } from "../../db/index.js";
import { INSPECTION_STATUSES } from "../inspections/inspections.repository.js";
import { offsetOf, toPage, type PageFilter } from "../../shared/http/pagination.js";
import { ConflictError, NotFoundError } from "../../shared/errors/app-error.js";
import { toIso } from "../../shared/utils/dto.js";

export interface WorkRequestListFilter extends PageFilter {
  clientId?: number;
  status?: string;
  q?: string;
}

/** WorkRequestDto (CLIENT-001), with the client's name from their account. */
function toWorkRequestDto(row: typeof workRequest.$inferSelect, clientName: string | null) {
  return {
    id: row.WR_ID,
    title: row.WRtitle,
    description: row.WRdescription,
    siteAddress: row.WRsite_address,
    submissionDate: toIso(row.WRsubmission_date),
    status: row.WRstatus,
    clientId: row.Client_id,
    clientName,
  };
}

/** Work request rows joined to their client's account name. */
const withClientName = (db: Pick<Database, "select">) =>
  db.select({ workRequest, clientName: userAccount.Uname }).from(workRequest).leftJoin(userAccount, eq(userAccount.User_ID, workRequest.Client_id));

/**
 * Work requests, newest first. `q` matches the title or site address, with LIKE wildcards escaped.
 * A Client always gets their own requests: their `clientId` filter is replaced, never trusted.
 */
export async function listWorkRequests(db: Database, filter: WorkRequestListFilter, viewer: AuthState) {
  const pattern = filter.q ? `%${filter.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : undefined;
  const clientId = viewer.role === "Administrator" ? filter.clientId : viewer.userId;
  const where = and(
    clientId ? eq(workRequest.Client_id, clientId) : undefined,
    filter.status ? eq(workRequest.WRstatus, filter.status) : undefined,
    pattern ? or(ilike(workRequest.WRtitle, pattern), ilike(workRequest.WRsite_address, pattern)) : undefined,
  );

  const [[counted], rows] = await Promise.all([
    db.select({ total: count() }).from(workRequest).where(where),
    withClientName(db)
      .where(where)
      .orderBy(desc(workRequest.WRsubmission_date), desc(workRequest.WR_ID))
      .limit(filter.pageSize)
      .offset(offsetOf(filter)),
  ]);

  return toPage(rows.map((row) => toWorkRequestDto(row.workRequest, row.clientName)), counted?.total ?? 0, filter);
}

export const WORK_REQUEST_DECISIONS = ["Approved", "Rejected"] as const;
export type WorkRequestDecision = (typeof WORK_REQUEST_DECISIONS)[number];
/** The decision that lets a Client book a site inspection for the request. */
export const WORK_REQUEST_APPROVED: WorkRequestDecision = "Approved";

/**
 * ADM-003: approves or rejects a Pending work request. One conditional UPDATE does it, so two
 * admins deciding at once cannot both succeed; the loser gets 409.
 */
export async function decideWorkRequest(db: Database, wrId: number, decision: WorkRequestDecision) {
  const [updated] = await db
    .update(workRequest)
    .set({ WRstatus: decision })
    .where(and(eq(workRequest.WR_ID, wrId), eq(workRequest.WRstatus, "Pending")))
    .returning({ id: workRequest.WR_ID });

  if (!updated) {
    const [existing] = await db.select({ status: workRequest.WRstatus }).from(workRequest).where(eq(workRequest.WR_ID, wrId)).limit(1);
    if (!existing) throw new NotFoundError("No work request exists with that ID.", "WORK_REQUEST_NOT_FOUND");
    throw new ConflictError(`This work request is already ${existing.status}.`, "WORK_REQUEST_ALREADY_DECIDED");
  }

  const [row] = await withClientName(db).where(eq(workRequest.WR_ID, wrId));
  return toWorkRequestDto(row!.workRequest, row!.clientName);
}

export const WORK_REQUEST_PENDING = "Pending";
export const WORK_REQUEST_CANCELLED = "Cancelled";

export interface WorkRequestFields {
  title: string;
  description: string;
  siteAddress: string;
}

/** CLIENT-002: a Client submits a work request. The server sets the client, the time and the Pending status. */
export async function createWorkRequest(db: Database, clientId: number, input: WorkRequestFields) {
  const [created] = await db
    .insert(workRequest)
    .values({
      WRtitle: input.title,
      WRdescription: input.description,
      WRsite_address: input.siteAddress,
      WRsubmission_date: new Date(),
      WRstatus: WORK_REQUEST_PENDING,
      Client_id: clientId,
    })
    .returning({ id: workRequest.WR_ID });
  return loadWorkRequest(db, created!.id);
}

async function loadWorkRequest(db: Pick<Database, "select">, wrId: number) {
  const [row] = await withClientName(db).where(eq(workRequest.WR_ID, wrId));
  return toWorkRequestDto(row!.workRequest, row!.clientName);
}

/**
 * Locks the Client's own work request and checks that it can still change: Pending, with no
 * quotation yet. Someone else's request answers 404, like a missing one, so IDs are not revealed.
 * The row stays locked until the caller's transaction ends, so an administrator's decision or
 * quotation cannot slip in between the check and the write.
 */
async function lockEditableRequest(tx: DbTx, wrId: number, clientId: number) {
  const [current] = await tx
    .select({ status: workRequest.WRstatus })
    .from(workRequest)
    .where(and(eq(workRequest.WR_ID, wrId), eq(workRequest.Client_id, clientId)))
    .for("update");
  if (!current) throw new NotFoundError("You have no work request with that ID.", "WORK_REQUEST_NOT_FOUND");
  const [quoted] = await tx.select({ id: clientQuotation.CQ_ID }).from(clientQuotation).where(eq(clientQuotation.Work_request_id, wrId)).limit(1);
  if (current.status !== WORK_REQUEST_PENDING || quoted) {
    throw new ConflictError("This work request can no longer be changed: it has been decided or already has a quotation.", "WORK_REQUEST_LOCKED");
  }
}

/** The Client edits their own work request while it is Pending and has no quotation. */
export async function updateWorkRequest(db: Database, wrId: number, clientId: number, patch: Partial<WorkRequestFields>) {
  return db.transaction(async (tx) => {
    await lockEditableRequest(tx, wrId, clientId);
    await tx
      .update(workRequest)
      .set({
        ...(patch.title !== undefined ? { WRtitle: patch.title } : {}),
        ...(patch.description !== undefined ? { WRdescription: patch.description } : {}),
        ...(patch.siteAddress !== undefined ? { WRsite_address: patch.siteAddress } : {}),
      })
      .where(eq(workRequest.WR_ID, wrId));
    return loadWorkRequest(tx, wrId);
  });
}

/**
 * The Client cancels their own work request while it is Pending and has no quotation. In the same
 * transaction, its inspections that are still Requested or Scheduled are cancelled too, so no
 * engineer visits a cancelled request. An inspection shared with another live work request is kept.
 */
export async function cancelWorkRequest(db: Database, wrId: number, clientId: number) {
  return db.transaction(async (tx) => {
    await lockEditableRequest(tx, wrId, clientId);
    await tx.update(workRequest).set({ WRstatus: WORK_REQUEST_CANCELLED }).where(eq(workRequest.WR_ID, wrId));

    const linked = tx.select({ id: workRequestSiteInspection.SI_ID }).from(workRequestSiteInspection).where(eq(workRequestSiteInspection.WR_ID, wrId));
    const sharedWithLiveRequest = tx
      .select({ one: sql`1` })
      .from(workRequestSiteInspection)
      .innerJoin(workRequest, eq(workRequest.WR_ID, workRequestSiteInspection.WR_ID))
      .where(
        and(
          eq(workRequestSiteInspection.SI_ID, siteInspection.SI_ID),
          ne(workRequestSiteInspection.WR_ID, wrId),
          ne(workRequest.WRstatus, WORK_REQUEST_CANCELLED),
        ),
      );
    await tx
      .update(siteInspection)
      .set({ SIstatus: INSPECTION_STATUSES.cancelled })
      .where(
        and(
          inArray(siteInspection.SI_ID, linked),
          inArray(siteInspection.SIstatus, [INSPECTION_STATUSES.requested, INSPECTION_STATUSES.scheduled]),
          notExists(sharedWithLiveRequest),
        ),
      );
    return loadWorkRequest(tx, wrId);
  });
}
