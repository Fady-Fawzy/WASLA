import { z } from "zod";
import type { Database } from "../../config/database.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { idFilter, pageQueryFields } from "../../shared/http/pagination.js";
import { TASK_STATUSES, listTasks } from "./tasks.repository.js";

/**
 * ENG-002, scoped to the viewer's role (Administrator, Engineer, Client). The Worker's own
 * assignment (WRK-001, `?workerUserId=`) and every task write are not built yet.
 */
export function createTasksRouter({ getDb }: { getDb: () => Database }) {
  return createListRouter({
    getDb,
    roles: ["Administrator", "Engineer", "Client"],
    adminTypes: ["general"],
    query: z.object({ projectId: idFilter, supervisorEngId: idFilter, status: z.enum(TASK_STATUSES).optional(), ...pageQueryFields() }),
    load: listTasks,
  });
}
