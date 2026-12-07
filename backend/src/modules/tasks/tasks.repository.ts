import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import { administrator, project, projectTask, userAccount, worker } from "../../db/index.js";
import { ADMIN_TITLES, type AuthState } from "../../middleware/authenticate.js";
import { ConflictError, ForbiddenError, NotFoundError } from "../../shared/errors/app-error.js";
import { countRows, offsetOf, toPage, type PageFilter } from "../../shared/http/pagination.js";
import { groupBy } from "../../shared/utils/dto.js";
import {
  assertActiveEngineer,
  assertAdminOrLeader,
  assertProjectInProgress,
  clientProjectIds,
  ledProjectIds,
  lockProjectShared,
} from "../projects/projects.repository.js";
import { createMessages } from "../messages/messages.repository.js";

/** A task is either being worked on or done; there is no Pending state. */
export const TASK_STATUSES = ["In progress", "Completed"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export interface TaskListFilter extends PageFilter {
  projectId?: number;
  supervisorEngId?: number;
  status?: string;
}

interface AssignedWorker {
  userId: number;
  name: string;
  skills: string | null;
  availability: boolean;
  assignmentDate: string | null;
}

/** ProjectTaskDto (ENG-002), with the supervising engineer's name and the workers currently assigned to the task. */
function toTaskDto(row: typeof projectTask.$inferSelect, supervisorName: string | null, assignedWorkers: AssignedWorker[]) {
  return {
    id: row.PT_ID,
    name: row.PTname,
    description: row.PTdescription,
    startDate: row.PTstart_date,
    deadlineDate: row.PTdeadline_date,
    taskStatus: row.PTtask_status,
    supervisorEngId: row.Supervisor_eng_id,
    supervisorName,
    projectId: row.Project_ID,
    assignedWorkers,
  };
}

export type TaskDto = ReturnType<typeof toTaskDto>;

/**
 * Administrators see every task; Engineers the tasks they supervise or that are on a project they
 * lead; Clients the tasks on their own projects. Any other role sees none (fail closed).
 */
function taskScope(db: Database, viewer: AuthState): SQL | undefined {
  const me = viewer.userId;
  switch (viewer.role) {
    case "Administrator":
      return undefined;
    case "Engineer":
      return or(eq(projectTask.Supervisor_eng_id, me), inArray(projectTask.Project_ID, ledProjectIds(db, me)));
    case "Client":
      return inArray(projectTask.Project_ID, clientProjectIds(db, me));
    default:
      return sql`false`;
  }
}

type TaskRow = { task: typeof projectTask.$inferSelect; supervisorName: string | null };

/** Task DTOs for `rows`, each with its assigned workers (one extra query for all of them). */
async function toTaskDtos(db: Pick<Database, "select">, rows: TaskRow[]): Promise<TaskDto[]> {
  const assigned = rows.length
    ? await db
        .select({
          taskId: worker.Task_ID,
          userId: worker.User_ID,
          name: userAccount.Uname,
          skills: worker.Wskills,
          availability: worker.Wavailability,
          assignmentDate: worker.Assignment_date,
        })
        .from(worker)
        .innerJoin(userAccount, eq(userAccount.User_ID, worker.User_ID))
        .where(inArray(worker.Task_ID, rows.map((r) => r.task.PT_ID)))
        .orderBy(worker.User_ID)
    : [];
  const byTask = groupBy(assigned, (w) => w.taskId);
  return rows.map((row) =>
    toTaskDto(row.task, row.supervisorName, (byTask.get(row.task.PT_ID) ?? []).map(({ taskId: _taskId, ...w }) => w)),
  );
}

/** One task as the list's DTO, or null when it does not exist. */
export async function findTaskDto(db: Pick<Database, "select">, taskId: number): Promise<TaskDto | null> {
  const rows = await db
    .select({ task: projectTask, supervisorName: userAccount.Uname })
    .from(projectTask)
    .leftJoin(userAccount, eq(userAccount.User_ID, projectTask.Supervisor_eng_id))
    .where(eq(projectTask.PT_ID, taskId));
  return (await toTaskDtos(db, rows))[0] ?? null;
}

/** Tasks ordered by deadline, each with its assigned workers (one extra query for the page). */
export async function listTasks(db: Database, filter: TaskListFilter, viewer: AuthState) {
  const where = and(
    taskScope(db, viewer),
    filter.projectId ? eq(projectTask.Project_ID, filter.projectId) : undefined,
    filter.supervisorEngId ? eq(projectTask.Supervisor_eng_id, filter.supervisorEngId) : undefined,
    filter.status ? eq(projectTask.PTtask_status, filter.status) : undefined,
  );
  const [total, rows] = await Promise.all([
    countRows(db, projectTask, where),
    db
      .select({ task: projectTask, supervisorName: userAccount.Uname })
      .from(projectTask)
      .leftJoin(userAccount, eq(userAccount.User_ID, projectTask.Supervisor_eng_id))
      .where(where)
      .orderBy(projectTask.PTdeadline_date, projectTask.PT_ID)
      .limit(filter.pageSize)
      .offset(offsetOf(filter)),
  ]);
  return toPage(await toTaskDtos(db, rows), total, filter);
}

export interface NewTask {
  projectId: number;
  name: string;
  description: string | null;
  startDate: string;
  deadlineDate: string;
  taskStatus: TaskStatus;
  supervisorEngId: number;
}

/**
 * ENG-003: creates a task on an In progress project. Only an Administrator or the project's leader
 * engineer may; the supervisor must be an Active engineer. The project row is share-locked, so it
 * cannot be put on hold or completed between the check and the insert.
 */
export async function createTask(db: Database, actor: AuthState, input: NewTask) {
  return db.transaction(async (tx) => {
    const found = await lockProjectShared(tx, input.projectId);
    assertAdminOrLeader(actor, found.Leader_eng_id);
    assertProjectInProgress(found.Pstatus);
    await assertActiveEngineer(tx, input.supervisorEngId, "supervise a task");

    const [created] = await tx
      .insert(projectTask)
      .values({
        PTname: input.name,
        PTdescription: input.description,
        PTstart_date: input.startDate,
        PTdeadline_date: input.deadlineDate,
        PTtask_status: input.taskStatus,
        Supervisor_eng_id: input.supervisorEngId,
        Project_ID: input.projectId,
      })
      .returning({ id: projectTask.PT_ID });
    return (await findTaskDto(tx, created!.id))!;
  });
}

export interface TaskPatch {
  taskStatus?: TaskStatus;
  /** The site notes; null clears them. */
  description?: string | null;
}

/** Whoever may manage a task: an Administrator, the project's leader engineer or the task's supervisor. */
function assertCanManageTask(actor: AuthState, leaderEngId: number, supervisorEngId: number) {
  if (actor.role === "Administrator") return;
  if (actor.role === "Engineer" && (actor.userId === leaderEngId || actor.userId === supervisorEngId)) return;
  throw new ForbiddenError("Only an administrator, the project's leader engineer or the task's supervisor can change this task.", "NOT_TASK_MANAGER");
}

/**
 * ENG-004 and ENG-013: changes a task's status and/or description (site notes) on an In progress
 * project. Administrators, the project's leader engineer and the task's supervisor may. The task
 * row is locked while the change is checked and saved; the project row is share-locked.
 */
export async function updateTask(db: Database, actor: AuthState, taskId: number, patch: TaskPatch) {
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(projectTask).where(eq(projectTask.PT_ID, taskId)).for("update");
    if (!current) throw new NotFoundError("No task exists with that ID.", "TASK_NOT_FOUND");
    const found = await lockProjectShared(tx, current.Project_ID);
    assertCanManageTask(actor, found.Leader_eng_id, current.Supervisor_eng_id);
    assertProjectInProgress(found.Pstatus);

    const changes: Partial<typeof projectTask.$inferInsert> = {};
    if (patch.taskStatus !== undefined) changes.PTtask_status = patch.taskStatus;
    if (patch.description !== undefined) changes.PTdescription = patch.description;
    if (Object.keys(changes).length) await tx.update(projectTask).set(changes).where(eq(projectTask.PT_ID, taskId));
    return (await findTaskDto(tx, taskId))!;
  });
}

export interface WorkerRequest {
  count: number;
  skills: string | null;
  notes: string | null;
}

const SUBJECT_MAX = 255;
/** A subject that fits Message.Msubject whatever the task is called. */
const fitSubject = (subject: string) => (subject.length > SUBJECT_MAX ? `${subject.slice(0, SUBJECT_MAX - 1)}…` : subject);

/**
 * Asking for more workers on a task. There is no table for it, so it goes as a message from the
 * engineer to every Active Super or General Administrator (the admins who assign workers). Only the
 * project's leader or the task's supervisor may ask, on an In progress project and an unfinished task.
 */
export async function requestWorkers(db: Database, actor: AuthState, taskId: number, input: WorkerRequest) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ task: projectTask, leaderEngId: project.Leader_eng_id, projectName: project.Pname, projectStatus: project.Pstatus })
      .from(projectTask)
      .innerJoin(project, eq(project.P_ID, projectTask.Project_ID))
      .where(eq(projectTask.PT_ID, taskId))
      .for("share");
    if (!row) throw new NotFoundError("No task exists with that ID.", "TASK_NOT_FOUND");
    if (actor.role !== "Engineer" || (actor.userId !== row.leaderEngId && actor.userId !== row.task.Supervisor_eng_id)) {
      throw new ForbiddenError("Only the project's leader engineer or the task's supervisor can ask for more workers.", "NOT_TASK_MANAGER");
    }
    assertProjectInProgress(row.projectStatus);
    if (row.task.PTtask_status === "Completed") throw new ConflictError("This task is Completed, so it needs no more workers.", "TASK_COMPLETED");

    const admins = await tx
      .select({ id: administrator.User_ID })
      .from(administrator)
      .innerJoin(userAccount, eq(userAccount.User_ID, administrator.User_ID))
      .where(and(eq(userAccount.Uacc_status, "Active"), inArray(administrator.Atitle, [ADMIN_TITLES.super, ADMIN_TITLES.general])))
      .orderBy(administrator.User_ID);
    if (!admins.length) throw new ConflictError("No administrator is available to receive the request right now.", "NO_ADMIN_AVAILABLE");

    const body = [
      `${actor.account.name} asks for ${input.count} more ${input.count === 1 ? "worker" : "workers"} on task #${row.task.PT_ID} "${row.task.PTname}" (project "${row.projectName}").`,
      input.skills ? `Skills needed: ${input.skills}` : null,
      input.notes ? `Notes: ${input.notes}` : null,
    ]
      .filter(Boolean)
      .join("\n\n");
    const items = await createMessages(
      tx,
      admins.map((admin) => ({
        senderId: actor.userId,
        recipientId: admin.id,
        subject: fitSubject(`Worker request — ${row.task.PTname} (${input.count})`),
        body,
      })),
    );
    return { items, total: items.length };
  });
}
