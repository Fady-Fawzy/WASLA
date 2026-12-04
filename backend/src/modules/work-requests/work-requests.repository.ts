import { and, count, desc, eq, ilike, or } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import { userAccount, workRequest } from "../../db/index.js";
import { offsetOf, toPage, type PageFilter } from "../../shared/http/pagination.js";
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

/** Work requests, newest first. `q` matches the title or site address. */
export async function listWorkRequests(db: Database, filter: WorkRequestListFilter) {
  const pattern = filter.q ? `%${filter.q.replace(/[\%_]/g, (c) => `\${c}`)}%` : undefined;
  const where = and(
    filter.clientId ? eq(workRequest.Client_id, filter.clientId) : undefined,
    filter.status ? eq(workRequest.WRstatus, filter.status) : undefined,
    pattern ? or(ilike(workRequest.WRtitle, pattern), ilike(workRequest.WRsite_address, pattern)) : undefined,
  );

  const [[counted], rows] = await Promise.all([
    db.select({ total: count() }).from(workRequest).where(where),
    db
      .select({ workRequest, clientName: userAccount.Uname })
      .from(workRequest)
      .leftJoin(userAccount, eq(userAccount.User_ID, workRequest.Client_id))
      .where(where)
      .orderBy(desc(workRequest.WRsubmission_date), desc(workRequest.WR_ID))
      .limit(filter.pageSize)
      .offset(offsetOf(filter)),
  ]);

  return toPage(rows.map((row) => toWorkRequestDto(row.workRequest, row.clientName)), counted?.total ?? 0, filter);
}
