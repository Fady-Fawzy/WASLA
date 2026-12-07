import { z } from "zod";
import type { Database } from "../../config/database.js";
import { requireAdminType, requireRole } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { isoDate, positiveId, requiredText } from "../../shared/http/fields.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { idFilter, pageQueryFields } from "../../shared/http/pagination.js";
import { TASK_STATUSES, createTask, listTasks, requestWorkers, updateTask } from "./tasks.repository.js";

/** Optional free text that is stored as NULL when blank. */
const optionalText = (label: string, max: number) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be at most ${max} characters.`)
    .nullish()
    .transform((v) => v || null);

const taskParams = z.object({ taskId: positiveId });

/** The shape the frontend's `validateProjectTaskInput` sends. */
const createBody = z
  .strictObject({
    projectId: positiveId,
    name: requiredText("Task name", 200),
    description: optionalText("Description", 10_000),
    startDate: isoDate,
    deadlineDate: isoDate,
    taskStatus: z.enum(TASK_STATUSES).default("In progress"),
    supervisorEngId: positiveId,
  })
  .refine((body) => body.deadlineDate >= body.startDate, {
    path: ["deadlineDate"],
    message: "The deadline cannot be before the start date.",
  });

const statusBody = z.strictObject({ taskStatus: z.enum(TASK_STATUSES) });

/** ENG-013: the status and/or the site notes (description). A null or blank description clears the notes. */
const patchBody = z
  .strictObject({
    taskStatus: z.enum(TASK_STATUSES).optional(),
    description: optionalText("Description", 10_000).optional(),
  })
  .refine((body) => body.taskStatus !== undefined || body.description !== undefined, { message: "Change at least one field." });

const workerRequestBody = z.strictObject({
  count: z.number().int("Use a whole number.").min(1, "Ask for at least 1 worker.").max(50, "Ask for at most 50 workers."),
  skills: optionalText("Skills", 1000),
  notes: optionalText("Notes", 2000),
});

/**
 * ENG-002 (list), scoped to the viewer's role (Administrator, Engineer, Client). Writes:
 * - ENG-003 `POST /`: an Administrator or the project's leader engineer creates a task on an In progress project.
 * - ENG-004 `PATCH /:taskId/status` and ENG-013 `PATCH /:taskId`: an Administrator, the project's
 *   leader or the task's supervisor changes the status and/or site notes.
 * - `POST /:taskId/worker-requests`: the leader or supervisor asks the administrators for more workers.
 * The Worker's own task is `GET /workers/me/assignment`, not a filter here.
 */
export function createTasksRouter({ getDb }: { getDb: () => Database }) {
  const router = createListRouter({
    getDb,
    roles: ["Administrator", "Engineer", "Client"],
    adminTypes: ["general"],
    query: z.object({ projectId: idFilter, supervisorEngId: idFilter, status: z.enum(TASK_STATUSES).optional(), ...pageQueryFields() }),
    load: listTasks,
  });
  const staff = [requireRole("Administrator", "Engineer"), requireAdminType("general")];

  router.post("/", ...staff, validateRequest({ body: createBody }), async (req, res) => {
    res.status(201).json(await createTask(getDb(), res.locals.auth!, req.body as z.output<typeof createBody>));
  });

  router.patch("/:taskId/status", ...staff, validateRequest({ params: taskParams, body: statusBody }), async (req, res) => {
    const { taskId } = res.locals.validated!.params as z.output<typeof taskParams>;
    res.status(200).json(await updateTask(getDb(), res.locals.auth!, taskId, req.body as z.output<typeof statusBody>));
  });

  router.patch("/:taskId", ...staff, validateRequest({ params: taskParams, body: patchBody }), async (req, res) => {
    const { taskId } = res.locals.validated!.params as z.output<typeof taskParams>;
    res.status(200).json(await updateTask(getDb(), res.locals.auth!, taskId, req.body as z.output<typeof patchBody>));
  });

  router.post("/:taskId/worker-requests", requireRole("Engineer"), validateRequest({ params: taskParams, body: workerRequestBody }), async (req, res) => {
    const { taskId } = res.locals.validated!.params as z.output<typeof taskParams>;
    res.status(201).json(await requestWorkers(getDb(), res.locals.auth!, taskId, req.body as z.output<typeof workerRequestBody>));
  });

  return router;
}
