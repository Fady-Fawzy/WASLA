import { z } from "zod";
import type { Database } from "../../config/database.js";
import { requireAdminType, requireRole } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { positiveId } from "../../shared/http/fields.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { idFilter, pageQueryFields, statusFilter } from "../../shared/http/pagination.js";
import { WORK_REQUEST_DECISIONS, decideWorkRequest, listWorkRequests } from "./work-requests.repository.js";

const wrParams = z.object({ wrId: positiveId });
const decisionBody = z.strictObject({ status: z.enum(WORK_REQUEST_DECISIONS) });

/**
 * CLIENT-001: Administrators see every work request, Clients only their own. ADM-003 (decide) is
 * Administrators only. CLIENT-002 (create) is not built yet.
 */
export function createWorkRequestsRouter({ getDb }: { getDb: () => Database }) {
  const router = createListRouter({
    getDb,
    roles: ["Administrator", "Client"],
    adminTypes: ["general"],
    query: z.object({
      clientId: idFilter,
      status: statusFilter,
      q: z.string().trim().min(1).max(200).optional(),
      ...pageQueryFields(),
    }),
    load: listWorkRequests,
  });

  router.post("/:wrId/decision", requireRole("Administrator"), requireAdminType("general"), validateRequest({ params: wrParams, body: decisionBody }), async (req, res) => {
    const { wrId } = res.locals.validated!.params as z.output<typeof wrParams>;
    const { status } = req.body as z.output<typeof decisionBody>;
    res.status(200).json(await decideWorkRequest(getDb(), wrId, status));
  });

  return router;
}
