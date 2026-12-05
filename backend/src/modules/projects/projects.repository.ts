import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import { clientQuotation, engineer, project, projectTask, userAccount, worker, workRequest } from "../../db/index.js";
import type { AuthState } from "../../middleware/authenticate.js";
import { ConflictError, NotFoundError, ValidationError } from "../../shared/errors/app-error.js";
import { countRows, offsetOf, toPage, type PageFilter } from "../../shared/http/pagination.js";
import { toNumber } from "../../shared/utils/dto.js";
import { localIsoDate } from "../../shared/utils/dates.js";

/** ProjectDto (API-DATA-CONTRACTS, CLIENT-005), with the lead engineer's name. DATE columns are already YYYY-MM-DD strings. */
function toProjectDto(row: typeof project.$inferSelect, leaderEngName: string | null) {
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
    leaderEngName,
    assignmentDate: row.Assignment_date,
    clientQuotationId: row.Client_quotation_id,
  };
}

/** IDs of the Client's projects: those whose accepted quotation answers one of their work requests. */
export function clientProjectIds(db: Pick<Database, "select">, clientId: number) {
  return db
    .select({ id: project.P_ID })
    .from(project)
    .innerJoin(clientQuotation, eq(clientQuotation.CQ_ID, project.Client_quotation_id))
    .innerJoin(workRequest, eq(workRequest.WR_ID, clientQuotation.Work_request_id))
    .where(eq(workRequest.Client_id, clientId));
}

/** IDs of the projects an Engineer leads. */
export function ledProjectIds(db: Database, engineerId: number) {
  return db.select({ id: project.P_ID }).from(project).where(eq(project.Leader_eng_id, engineerId));
}

/**
 * Which projects the viewer may see (CLIENT-005): Administrators all; Clients their own; Engineers
 * those they lead or supervise a task in; Workers the project of their assigned task. Any other
 * role sees none (fail closed).
 */
function projectScope(db: Database, viewer: AuthState): SQL | undefined {
  const me = viewer.userId;
  switch (viewer.role) {
    case "Administrator":
      return undefined;
    case "Client":
      return inArray(project.P_ID, clientProjectIds(db, me));
    case "Engineer": {
      const supervised = db.select({ id: projectTask.Project_ID }).from(projectTask).where(eq(projectTask.Supervisor_eng_id, me));
      return or(eq(project.Leader_eng_id, me), inArray(project.P_ID, supervised));
    }
    case "Worker": {
      const assigned = db
        .select({ id: projectTask.Project_ID })
        .from(projectTask)
        .innerJoin(worker, eq(worker.Task_ID, projectTask.PT_ID))
        .where(eq(worker.User_ID, me));
      return inArray(project.P_ID, assigned);
    }
    default:
      return sql`false`;
  }
}

export async function listProjects(db: Database, filter: PageFilter & { status?: string }, viewer: AuthState) {
  const where = and(projectScope(db, viewer), filter.status ? eq(project.Pstatus, filter.status) : undefined);
  const [total, rows] = await Promise.all([
    countRows(db, project, where),
    db
      .select({ project, leaderEngName: userAccount.Uname })
      .from(project)
      .leftJoin(userAccount, eq(userAccount.User_ID, project.Leader_eng_id))
      .where(where)
      .orderBy(project.P_ID)
      .limit(filter.pageSize)
      .offset(offsetOf(filter)),
  ]);
  return toPage(rows.map((row) => toProjectDto(row.project, row.leaderEngName)), total, filter);
}

/** The statuses an administrator can set on a project (BD-15 default, approved). */
export const PROJECT_STATUSES = ["In progress", "On hold", "Completed"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

async function leaderNameOf(tx: Tx, engineerId: number): Promise<string | null> {
  const [row] = await tx.select({ name: userAccount.Uname }).from(userAccount).where(eq(userAccount.User_ID, engineerId));
  return row?.name ?? null;
}

/** Refuses a leader who is not an Active Engineer; the engineer row is share-locked until commit. */
async function assertActiveEngineer(tx: Tx, engineerId: number) {
  const [row] = await tx
    .select({ status: userAccount.Uacc_status })
    .from(engineer)
    .innerJoin(userAccount, eq(userAccount.User_ID, engineer.User_ID))
    .where(eq(engineer.User_ID, engineerId))
    .for("share");
  if (!row) throw new NotFoundError("No engineer exists with that ID.", "ENGINEER_NOT_FOUND");
  if (row.status !== "Active") throw new ConflictError("Only an Active engineer can lead a project.", "ENGINEER_NOT_ACTIVE");
}

export interface NewProject {
  clientQuotationId: number;
  name: string;
  location: string;
  approvedBudget: number;
  startDate: string;
  targetDate: string;
  leaderEngId: number;
  assignmentDate: string;
}

/**
 * ADM-005 (BD-15 default): starts a project from an Accepted quotation that has no project yet. The
 * project begins In progress at 0%. The quotation row is locked, so two admins cannot both create
 * a project for it.
 */
export async function createProject(db: Database, input: NewProject) {
  return db.transaction(async (tx) => {
    const [quotation] = await tx
      .select({ status: clientQuotation.QCdecision_status })
      .from(clientQuotation)
      .where(eq(clientQuotation.CQ_ID, input.clientQuotationId))
      .for("update");
    if (!quotation) throw new NotFoundError("No quotation exists with that ID.", "QUOTATION_NOT_FOUND");
    if (quotation.status !== "Accepted") {
      throw new ConflictError(`Projects start only from Accepted quotations; this one is ${quotation.status}.`, "QUOTATION_NOT_ACCEPTED");
    }
    const [existing] = await tx.select({ id: project.P_ID }).from(project).where(eq(project.Client_quotation_id, input.clientQuotationId)).limit(1);
    if (existing) throw new ConflictError("This quotation already has a project.", "QUOTATION_HAS_PROJECT");
    await assertActiveEngineer(tx, input.leaderEngId);

    const [created] = await tx
      .insert(project)
      .values({
        Pname: input.name,
        Plocation: input.location,
        Papproved_budget: input.approvedBudget.toFixed(2),
        Pstatus: "In progress",
        Pcompletion_percent: "0",
        Pstart_date: input.startDate,
        Ptarget_date: input.targetDate,
        Pactual_end_date: null,
        Leader_eng_id: input.leaderEngId,
        Assignment_date: input.assignmentDate,
        Client_quotation_id: input.clientQuotationId,
      })
      .returning();
    return toProjectDto(created!, await leaderNameOf(tx, created!.Leader_eng_id));
  });
}

export interface ProjectPatch {
  leaderEngId?: number;
  targetDate?: string;
  status?: ProjectStatus;
}

/**
 * ENG-001, administrator part (BD-15 default): changes the leader (assigned today), the target
 * date or the status. Completing sets the actual end date to today; moving a Completed project
 * back clears it. The project row is locked while the change is checked and saved.
 */
export async function updateProject(db: Database, projectId: number, patch: ProjectPatch) {
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(project).where(eq(project.P_ID, projectId)).for("update");
    if (!current) throw new NotFoundError("No project exists with that ID.", "PROJECT_NOT_FOUND");

    const today = localIsoDate();
    const changes: Partial<typeof project.$inferInsert> = {};
    if (patch.leaderEngId !== undefined && patch.leaderEngId !== current.Leader_eng_id) {
      await assertActiveEngineer(tx, patch.leaderEngId);
      changes.Leader_eng_id = patch.leaderEngId;
      changes.Assignment_date = today;
    }
    if (patch.targetDate !== undefined) {
      if (patch.targetDate < current.Pstart_date) {
        throw new ValidationError({ targetDate: ["The target date cannot be before the project's start date."] });
      }
      changes.Ptarget_date = patch.targetDate;
    }
    if (patch.status !== undefined && patch.status !== current.Pstatus) {
      changes.Pstatus = patch.status;
      if (patch.status === "Completed") {
        if (today < current.Pstart_date) {
          throw new ValidationError({ status: ["A project cannot be completed before its start date."] });
        }
        changes.Pactual_end_date = today;
      } else if (current.Pstatus === "Completed") {
        changes.Pactual_end_date = null;
      }
    }

    if (!Object.keys(changes).length) return toProjectDto(current, await leaderNameOf(tx, current.Leader_eng_id));
    const [updated] = await tx.update(project).set(changes).where(eq(project.P_ID, projectId)).returning();
    return toProjectDto(updated!, await leaderNameOf(tx, updated!.Leader_eng_id));
  });
}
