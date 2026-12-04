import { and, eq, exists, inArray, or, sql, type SQL } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import { engineer, project, siteInspection, userAccount, workRequest, workRequestSiteInspection } from "../../db/index.js";
import type { AuthState } from "../../middleware/authenticate.js";
import { ConflictError, NotFoundError } from "../../shared/errors/app-error.js";
import { clientProjectIds, ledProjectIds } from "../projects/projects.repository.js";
import { countRows, offsetOf, toPage, type PageFilter } from "../../shared/http/pagination.js";
import { groupBy, toIso, toNumber } from "../../shared/utils/dto.js";

export interface InspectionListFilter extends PageFilter {
  projectId?: number;
  workRequestId?: number;
  condEngineerId?: number;
  status?: string;
}

/** SiteInspectionDto (ENG-006). `workRequestIds` comes from WorkRequestSiteInspection. */
function toInspectionDto(row: typeof siteInspection.$inferSelect, workRequestIds: number[]) {
  return {
    id: row.SI_ID,
    date: toIso(row.SIdate),
    description: row.SIdescription,
    notes: row.SInotes,
    estimatedCost: toNumber(row.SIestimated_cost),
    status: row.SIstatus,
    condEngineerId: row.Cond_Engineer_ID,
    assignmentDate: row.Assignment_date,
    projectId: row.P_ID,
    workRequestIds,
  };
}

/**
 * Which inspections the viewer may see (ENG-006): Administrators all; Engineers those they conduct
 * or that are on a project they lead; Clients those on their projects or linked to one of their
 * work requests. Any other role sees none (fail closed).
 */
function inspectionScope(db: Database, viewer: AuthState): SQL | undefined {
  const me = viewer.userId;
  switch (viewer.role) {
    case "Administrator":
      return undefined;
    case "Engineer":
      return or(eq(siteInspection.Cond_Engineer_ID, me), inArray(siteInspection.P_ID, ledProjectIds(db, me)));
    case "Client": {
      const linkedToOwnRequest = exists(
        db
          .select({ one: sql`1` })
          .from(workRequestSiteInspection)
          .innerJoin(workRequest, eq(workRequest.WR_ID, workRequestSiteInspection.WR_ID))
          .where(and(eq(workRequestSiteInspection.SI_ID, siteInspection.SI_ID), eq(workRequest.Client_id, me))),
      );
      return or(inArray(siteInspection.P_ID, clientProjectIds(db, me)), linkedToOwnRequest);
    }
    default:
      return sql`false`;
  }
}

export async function listInspections(db: Database, filter: InspectionListFilter, viewer: AuthState) {
  const linkedTo = (workRequestId: number) =>
    exists(
      db
        .select({ one: sql`1` })
        .from(workRequestSiteInspection)
        .where(and(eq(workRequestSiteInspection.SI_ID, siteInspection.SI_ID), eq(workRequestSiteInspection.WR_ID, workRequestId))),
    );
  const where = and(
    inspectionScope(db, viewer),
    filter.projectId ? eq(siteInspection.P_ID, filter.projectId) : undefined,
    filter.condEngineerId ? eq(siteInspection.Cond_Engineer_ID, filter.condEngineerId) : undefined,
    filter.status ? eq(siteInspection.SIstatus, filter.status) : undefined,
    filter.workRequestId ? linkedTo(filter.workRequestId) : undefined,
  );

  const [total, rows] = await Promise.all([
    countRows(db, siteInspection, where),
    db
      .select()
      .from(siteInspection)
      .where(where)
      .orderBy(siteInspection.SIdate, siteInspection.SI_ID)
      .limit(filter.pageSize)
      .offset(offsetOf(filter)),
  ]);

  // One query for every work-request link on this page (no N+1).
  const links = rows.length
    ? await db
        .select()
        .from(workRequestSiteInspection)
        .where(inArray(workRequestSiteInspection.SI_ID, rows.map((r) => r.SI_ID)))
        .orderBy(workRequestSiteInspection.WR_ID)
    : [];
  const linksBySi = groupBy(links, (link) => link.SI_ID);

  const items = rows.map((row) => toInspectionDto(row, (linksBySi.get(row.SI_ID) ?? []).map((l) => l.WR_ID)));
  return toPage(items, total, filter);
}

export interface NewInspection {
  projectId: number;
  condEngineerId: number;
  assignmentDate: string;
  date: Date;
  description: string;
  notes: string | null;
  estimatedCost: number;
  status: string;
  workRequestIds: number[];
}

/**
 * ADM-006: schedules an inspection on an existing project, conducted by an Active Engineer, and
 * links it to the given work requests. The inspection and its links are written in one transaction.
 */
export async function createInspection(db: Database, input: NewInspection) {
  return db.transaction(async (tx) => {
    // A transaction runs on one connection, so these checks run one after another.
    const [foundProject] = await tx.select({ id: project.P_ID }).from(project).where(eq(project.P_ID, input.projectId)).limit(1);
    if (!foundProject) throw new NotFoundError("No project exists with that ID.", "PROJECT_NOT_FOUND");

    const [conductor] = await tx
      .select({ status: userAccount.Uacc_status })
      .from(engineer)
      .innerJoin(userAccount, eq(userAccount.User_ID, engineer.User_ID))
      .where(eq(engineer.User_ID, input.condEngineerId))
      .limit(1);
    if (!conductor) throw new NotFoundError("No engineer exists with that ID.", "ENGINEER_NOT_FOUND");
    if (conductor.status !== "Active") {
      throw new ConflictError("The conducting engineer's account must be Active.", "ENGINEER_NOT_ACTIVE");
    }

    const foundRequests = input.workRequestIds.length
      ? await tx.select({ id: workRequest.WR_ID }).from(workRequest).where(inArray(workRequest.WR_ID, input.workRequestIds))
      : [];
    const missing = input.workRequestIds.filter((id) => !foundRequests.some((wr) => wr.id === id));
    if (missing.length) {
      throw new NotFoundError(`No work request exists with ID ${missing.join(", ")}.`, "WORK_REQUEST_NOT_FOUND");
    }

    const [created] = await tx
      .insert(siteInspection)
      .values({
        SIdate: input.date,
        SIdescription: input.description,
        SInotes: input.notes,
        SIestimated_cost: input.estimatedCost.toFixed(2),
        SIstatus: input.status,
        Cond_Engineer_ID: input.condEngineerId,
        Assignment_date: input.assignmentDate,
        P_ID: input.projectId,
      })
      .returning();
    if (input.workRequestIds.length) {
      await tx
        .insert(workRequestSiteInspection)
        .values(input.workRequestIds.map((WR_ID) => ({ SI_ID: created!.SI_ID, WR_ID })));
    }
    return toInspectionDto(created!, [...input.workRequestIds].sort((a, b) => a - b));
  });
}
