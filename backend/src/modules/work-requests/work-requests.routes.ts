import { z } from "zod";
import type { Database } from "../../config/database.js";
import { requireAdminType, requireRole } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { positiveId, requiredText } from "../../shared/http/fields.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { idFilter, pageQueryFields, statusFilter } from "../../shared/http/pagination.js";
import {
  WORK_REQUEST_DECISIONS,
  cancelWorkRequest,
  createWorkRequest,
  decideWorkRequest,
  listWorkRequests,
  updateWorkRequest,
} from "./work-requests.repository.js";

const wrParams = z.object({ wrId: positiveId });
const decisionBody = z.strictObject({ status: z.enum(WORK_REQUEST_DECISIONS) });

const requestFields = {
  title: requiredText("Request title", 200),
  description: requiredText("Request description", 10_000),
  siteAddress: requiredText("Site address", 500),
};
const createBody = z.strictObject(requestFields);
const patchBody = z
  .strictObject({ title: requestFields.title.optional(), description: requestFields.description.optional(), siteAddress: requestFields.siteAddress.optional() })
  .refine((body) => Object.values(body).some((v) => v !== undefined), { message: "Change at least one field." });

/**
 * CLIENT-001: Administrators see every work request, Clients only their own. ADM-003 (decide) is
 * Administrators only. CLIENT-002: a Client submits a request (the server sets the client, time and
 * Pending status), and edits or cancels their own while it is Pending and has no quotation.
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

  router.post("/", requireRole("Client"), validateRequest({ body: createBody }), async (req, res) => {
    res.status(201).json(await createWorkRequest(getDb(), res.locals.auth!.userId, req.body as z.output<typeof createBody>));
  });

  router.patch("/:wrId", requireRole("Client"), validateRequest({ params: wrParams, body: patchBody }), async (req, res) => {
    const { wrId } = res.locals.validated!.params as z.output<typeof wrParams>;
    res.status(200).json(await updateWorkRequest(getDb(), wrId, res.locals.auth!.userId, req.body as z.output<typeof patchBody>));
  });

  router.post("/:wrId/cancel", requireRole("Client"), validateRequest({ params: wrParams }), async (_req, res) => {
    const { wrId } = res.locals.validated!.params as z.output<typeof wrParams>;
    res.status(200).json(await cancelWorkRequest(getDb(), wrId, res.locals.auth!.userId));
  });

  return router;
}
