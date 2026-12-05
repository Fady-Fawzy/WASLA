import { z } from "zod";
import type { Database } from "../../config/database.js";
import { requireAdminType, requireRole } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { positiveId } from "../../shared/http/fields.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { idFilter, pageQueryFields, statusFilter } from "../../shared/http/pagination.js";
import {
  REQUEST_STATUS_CHANGES,
  changeProjectMaterialRequestStatus,
  listProjectMaterialRequests,
} from "./project-material-requests.repository.js";

const requestParams = z.object({ pmrId: positiveId });
const statusBody = z.strictObject({ status: z.enum(REQUEST_STATUS_CHANGES) });

/**
 * ENG-010: Administrators see every project material request, Engineers those for projects they
 * lead. Loaded whole, so it defaults to 100 rows. ADM-017 (status) is Administrators only. ENG-011
 * (create) is not built yet.
 */
export function createProjectMaterialRequestsRouter({ getDb }: { getDb: () => Database }) {
  const router = createListRouter({
    getDb,
    roles: ["Administrator", "Engineer"],
    adminTypes: ["material"],
    query: z.object({ projectId: idFilter, status: statusFilter, ...pageQueryFields(100) }),
    load: listProjectMaterialRequests,
  });

  router.patch("/:pmrId/status", requireRole("Administrator"), requireAdminType("material"), validateRequest({ params: requestParams, body: statusBody }), async (req, res) => {
    const { pmrId } = res.locals.validated!.params as z.output<typeof requestParams>;
    const { status } = req.body as z.output<typeof statusBody>;
    res.status(200).json(await changeProjectMaterialRequestStatus(getDb(), pmrId, status));
  });

  return router;
}
