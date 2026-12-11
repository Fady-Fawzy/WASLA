import { z } from "zod";
import type { Database } from "../../config/database.js";
import { requireAdminType, requireRole } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { isoDate, positiveId, positiveQuantity, requiredText } from "../../shared/http/fields.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { idFilter, pageQueryFields, statusFilter } from "../../shared/http/pagination.js";
import {
  PMR_PRIORITIES,
  createProjectMaterialRequest,
  listProjectMaterialRequests,
  rejectProjectMaterialRequest,
} from "./project-material-requests.repository.js";

const requestParams = z.object({ pmrId: positiveId });
/** Approved and Fulfilled follow the material that arrives; an administrator can only reject. */
const statusBody = z.strictObject({ status: z.enum(["Rejected"], { error: "Only Rejected can be set by hand." }) });

/**
 * The shape `validateProjectMaterialRequestInput` sends. `date` is accepted and ignored: the
 * server dates the request itself.
 */
const createBody = z.strictObject({
  projectId: positiveId,
  priority: z.enum(PMR_PRIORITIES, { error: "Choose Low, Normal, High or Urgent." }),
  date: isoDate.optional(),
  neededByDate: isoDate,
  notes: z
    .string()
    .trim()
    .max(2000, "Notes must be at most 2000 characters.")
    .nullish()
    .transform((v) => v || null),
  items: z
    .array(z.strictObject({ materialCode: requiredText("Material code", 50), quantity: positiveQuantity }))
    .min(1, "Add at least one material.")
    .max(100, "Add at most 100 materials.")
    .refine((items) => new Set(items.map((i) => i.materialCode)).size === items.length, "Each material can appear only once."),
});

/**
 * ENG-010: Administrators see every project material request, Engineers those for projects they
 * lead. Loaded whole, so it defaults to 100 rows. ADM-017 (status) is Administrators only. ENG-011
 * (create): the leader engineer of an In progress project asks for materials.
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
    res.status(200).json(await rejectProjectMaterialRequest(getDb(), pmrId));
  });

  router.post("/", requireRole("Engineer"), validateRequest({ body: createBody }), async (req, res) => {
    const { date: _date, ...input } = req.body as z.output<typeof createBody>;
    res.status(201).json(await createProjectMaterialRequest(getDb(), res.locals.auth!, input));
  });

  return router;
}
