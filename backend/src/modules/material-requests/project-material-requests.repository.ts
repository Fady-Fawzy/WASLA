import { and, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import { material, projectMaterialRequest, projectMaterialRequestsMaterial } from "../../db/index.js";
import type { AuthState } from "../../middleware/authenticate.js";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../shared/errors/app-error.js";
import { countRows, offsetOf, toPage, type PageFilter } from "../../shared/http/pagination.js";
import { groupBy, toNumber } from "../../shared/utils/dto.js";
import { localIsoDate } from "../../shared/utils/dates.js";
import { lineKey } from "../material-movement/allocation.js";
import { requestCoverage, type LineProgress } from "../material-movement/movement.service.js";
import { assertProjectInProgress, ledProjectIds, lockProjectShared } from "../projects/projects.repository.js";

export interface ProjectMaterialRequestFilter extends PageFilter {
  projectId?: number;
  status?: string;
}

type RequestLine = typeof projectMaterialRequestsMaterial.$inferSelect;

const NO_PROGRESS: LineProgress = { coveredQuantity: 0, deliveredQuantity: 0, shortageQuantity: 0 };

/**
 * ProjectMaterialRequestDto (ENG-010), with its material lines. Each line also carries what the
 * automatic movement derived: covered, delivered and shortage quantity (none for a Rejected request).
 */
function toRequestDto(row: typeof projectMaterialRequest.$inferSelect, lines: RequestLine[], progress: Map<string, LineProgress>) {
  return {
    id: row.PMR_ID,
    status: row.PMRstatus,
    priority: row.PMRpriority,
    date: row.PMRdate,
    notes: row.PMRnotes,
    neededByDate: row.PMRneeded_by_date,
    projectId: row.Project_ID,
    items: lines.map((line) => ({
      materialCode: line.Material_code,
      quantity: toNumber(line.Quantity),
      ...(progress.get(lineKey(row.PMR_ID, line.Material_code)) ?? NO_PROGRESS),
    })),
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

  const progress = rows.length ? await requestCoverage(db) : new Map<string, LineProgress>();
  return toPage(rows.map((row) => toRequestDto(row, linesByRequest.get(row.PMR_ID) ?? [], progress)), total, filter);
}

/** A new request waits for the material administrator's decision. */
export const PMR_INITIAL_STATUS = "Pending";
export const PMR_PRIORITIES = ["Low", "Normal", "High", "Urgent"] as const;
export type PmrPriority = (typeof PMR_PRIORITIES)[number];

export interface NewProjectMaterialRequest {
  projectId: number;
  priority: PmrPriority;
  neededByDate: string;
  notes: string | null;
  items: { materialCode: string; quantity: number }[];
}

/**
 * ENG-011: the leader engineer of an In progress project asks for materials. The request is dated
 * today (the server's day) and starts Pending; it and its lines are written in one transaction.
 * Every material code must exist, and the needed-by date cannot be before today.
 */
export async function createProjectMaterialRequest(db: Database, actor: AuthState, input: NewProjectMaterialRequest) {
  return db.transaction(async (tx) => {
    const found = await lockProjectShared(tx, input.projectId);
    if (actor.role !== "Engineer" || actor.userId !== found.Leader_eng_id) {
      throw new ForbiddenError("Only the project's leader engineer can request materials for it.", "NOT_PROJECT_LEADER");
    }
    assertProjectInProgress(found.Pstatus);

    const today = localIsoDate();
    if (input.neededByDate < today) {
      throw new ValidationError({ neededByDate: ["The needed-by date cannot be in the past."] });
    }
    const codes = input.items.map((line) => line.materialCode);
    const known = await tx.select({ code: material.MAT_code }).from(material).where(inArray(material.MAT_code, codes));
    const missing = codes.filter((code) => !known.some((row) => row.code === code));
    if (missing.length) throw new NotFoundError(`No material exists with code ${missing.join(", ")}.`, "MATERIAL_NOT_FOUND");

    const [created] = await tx
      .insert(projectMaterialRequest)
      .values({
        PMRstatus: PMR_INITIAL_STATUS,
        PMRpriority: input.priority,
        PMRdate: today,
        PMRnotes: input.notes,
        PMRneeded_by_date: input.neededByDate,
        Project_ID: input.projectId,
      })
      .returning();
    const lines = await tx
      .insert(projectMaterialRequestsMaterial)
      .values(input.items.map((line) => ({ Project_material_request_id: created!.PMR_ID, Material_code: line.materialCode, Quantity: line.quantity.toFixed(3) })))
      .returning();
    return toRequestDto(created!, lines.sort((a, b) => a.Material_code.localeCompare(b.Material_code)), await requestCoverage(tx));
  });
}

/**
 * ADM-017 (BD-14 default): an administrator can only reject a Pending request. Approved and
 * Fulfilled are derived from the material that arrives (see material-movement); no stock moves here.
 * One conditional UPDATE does it.
 */
export async function rejectProjectMaterialRequest(db: Database, pmrId: number) {
  const [updated] = await db
    .update(projectMaterialRequest)
    .set({ PMRstatus: "Rejected" })
    .where(and(eq(projectMaterialRequest.PMR_ID, pmrId), eq(projectMaterialRequest.PMRstatus, "Pending")))
    .returning();
  if (!updated) {
    const [existing] = await db.select({ status: projectMaterialRequest.PMRstatus }).from(projectMaterialRequest).where(eq(projectMaterialRequest.PMR_ID, pmrId));
    if (!existing) throw new NotFoundError("No project material request exists with that ID.", "REQUEST_NOT_FOUND");
    throw new ConflictError(`A ${existing.status} request cannot become Rejected.`, "REQUEST_STATUS_CONFLICT");
  }
  const lines = await db
    .select()
    .from(projectMaterialRequestsMaterial)
    .where(eq(projectMaterialRequestsMaterial.Project_material_request_id, pmrId))
    .orderBy(projectMaterialRequestsMaterial.Material_code);
  return toRequestDto(updated, lines, await requestCoverage(db));
}
