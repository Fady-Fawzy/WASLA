import { and, count, desc, eq, ilike, or } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import type { AuthState } from "../../middleware/authenticate.js";
import { userAccount, workRequest } from "../../db/index.js";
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
const withClientName = (db: Database) =>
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
