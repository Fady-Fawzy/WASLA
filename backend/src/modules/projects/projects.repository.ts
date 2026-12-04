import { eq } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import { project } from "../../db/index.js";
import { countRows, offsetOf, toPage, type PageFilter } from "../../shared/http/pagination.js";
import { toNumber } from "../../shared/utils/dto.js";

/** ProjectDto (API-DATA-CONTRACTS, CLIENT-005). DATE columns are already YYYY-MM-DD strings. */
function toProjectDto(row: typeof project.$inferSelect) {
  return {
    id: row.P_ID,
    name: row.Pname,
    location: row.Plocation,
    approvedBudget: toNumber(row.Papproved_budget),
    status: row.Pstatus,
    completionPercent: toNumber(row.Pcompletion_percent),
    startDate: row.Pstart_date,
    targetDate: row.Ptarget_date,
    actualEndDate: row.Pactual_end_date,
    leaderEngId: row.Leader_eng_id,
    assignmentDate: row.Assignment_date,
    clientQuotationId: row.Client_quotation_id,
  };
}

/** Every project, for Administrators (CLIENT-005). Role-scoped variants come with Phase 4. */
export async function listProjects(db: Database, filter: PageFilter & { status?: string }) {
  const where = filter.status ? eq(project.Pstatus, filter.status) : undefined;
  const [total, rows] = await Promise.all([
    countRows(db, project, where),
    db.select().from(project).where(where).orderBy(project.P_ID).limit(filter.pageSize).offset(offsetOf(filter)),
  ]);
  return toPage(rows.map(toProjectDto), total, filter);
}
