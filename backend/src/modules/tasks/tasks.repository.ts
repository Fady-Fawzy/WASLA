import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import { projectTask, userAccount, worker } from "../../db/index.js";
import type { AuthState } from "../../middleware/authenticate.js";
import { countRows, offsetOf, toPage, type PageFilter } from "../../shared/http/pagination.js";
import { groupBy } from "../../shared/utils/dto.js";
import { clientProjectIds, ledProjectIds } from "../projects/projects.repository.js";

/** A task is either being worked on or done; there is no Pending state. */
export const TASK_STATUSES = ["In progress", "Completed"] as const;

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

  const items = rows.map((row) =>
    toTaskDto(row.task, row.supervisorName, (byTask.get(row.task.PT_ID) ?? []).map(({ taskId: _taskId, ...w }) => w)),
  );
  return toPage(items, total, filter);
}
