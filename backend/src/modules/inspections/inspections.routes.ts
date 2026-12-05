import { z } from "zod";
import type { Database } from "../../config/database.js";
import { requireAdminType, requireRole } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { isoDate, nonNegativeMoney, positiveId, requiredText } from "../../shared/http/fields.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { idFilter, pageQueryFields, statusFilter } from "../../shared/http/pagination.js";
import { createInspection, listInspections } from "./inspections.repository.js";

const createBody = z.strictObject({
  projectId: positiveId,
  condEngineerId: positiveId,
  assignmentDate: isoDate,
  // A date-time with an offset, or a bare date (stored as midnight UTC; BD-11 time zone still open).
  date: z.union([z.iso.datetime({ offset: true }), isoDate], { error: "Use an ISO date or date-time." }).transform((v) => new Date(v)),
  description: requiredText("Description", 10_000),
  notes: z
    .string()
    .trim()
    .max(10_000)
    .nullish()
    .transform((v) => v || null),
  estimatedCost: nonNegativeMoney,
  status: requiredText("Status", 50).default("Scheduled"),
  workRequestIds: z
    .array(positiveId)
    .max(50)
    .default([])
    .refine((ids) => new Set(ids).size === ids.length, "Each work request can be linked only once."),
});

/** ENG-006 (list), scoped to the viewer's role, and ADM-006 (schedule) for Administrators. ENG-007 (update) is not built yet. */
export function createInspectionsRouter({ getDb }: { getDb: () => Database }) {
  const router = createListRouter({
    getDb,
    roles: ["Administrator", "Engineer", "Client"],
    adminTypes: ["general"],
    query: z.object({
      projectId: idFilter,
      workRequestId: idFilter,
      condEngineerId: idFilter,
      status: statusFilter,
      ...pageQueryFields(),
    }),
    load: listInspections,
  });

  router.post("/", requireRole("Administrator"), requireAdminType("general"), validateRequest({ body: createBody }), async (req, res) => {
    res.status(201).json(await createInspection(getDb(), req.body as z.output<typeof createBody>));
  });

  return router;
}
