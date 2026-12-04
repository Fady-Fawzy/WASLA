import { and, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import { projectMaterialRequest, projectMaterialRequestsMaterial } from "../../db/index.js";
import type { AuthState } from "../../middleware/authenticate.js";
import { ConflictError, NotFoundError } from "../../shared/errors/app-error.js";
import { countRows, offsetOf, toPage, type PageFilter } from "../../shared/http/pagination.js";
import { groupBy, toNumber } from "../../shared/utils/dto.js";
import { ledProjectIds } from "../projects/projects.repository.js";

export interface ProjectMaterialRequestFilter extends PageFilter {
  projectId?: number;
  status?: string;
}

type RequestLine = typeof projectMaterialRequestsMaterial.$inferSelect;

/** ProjectMaterialRequestDto (ENG-010), with its material lines. */
function toRequestDto(row: typeof projectMaterialRequest.$inferSelect, lines: RequestLine[]) {
  return {
    id: row.PMR_ID,
    status: row.PMRstatus,
    priority: row.PMRpriority,
    date: row.PMRdate,
    notes: row.PMRnotes,
    neededByDate: row.PMRneeded_by_date,
    projectId: row.Project_ID,
    items: lines.map((line) => ({ materialCode: line.Material_code, quantity: toNumber(line.Quantity) })),
  };
}

/** Administrators see every request, Engineers those for projects they lead, anyone else none. */
function requestScope(db: Database, viewer: AuthState): SQL | undefined {
  switch (viewer.role) {
    case "Administrator":
      return undefined;
    case "Engineer":
      return inArray(projectMaterialRequest.Project_ID, ledProjectIds(db, viewer.userId));
    default:
      return sql`false`;
  }
}

/** Requests, newest first, each with its lines (one extra query for the page). */
export async function listProjectMaterialRequests(db: Database, filter: ProjectMaterialRequestFilter, viewer: AuthState) {
  const where = and(
    requestScope(db, viewer),
    filter.projectId ? eq(projectMaterialRequest.Project_ID, filter.projectId) : undefined,
    filter.status ? eq(projectMaterialRequest.PMRstatus, filter.status) : undefined,
  );
  const [total, rows] = await Promise.all([
    countRows(db, projectMaterialRequest, where),
    db
      .select()
      .from(projectMaterialRequest)
      .where(where)
      .orderBy(desc(projectMaterialRequest.PMRdate), desc(projectMaterialRequest.PMR_ID))
      .limit(filter.pageSize)
      .offset(offsetOf(filter)),
  ]);

  const lines = rows.length
    ? await db
        .select()
        .from(projectMaterialRequestsMaterial)
        .where(inArray(projectMaterialRequestsMaterial.Project_material_request_id, rows.map((r) => r.PMR_ID)))
        .orderBy(projectMaterialRequestsMaterial.Material_code)
    : [];
  const linesByRequest = groupBy(lines, (line) => line.Project_material_request_id);

  return toPage(rows.map((row) => toRequestDto(row, linesByRequest.get(row.PMR_ID) ?? [])), total, filter);
}

export const REQUEST_STATUS_CHANGES = ["Approved", "Rejected", "Fulfilled"] as const;
export type RequestStatusChange = (typeof REQUEST_STATUS_CHANGES)[number];

/** The status a request must have for each change (BD-14 default). */
const FROM_STATUS: Record<RequestStatusChange, string> = { Approved: "Pending", Rejected: "Pending", Fulfilled: "Approved" };

/**
 * ADM-017 (BD-14 default): Pending → Approved or Rejected, then Approved → Fulfilled. Independent
 * of transfers: fulfilling a request moves no stock. One conditional UPDATE does it.
 */
export async function changeProjectMaterialRequestStatus(db: Database, pmrId: number, status: RequestStatusChange) {
  const [updated] = await db
    .update(projectMaterialRequest)
    .set({ PMRstatus: status })
    .where(and(eq(projectMaterialRequest.PMR_ID, pmrId), eq(projectMaterialRequest.PMRstatus, FROM_STATUS[status])))
    .returning();
  if (!updated) {
    const [existing] = await db.select({ status: projectMaterialRequest.PMRstatus }).from(projectMaterialRequest).where(eq(projectMaterialRequest.PMR_ID, pmrId));
    if (!existing) throw new NotFoundError("No project material request exists with that ID.", "REQUEST_NOT_FOUND");
    throw new ConflictError(`A ${existing.status} request cannot become ${status}.`, "REQUEST_STATUS_CONFLICT");
  }
  const lines = await db
    .select()
    .from(projectMaterialRequestsMaterial)
    .where(eq(projectMaterialRequestsMaterial.Project_material_request_id, pmrId))
    .orderBy(projectMaterialRequestsMaterial.Material_code);
  return toRequestDto(updated, lines);
}
