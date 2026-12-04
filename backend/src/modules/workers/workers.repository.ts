import { eq } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import { project, projectTask, userAccount, worker } from "../../db/index.js";
import { ConflictError, NotFoundError } from "../../shared/errors/app-error.js";
import { findAccountById, toAccountDto } from "../users/account-repository.js";

export interface WorkerAssignment {
  /** The task to assign, or null to release the worker from their current task. */
  taskId: number | null;
  assignmentDate: string | null;
}

/**
 * ENG-005 (Administrator part): assigns a worker to a single task, or releases them.
 *
 * - Assigning needs an Active, available worker who holds no other task (release them first), and
 *   a task that is not Completed on a project that is In progress. The worker becomes unavailable.
 * - Releasing clears the task and date; the worker is available again if their account is Active.
 *
 * The worker row is locked, so two admins assigning the same worker cannot both succeed; the task
 * and its project are share-locked, so neither can change status before the assignment lands.
 */
export async function setWorkerAssignment(db: Database, workerId: number, input: WorkerAssignment) {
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

    if (input.taskId === null) {
      await tx
        .update(worker)
        .set({ Task_ID: null, Assignment_date: null, Wavailability: current.status === "Active" })
        .where(eq(worker.User_ID, workerId));
    } else {
      if (current.status !== "Active") throw new ConflictError("Only Active workers can be assigned to a task.", "WORKER_NOT_ACTIVE");
      if (current.taskId !== null && current.taskId !== input.taskId) {
        throw new ConflictError("This worker already holds another task. Release them from it first.", "WORKER_ALREADY_ASSIGNED");
      }
      if (current.taskId === null && !current.available) {
        throw new ConflictError("This worker is marked unavailable.", "WORKER_NOT_AVAILABLE");
      }

      const [task] = await tx
        .select({ status: projectTask.PTtask_status, projectStatus: project.Pstatus })
        .from(projectTask)
        .innerJoin(project, eq(project.P_ID, projectTask.Project_ID))
        .where(eq(projectTask.PT_ID, input.taskId))
        .for("share");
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

    return toAccountDto((await findAccountById(tx, workerId))!);
  });
}
