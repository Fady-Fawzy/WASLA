import { z } from "zod";
import type { Database } from "../../config/database.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { idFilter, pageQueryFields, statusFilter } from "../../shared/http/pagination.js";
import { listWorkRequests } from "./work-requests.repository.js";

/**
 * CLIENT-001 for Administrators (every work request). Clients (their own requests only) come with
 * Phase 4; CLIENT-002 (create) and ADM-003 (decide) are not built yet.
 */
export function createWorkRequestsRouter({ getDb }: { getDb: () => Database }) {
  return createListRouter({
    getDb,
    roles: ["Administrator"],
    query: z.object({
      clientId: idFilter,
      status: statusFilter,
      q: z.string().trim().min(1).max(200).optional(),
      ...pageQueryFields(),
    }),
    load: listWorkRequests,
  });
}
