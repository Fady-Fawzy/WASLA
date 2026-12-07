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

/** 0..100 with at most two decimals (NUMERIC(5,2)). */
const completionPercent = z
  .number({ error: "Completion must be a number from 0 to 100." })
  .finite()
  .min(0, "Completion must be 0 or more.")
  .max(100, "Completion must be 100 or less.");

const patchBody = z
  .strictObject({
    leaderEngId: positiveId.optional(),
    targetDate: isoDate.optional(),
    status: z.enum(PROJECT_STATUSES).optional(),
    completionPercent: completionPercent.optional(),
  })
  .refine((body) => Object.values(body).some((v) => v !== undefined), { message: "Change at least one field." });

const projectParams = z.object({ projectId: positiveId });

/**
 * CLIENT-005 (list), scoped to the viewer's role. ADM-005 (create from an Accepted quotation) is
 * Administrators only. ENG-001 (update): an Administrator changes the leader, target date, status
 * and completion; the project's leader engineer may change `completionPercent` only, on an In
 * progress project.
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

  router.patch(
    "/:projectId",
    requireRole("Administrator", "Engineer"),
    requireAdminType("general"),
    validateRequest({ params: projectParams, body: patchBody }),
    async (req, res) => {
      const { projectId } = res.locals.validated!.params as z.output<typeof projectParams>;
      res.status(200).json(await updateProject(getDb(), res.locals.auth!, projectId, req.body as z.output<typeof patchBody>));
    },
  );

  return router;
}
