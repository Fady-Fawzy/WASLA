import { z } from "zod";
import type { Database } from "../../config/database.js";
import { requireAdminType, requireRole } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { isoDate, nonNegativeMoney, positiveId, requiredText } from "../../shared/http/fields.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { pageQueryFields, statusFilter } from "../../shared/http/pagination.js";
import { PROJECT_STATUSES, createProject, listProjects, updateProject } from "./projects.repository.js";

const createBody = z
  .strictObject({
    clientQuotationId: positiveId,
    name: requiredText("Project name", 200),
    location: requiredText("Project location", 500),
    approvedBudget: nonNegativeMoney,
    startDate: isoDate,
    targetDate: isoDate,
    leaderEngId: positiveId,
    assignmentDate: isoDate,
  })
  .refine((body) => body.targetDate >= body.startDate, {
    path: ["targetDate"],
    message: "The target date cannot be before the start date.",
  });

const patchBody = z
  .strictObject({
    leaderEngId: positiveId.optional(),
    targetDate: isoDate.optional(),
    status: z.enum(PROJECT_STATUSES).optional(),
  })
  .refine((body) => Object.values(body).some((v) => v !== undefined), { message: "Change at least one field." });

const projectParams = z.object({ projectId: positiveId });

/**
 * CLIENT-005 (list), scoped to the viewer's role. ADM-005 (create from an Accepted quotation) and
 * the administrator part of ENG-001 (leader, target date, status) are Administrators only.
 */
export function createProjectsRouter({ getDb }: { getDb: () => Database }) {
  const router = createListRouter({
    getDb,
    roles: ["Administrator", "Client", "Engineer", "Worker"],
    query: z.object({ status: statusFilter, ...pageQueryFields() }),
    load: listProjects,
  });

  router.post("/", requireRole("Administrator"), requireAdminType("general"), validateRequest({ body: createBody }), async (req, res) => {
    res.status(201).json(await createProject(getDb(), req.body as z.output<typeof createBody>));
  });

  router.patch("/:projectId", requireRole("Administrator"), requireAdminType("general"), validateRequest({ params: projectParams, body: patchBody }), async (req, res) => {
    const { projectId } = res.locals.validated!.params as z.output<typeof projectParams>;
    res.status(200).json(await updateProject(getDb(), projectId, req.body as z.output<typeof patchBody>));
  });

  return router;
}
