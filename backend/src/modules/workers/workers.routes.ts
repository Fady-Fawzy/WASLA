import { Router } from "express";
import { z } from "zod";
import type { Database } from "../../config/database.js";
import { requireAdminType, requireAuth, requireRole } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { isoDate, positiveId, requiredText } from "../../shared/http/fields.js";
import { getOwnAssignment, reportTask, setWorkerAssignment } from "./workers.repository.js";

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

/** A worker reports on the task they hold: finished work, or a problem. */
const reportBody = z.strictObject({
  taskId: positiveId,
  kind: z.enum(["completed", "problem"], { error: "Choose completed or problem." }),
  details: requiredText("Details", 5000),
});

/**
 * ENG-005: assign or release a worker's single task: Administrators (General or Super) and the
 * leader engineer of the task's project. WRK-002 (`GET /me/assignment`) and `POST /me/reports` are
 * the signed-in Worker's own.
 */
export function createWorkersRouter({ getDb }: { getDb: () => Database }) {
  const router = Router();
  router.use(requireAuth(getDb));

  router.get("/me/assignment", requireRole("Worker"), async (_req, res) => {
    res.status(200).json(await getOwnAssignment(getDb(), res.locals.auth!.userId));
  });

  router.post("/me/reports", requireRole("Worker"), validateRequest({ body: reportBody }), async (req, res) => {
    res.status(201).json(await reportTask(getDb(), res.locals.auth!, req.body as z.output<typeof reportBody>));
  });

  router.patch(
    "/:workerUserId/assignment",
    requireRole("Administrator", "Engineer"),
    requireAdminType("general"),
    validateRequest({ params: workerParams, body: assignmentBody }),
    async (req, res) => {
      const { workerUserId } = res.locals.validated!.params as z.output<typeof workerParams>;
      res.status(200).json(await setWorkerAssignment(getDb(), res.locals.auth!, workerUserId, req.body as z.output<typeof assignmentBody>));
    },
  );

  return router;
}
