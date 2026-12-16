import { and, count, eq, inArray, isNotNull, or, sql, type SQL } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import {
  clientQuotation,
  engineer,
  materialTransfer,
  payment,
  paymentProject,
  project,
  projectMaterialRequest,
  projectTask,
  siteInspection,
  transferringDetails,
  userAccount,
  worker,
  workRequest,
} from "../../db/index.js";
import type { AuthState } from "../../middleware/authenticate.js";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../shared/errors/app-error.js";
import { countRows, offsetOf, toPage, type PageFilter } from "../../shared/http/pagination.js";
import { toNumber } from "../../shared/utils/dto.js";
import { UNFINISHED_INSPECTION_STATUSES } from "../../shared/constants/domain.js";
import { localIsoDate } from "../../shared/utils/dates.js";

/** ProjectDto (API-DATA-CONTRACTS, CLIENT-005), with the lead engineer's name. DATE columns are already YYYY-MM-DD strings. */
export function toProjectDto(row: typeof project.$inferSelect, leaderEngName: string | null) {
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
 * those they lead, supervise a task in or conduct an inspection on (read-only unless they lead
 * it); Workers the project of their assigned task. Any other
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
      const inspecting = db
        .select({ id: siteInspection.P_ID })
        .from(siteInspection)
        .where(and(eq(siteInspection.Cond_Engineer_ID, me), isNotNull(siteInspection.P_ID)));
      return or(eq(project.Leader_eng_id, me), inArray(project.P_ID, supervised), inArray(project.P_ID, inspecting));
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

/**
 * Refuses an engineer who is missing or not Active; the engineer row is share-locked until commit.
 * `duty` finishes the sentence "Only an Active engineer can ..." in the 409 message.
 */
export async function assertActiveEngineer(tx: Tx, engineerId: number, duty = "lead a project") {
  const [row] = await tx
    .select({ status: userAccount.Uacc_status })
    .from(engineer)
    .innerJoin(userAccount, eq(userAccount.User_ID, engineer.User_ID))
    .where(eq(engineer.User_ID, engineerId))
    .for("share");
  if (!row) throw new NotFoundError("No engineer exists with that ID.", "ENGINEER_NOT_FOUND");
  if (row.status !== "Active") throw new ConflictError(`Only an Active engineer can ${duty}.`, "ENGINEER_NOT_ACTIVE");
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
  /** 0..100. The only field the leader engineer may change. */
  completionPercent?: number;
}

/** "2 material requests, 1 site inspection": the open work as words, or "" when there is none. */
function describeOpenWork(counts: readonly [number, string, string][]) {
  return counts
    .filter(([n]) => n > 0)
    .map(([n, one, many]) => `${n} ${n === 1 ? one : many}`)
    .join(", ");
}

/**
 * What still has to be finished before the project can be completed: pending or approved material
 * requests, unfinished site inspections, tasks in progress, pending or approved transfers into or out
 * of the project, and pending client payments. Returns the words for a 409 message, "" when nothing is open.
 */
export async function describeProjectOpenWork(tx: Tx, projectId: number) {
  const one = async (query: PromiseLike<{ n: number }[]>) => (await query)[0]?.n ?? 0;
  const requests = await one(tx.select({ n: count() }).from(projectMaterialRequest).where(and(eq(projectMaterialRequest.Project_ID, projectId), inArray(projectMaterialRequest.PMRstatus, ["Pending", "Approved"]))));
  const inspections = await one(tx.select({ n: count() }).from(siteInspection).where(and(eq(siteInspection.P_ID, projectId), inArray(siteInspection.SIstatus, UNFINISHED_INSPECTION_STATUSES))));
  const tasks = await one(tx.select({ n: count() }).from(projectTask).where(and(eq(projectTask.Project_ID, projectId), eq(projectTask.PTtask_status, "In progress"))));
  const transfers = await one(
    tx
      .select({ n: count() })
      .from(materialTransfer)
      .innerJoin(transferringDetails, eq(transferringDetails.Material_transfer_ID, materialTransfer.MT_ID))
      .where(and(inArray(materialTransfer.MTstatus, ["Pending", "Approved"]), or(eq(transferringDetails.Source_project, projectId), eq(transferringDetails.Destination_project, projectId)))),
  );
  const payments = await one(
    tx
      .select({ n: count() })
      .from(payment)
      .innerJoin(paymentProject, eq(paymentProject.PAY_ref, payment.PAY_ref))
      .where(and(eq(paymentProject.Project_ID, projectId), eq(payment.PAYstatus, "Pending"))),
  );
  return describeOpenWork([
    [requests, "material request", "material requests"],
    [inspections, "site inspection", "site inspections"],
    [tasks, "task in progress", "tasks in progress"],
    [transfers, "transfer", "transfers"],
    [payments, "pending payment", "pending payments"],
  ]);
}

/**
 * ENG-001 (BD-15 default). An Administrator changes the leader (assigned today), the target date,
 * the status or the completion percentage. Completing needs no open work (see
 * `describeProjectOpenWork`), sets the actual end date to today and the completion to 100%. A Completed
 * project's status never changes again (409 PROJECT_COMPLETED) and it stays at 100%. The
 * project's leader engineer may change the completion percentage only, and only while the project is In progress. The project row is locked while the
 * change is checked and saved.
 */
export async function updateProject(db: Database, actor: AuthState, projectId: number, patch: ProjectPatch) {
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(project).where(eq(project.P_ID, projectId)).for("update");
    if (!current) throw new NotFoundError("No project exists with that ID.", "PROJECT_NOT_FOUND");

    if (actor.role !== "Administrator") {
      // Fail closed: anything but the leader changing only the completion percentage is refused.
      const onlyCompletion = Object.entries(patch).every(([key, value]) => key === "completionPercent" || value === undefined);
      if (actor.role !== "Engineer" || current.Leader_eng_id !== actor.userId || !onlyCompletion) {
        throw new ForbiddenError("Only an administrator can change this; the leader engineer may update the completion percentage.", "PROJECT_UPDATE_FORBIDDEN");
      }
      assertProjectInProgress(current.Pstatus);
    }

    if (current.Pstatus === "Completed" && patch.status !== undefined && patch.status !== "Completed") {
      throw new ConflictError("A completed project cannot be reopened or put on hold.", "PROJECT_COMPLETED");
    }

    const today = localIsoDate();
    const changes: Partial<typeof project.$inferInsert> = {};
    if (patch.leaderEngId !== undefined && patch.leaderEngId !== current.Leader_eng_id) {
      await assertActiveEngineer(tx, patch.leaderEngId);
      changes.Leader_eng_id = patch.leaderEngId;
      changes.Assignment_date = today;
    }
    if (patch.completionPercent !== undefined) {
      if ((patch.status ?? current.Pstatus) === "Completed" && patch.completionPercent !== 100) {
        throw new ValidationError({ completionPercent: ["A completed project is 100% complete."] });
      }
      changes.Pcompletion_percent = patch.completionPercent.toFixed(2);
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
        const open = await describeProjectOpenWork(tx, projectId);
        if (open) throw new ConflictError(`Finish or close these first: ${open}.`, "PROJECT_HAS_OPEN_WORK");
        changes.Pactual_end_date = today;
        // A completed project is fully done, whatever percentage was last reported.
        changes.Pcompletion_percent = "100.00";
      }
    }

    if (!Object.keys(changes).length) return toProjectDto(current, await leaderNameOf(tx, current.Leader_eng_id));
    const [updated] = await tx.update(project).set(changes).where(eq(project.P_ID, projectId)).returning();
    return toProjectDto(updated!, await leaderNameOf(tx, updated!.Leader_eng_id));
  });
}

/**
 * Locks a project row (share) for the length of the transaction, so its status cannot change
 * between the check and the write, and returns it. 404 when it does not exist.
 */
export async function lockProjectShared(tx: Tx, projectId: number) {
  const [row] = await tx.select().from(project).where(eq(project.P_ID, projectId)).for("share");
  if (!row) throw new NotFoundError("No project exists with that ID.", "PROJECT_NOT_FOUND");
  return row;
}

/** Operational writes on a project (tasks, stock, requests, inspections) need it In progress. */
export function assertProjectInProgress(status: string) {
  if (status !== "In progress") {
    throw new ConflictError(`Changes are only allowed on In progress projects; this one is ${status}.`, "PROJECT_NOT_IN_PROGRESS");
  }
}

/** Only an Administrator or the project's leader engineer may go on (the route has checked the admin type). */
export function assertAdminOrLeader(actor: AuthState, leaderEngId: number) {
  if (actor.role === "Administrator") return;
  if (actor.role === "Engineer" && actor.userId === leaderEngId) return;
  throw new ForbiddenError("Only the project's leader engineer or an administrator can do this.", "NOT_PROJECT_LEADER");
}

/** One project as a DTO, or null when it does not exist. */
export async function findProjectDto(db: Pick<Database, "select">, projectId: number) {
  const [row] = await db
    .select({ project, leaderEngName: userAccount.Uname })
    .from(project)
    .leftJoin(userAccount, eq(userAccount.User_ID, project.Leader_eng_id))
    .where(eq(project.P_ID, projectId));
  return row ? toProjectDto(row.project, row.leaderEngName) : null;
}
