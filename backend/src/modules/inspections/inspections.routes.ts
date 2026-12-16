import { z } from "zod";
import type { Database } from "../../config/database.js";
import { requireAdminType, requireRole } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { isoDate, nonNegativeMoney, positiveId, requiredText } from "../../shared/http/fields.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { idFilter, pageQueryFields, statusFilter } from "../../shared/http/pagination.js";
import {
  INSPECTION_UPDATE_STATUSES,
  bookInspection,
  confirmInspection,
  createInspection,
  listInspections,
  rescheduleInspection,
  updateInspection,
} from "./inspections.repository.js";

/**
 * An inspection is for exactly one of: an existing project (`projectId`), or one work request that
 * has no project yet (`workRequestId`). Never both, never neither.
 */
const createBody = z
  .strictObject({
    projectId: positiveId.optional(),
    workRequestId: positiveId.optional(),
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
  })
  .refine((body) => (body.projectId === undefined) !== (body.workRequestId === undefined), {
    message: "Choose either a project or a work request with no project yet, not both.",
    path: ["projectId"],
  })
  .transform(({ projectId, workRequestId, ...rest }) =>
    projectId !== undefined ? { ...rest, projectId } : { ...rest, workRequestId: workRequestId! },
  );

/** A future date-time with an offset (what the Client picks for a visit). */
const futureDateTime = z.iso
  .datetime({ offset: true, error: "Use an ISO date-time." })
  .transform((v) => new Date(v))
  .refine((d) => d.getTime() > Date.now(), "Choose a date and time in the future.");

/** A Client books an inspection for one of their own work requests. */
const bookingBody = z.strictObject({
  workRequestId: positiveId,
  date: futureDateTime,
  description: requiredText("Description", 10_000),
});

const rescheduleBody = z.strictObject({ date: futureDateTime });

/** An Administrator turns a Requested booking into a Scheduled inspection. */
const confirmBody = z.strictObject({
  condEngineerId: positiveId,
  assignmentDate: isoDate,
  estimatedCost: nonNegativeMoney,
});

const inspectionParams = z.object({ siId: positiveId });

/** ENG-007: what the conducting engineer (or an Administrator) records. The estimated cost is Administrators only (the repository checks). */
const updateBody = z
  .strictObject({
    status: z.enum(INSPECTION_UPDATE_STATUSES).optional(),
    notes: z
      .string()
      .trim()
      .max(10_000)
      .nullish()
      .transform((v) => (v === undefined ? undefined : v || null)),
    description: requiredText("Description", 10_000).optional(),
    estimatedCost: nonNegativeMoney.optional(),
  })
  .refine((body) => Object.values(body).some((v) => v !== undefined), { message: "Change at least one field." });

/**
 * ENG-006 (list), scoped to the viewer's role, and ADM-006 (schedule) for Administrators. A Client
 * books an inspection for their own work request once WASLA has Approved it (`POST /bookings`;
 * otherwise 409 WORK_REQUEST_NOT_APPROVED) and reschedules it
 * (`PATCH /:siId/reschedule`); an Administrator confirms a booking with an engineer and cost
 * (`PATCH /:siId/confirm`). ENG-007 (`PATCH /:siId`): the conducting engineer or an Administrator
 * records notes, description and status (In progress, Completed).
 */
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

  router.post("/bookings", requireRole("Client"), validateRequest({ body: bookingBody }), async (req, res) => {
    const body = req.body as z.output<typeof bookingBody>;
    res.status(201).json(await bookInspection(getDb(), { ...body, clientId: res.locals.auth!.userId }));
  });

  router.patch("/:siId/reschedule", requireRole("Client"), validateRequest({ params: inspectionParams, body: rescheduleBody }), async (req, res) => {
    const { siId } = res.locals.validated!.params as z.output<typeof inspectionParams>;
    const { date } = req.body as z.output<typeof rescheduleBody>;
    res.status(200).json(await rescheduleInspection(getDb(), siId, res.locals.auth!.userId, date));
  });

  router.patch("/:siId", requireRole("Administrator", "Engineer"), requireAdminType("general"), validateRequest({ params: inspectionParams, body: updateBody }), async (req, res) => {
    const { siId } = res.locals.validated!.params as z.output<typeof inspectionParams>;
    res.status(200).json(await updateInspection(getDb(), res.locals.auth!, siId, req.body as z.output<typeof updateBody>));
  });

  router.patch("/:siId/confirm", requireRole("Administrator"), requireAdminType("general"), validateRequest({ params: inspectionParams, body: confirmBody }), async (req, res) => {
    const { siId } = res.locals.validated!.params as z.output<typeof inspectionParams>;
    res.status(200).json(await confirmInspection(getDb(), siId, req.body as z.output<typeof confirmBody>));
  });

  return router;
}
