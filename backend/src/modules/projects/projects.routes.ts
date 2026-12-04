import { z } from "zod";
import type { Database } from "../../config/database.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { pageQueryFields, statusFilter } from "../../shared/http/pagination.js";
import { listProjects } from "./projects.repository.js";

/** CLIENT-005 for Administrators. Writes (ADM-005, ENG-001) wait on BD-15 and still answer 501. */
export function createProjectsRouter({ getDb }: { getDb: () => Database }) {
  return createListRouter({
    getDb,
    roles: ["Administrator"],
    query: z.object({ status: statusFilter, ...pageQueryFields() }),
    load: listProjects,
  });
}
