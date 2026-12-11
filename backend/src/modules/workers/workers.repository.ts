import { and, eq, inArray } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import { project, projectTask, userAccount, worker } from "../../db/index.js";
import type { AuthState } from "../../middleware/authenticate.js";
import { ConflictError, ForbiddenError, NotFoundError } from "../../shared/errors/app-error.js";
import { createMessages } from "../messages/messages.repository.js";
import { assertProjectInProgress, findProjectDto } from "../projects/projects.repository.js";
import { findTaskDto } from "../tasks/tasks.repository.js";
import { findAccountById, toAccountDto, toDirectoryDto } from "../users/account-repository.js";

export interface WorkerAssignment {
  /** The task to assign, or null to release the worker from their current task. */
  taskId: number | null;
  assignmentDate: string | null;
}

/**
 * ENG-005: assigns a worker to a single task, or releases them. An Administrator may do either; so
 * may the leader engineer of the task's project (to release, of the worker's current task's project).
 *
 * - Assigning needs an Active, available worker who holds no other task (release them first), and
 *   a task that is not Completed on a project that is In progress. The worker becomes unavailable.
 * - Releasing clears the task and date; the worker is available again if their account is Active.
 *   An engineer can release only a worker who holds a task on a project they lead, and only while
 *   that project is In progress.
 *
 * The worker row is locked, so two people assigning the same worker cannot both succeed; the task
 * and its project are share-locked, so neither can change status before the assignment lands.
 */
export async function setWorkerAssignment(db: Database, actor: AuthState, workerId: number, input: WorkerAssignment) {
  if (actor.role !== "Administrator" && actor.role !== "Engineer") {
    throw new ForbiddenError("Only administrators and engineers can assign workers.", "ROLE_FORBIDDEN");
  }
  const isEngineer = actor.role === "Engineer";
  return db.transaction(async (tx) => {
    // Lock only the worker row (PostgreSQL rejects a schema-qualified `FOR UPDATE OF`), then read
    // the account status it belongs to.
    const [locked] = await tx
      .select({ taskId: worker.Task_ID, available: worker.Wavailability })
      .from(worker)
      .where(eq(worker.User_ID, workerId))
      .for("update");
    if (!locked) throw new NotFoundError("No worker exists with that ID.", "WORKER_NOT_FOUND");
    // Worker.User_ID is a foreign key to UserAccount, so the account row exists.
    const [account] = await tx.select({ status: userAccount.Uacc_status }).from(userAccount).where(eq(userAccount.User_ID, workerId));
    const current = { ...locked, status: account!.status };

    /** The task (and its project) share-locked, with the leader and status the checks need. */
    const loadTask = async (taskId: number) => {
      const [task] = await tx
        .select({ status: projectTask.PTtask_status, projectStatus: project.Pstatus, leaderEngId: project.Leader_eng_id })
        .from(projectTask)
        .innerJoin(project, eq(project.P_ID, projectTask.Project_ID))
        .where(eq(projectTask.PT_ID, taskId))
        .for("share");
      return task;
    };
    const assertLeads = (leaderEngId: number) => {
      if (leaderEngId !== actor.userId) {
        throw new ForbiddenError("Only an administrator or the project's leader engineer can assign or release this worker.", "NOT_PROJECT_LEADER");
      }
    };

    if (input.taskId === null) {
      if (isEngineer) {
        if (current.taskId === null) throw new ConflictError("This worker holds no task to release.", "WORKER_NOT_ASSIGNED");
        const held = await loadTask(current.taskId);
        assertLeads(held!.leaderEngId);
        assertProjectInProgress(held!.projectStatus);
      }
      await tx
        .update(worker)
        .set({ Task_ID: null, Assignment_date: null, Wavailability: current.status === "Active" })
        .where(eq(worker.User_ID, workerId));
    } else {
      // An engineer's authority comes from the target task's project, so it is checked first.
      let task = isEngineer ? await loadTask(input.taskId) : undefined;
      if (isEngineer) {
        if (!task) throw new NotFoundError("No task exists with that ID.", "TASK_NOT_FOUND");
        assertLeads(task.leaderEngId);
      }

      if (current.status !== "Active") throw new ConflictError("Only Active workers can be assigned to a task.", "WORKER_NOT_ACTIVE");
      if (current.taskId !== null && current.taskId !== input.taskId) {
        throw new ConflictError("This worker already holds another task. Release them from it first.", "WORKER_ALREADY_ASSIGNED");
      }
      if (current.taskId === null && !current.available) {
        throw new ConflictError("This worker is marked unavailable.", "WORKER_NOT_AVAILABLE");
      }

      task ??= await loadTask(input.taskId);
      if (!task) throw new NotFoundError("No task exists with that ID.", "TASK_NOT_FOUND");
      if (task.status === "Completed") throw new ConflictError("Workers cannot be assigned to a Completed task.", "TASK_COMPLETED");
      if (task.projectStatus !== "In progress") {
        throw new ConflictError(`Workers can only be assigned on In progress projects; this one is ${task.projectStatus}.`, "PROJECT_NOT_IN_PROGRESS");
      }

      await tx
        .update(worker)
        .set({ Task_ID: input.taskId, Assignment_date: input.assignmentDate, Wavailability: false })
        .where(eq(worker.User_ID, workerId));
    }

    // An engineer sees the worker as the directory shows them: no salary.
    const dto = toAccountDto((await findAccountById(tx, workerId))!);
    return isEngineer ? toDirectoryDto(dto) : dto;
  });
}

/**
 * WRK-002: the signed-in worker's own assignment: their account, the task they hold (null when
 * none), its project, the task's supervisor and the project's leader (without salaries), and
 * whether the view is read-only (no task, the task is Completed, or the project is not In progress).
 */
export async function getOwnAssignment(db: Database, workerId: number) {
  const account = await findAccountById(db, workerId);
  if (!account?.worker) throw new NotFoundError("No worker exists with that ID.", "WORKER_NOT_FOUND");
  const empty = { worker: toAccountDto(account), assignedTask: null, project: null, supervisor: null, mainEngineer: null, isReadOnly: true };
  const taskId = account.worker.Task_ID;
  if (taskId === null) return empty;

  const assignedTask = await findTaskDto(db, taskId);
  if (!assignedTask) return empty;
  const [foundProject, supervisor] = await Promise.all([
    findProjectDto(db, assignedTask.projectId),
    findAccountById(db, assignedTask.supervisorEngId),
  ]);
  const mainEngineer = foundProject ? await findAccountById(db, foundProject.leaderEngId) : null;
  return {
    worker: toAccountDto(account),
    assignedTask,
    project: foundProject,
    supervisor: supervisor ? toDirectoryDto(toAccountDto(supervisor)) : null,
    mainEngineer: mainEngineer ? toDirectoryDto(toAccountDto(mainEngineer)) : null,
    isReadOnly: assignedTask.taskStatus === "Completed" || foundProject?.status !== "In progress",
  };
}

export interface TaskReport {
  taskId: number;
  kind: "completed" | "problem";
  details: string;
}

const SUBJECT_MAX = 255;
const fitSubject = (subject: string) => (subject.length > SUBJECT_MAX ? `${subject.slice(0, SUBJECT_MAX - 1)}…` : subject);

/**
 * A worker reports completed work or a problem on the task they hold. There is no report table, so
 * it is stored as a message from the worker to the task's supervisor and, when different, to the
 * project's leader engineer (whichever of them are Active). The worker row is share-locked, so they
 * cannot be released from the task between the check and the message.
 */
export async function reportTask(db: Database, actor: AuthState, input: TaskReport) {
  return db.transaction(async (tx) => {
    const [mine] = await tx.select({ taskId: worker.Task_ID }).from(worker).where(eq(worker.User_ID, actor.userId)).for("share");
    if (!mine || mine.taskId === null || mine.taskId !== input.taskId) {
      throw new ForbiddenError("You can only report on the task you are currently assigned to.", "TASK_NOT_ASSIGNED");
    }
    const [row] = await tx
      .select({ task: projectTask, projectName: project.Pname, projectStatus: project.Pstatus, leaderEngId: project.Leader_eng_id })
      .from(projectTask)
      .innerJoin(project, eq(project.P_ID, projectTask.Project_ID))
      .where(eq(projectTask.PT_ID, input.taskId))
      .for("share");
    if (!row) throw new NotFoundError("No task exists with that ID.", "TASK_NOT_FOUND");
    if (row.task.PTtask_status === "Completed") throw new ConflictError("This task is already Completed.", "TASK_COMPLETED");
    assertProjectInProgress(row.projectStatus);

    const wanted = [...new Set([row.task.Supervisor_eng_id, row.leaderEngId])];
    const recipients = await tx
      .select({ id: userAccount.User_ID })
      .from(userAccount)
      .where(and(inArray(userAccount.User_ID, wanted), eq(userAccount.Uacc_status, "Active")))
      .orderBy(userAccount.User_ID);
    if (!recipients.length) throw new ConflictError("Neither your supervisor nor the project's leader engineer is available to receive the report.", "NO_RECIPIENT_AVAILABLE");

    const subject = input.kind === "completed" ? `Task report: completed — ${row.task.PTname}` : `Task problem — ${row.task.PTname}`;
    const body = `${input.details}\n\n— ${actor.account.name}, on task #${row.task.PT_ID} "${row.task.PTname}" (project "${row.projectName}")`;
    const items = await createMessages(
      tx,
      recipients.map((recipient) => ({ senderId: actor.userId, recipientId: recipient.id, subject: fitSubject(subject), body })),
    );
    return { items, total: items.length };
  });
}
