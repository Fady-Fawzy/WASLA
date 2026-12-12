import type { RequestHandler } from "express";
import { z } from "zod";
import type { Database } from "../../config/database.js";
import { adminTypeOf, requireAdminType, requireRole } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { ForbiddenError } from "../../shared/errors/app-error.js";
import { actorId, assertActorIsSession, positiveId, requiredText } from "../../shared/http/fields.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { pageQueryFields } from "../../shared/http/pagination.js";
import { COMPLAINT_STATUSES, createComplaint, listComplaints, updateComplaintStatus } from "./complaints.repository.js";

const complaintParams = z.object({ comId: positiveId });
const statusBody = z.strictObject({ status: z.enum(COMPLAINT_STATUSES) });

/** A complaint to the Super Admin; the frontend still sends who it is from (`compUserId`), which must be the session's own account. */
const createBody = z.strictObject({
  compUserId: actorId,
  subject: requiredText("Complaint subject", 255),
  body: requiredText("Complaint details", 10_000),
});

/** The Super Admin receives complaints and never files one; refused before the body is read, so the answer doesn't depend on it. */
const refuseSuperAdmin: RequestHandler = (_req, res, next) => {
  if (adminTypeOf(res.locals.auth!) === "super") {
    next(new ForbiddenError("Complaints are sent to the Super Admin, so the Super Admin does not file them.", "SUPER_ADMIN_RECEIVES_COMPLAINTS"));
    return;
  }
  next();
};

/**
 * Complaints go to the Super Admin. COMM-003: the Super Admin sees every complaint; everyone else
 * (Clients, Suppliers, Engineers, Workers, General and Material Admins) sees their own. COMM-004:
 * everyone but the Super Admin files one (the server sets the owner, time and Open status).
 * ADM-016 (status) is the Super Admin's only.
 */
export function createComplaintsRouter({ getDb }: { getDb: () => Database }) {
  const router = createListRouter({
    getDb,
    roles: ["Administrator", "Client", "Supplier", "Engineer", "Worker"],
    query: z.object({ status: z.enum(COMPLAINT_STATUSES).optional(), ...pageQueryFields() }),
    load: listComplaints,
  });

  // requireAdminType() with no types lets only the Super Admin through.
  router.patch("/:comId/status", requireRole("Administrator"), requireAdminType(), validateRequest({ params: complaintParams, body: statusBody }), async (req, res) => {
    const { comId } = res.locals.validated!.params as z.output<typeof complaintParams>;
    const { status } = req.body as z.output<typeof statusBody>;
    res.status(200).json(await updateComplaintStatus(getDb(), comId, status));
  });

  router.post("/", requireRole("Administrator", "Client", "Supplier", "Engineer", "Worker"), refuseSuperAdmin, validateRequest({ body: createBody }), async (req, res) => {
    const auth = res.locals.auth!;
    const { compUserId, subject, body } = req.body as z.output<typeof createBody>;
    assertActorIsSession(compUserId, auth, "compUserId");
    res.status(201).json(await createComplaint(getDb(), { compUserId: auth.userId, subject, body }));
  });

  return router;
}
