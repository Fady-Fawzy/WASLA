import { Router } from "express";
import { z } from "zod";
import type { Database } from "../../config/database.js";
import { requireAdminType, requireAuth, requireRole } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { isoDate, positiveId } from "../../shared/http/fields.js";
import { setWorkerAssignment } from "./workers.repository.js";

const workerParams = z.object({ workerUserId: positiveId });
const assignmentBody = z
  .strictObject({
    taskId: positiveId.nullable(),
    assignmentDate: isoDate.nullish().transform((v) => v ?? null),
  })
  .refine((body) => body.taskId === null || body.assignmentDate !== null, {
    path: ["assignmentDate"],
    message: "Give the assignment date when assigning a task.",
  })
  .transform((body) => (body.taskId === null ? { taskId: null, assignmentDate: null } : body));

/**
 * ENG-005: assign or release a worker's single task. Administrators only for now; the Main
 * Engineer's access waits for the engineer dashboard work.
 */
export function createWorkersRouter({ getDb }: { getDb: () => Database }) {
  const router = Router();
  router.use(requireAuth(getDb), requireRole("Administrator"), requireAdminType("general"));

  router.patch("/:workerUserId/assignment", validateRequest({ params: workerParams, body: assignmentBody }), async (req, res) => {
    const { workerUserId } = res.locals.validated!.params as z.output<typeof workerParams>;
    res.status(200).json(await setWorkerAssignment(getDb(), workerUserId, req.body as z.output<typeof assignmentBody>));
  });

  return router;
}
