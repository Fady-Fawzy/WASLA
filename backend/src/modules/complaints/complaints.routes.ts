import { z } from "zod";
import type { Database } from "../../config/database.js";
import { requireRole } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { actorId, assertActorIsSession, positiveId, requiredText } from "../../shared/http/fields.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { pageQueryFields } from "../../shared/http/pagination.js";
import { COMPLAINT_STATUSES, createComplaint, listComplaints, updateComplaintStatus } from "./complaints.repository.js";

const complaintParams = z.object({ comId: positiveId });
const statusBody = z.strictObject({ status: z.enum(COMPLAINT_STATUSES) });

/** A Client, Supplier, Engineer or Worker files a complaint; the frontend still sends who it is from (`compUserId`), which must be the session's own account. */
const createBody = z.strictObject({
  compUserId: actorId,
  subject: requiredText("Complaint subject", 255),
  body: requiredText("Complaint details", 10_000),
});

/**
 * COMM-003: Administrators see every complaint; Clients, Suppliers, Engineers and Workers their
 * own. A Client, Supplier, Engineer or Worker files a complaint (the server sets the owner, time and Open status). ADM-016 (status) is Administrators only.
 */
export function createComplaintsRouter({ getDb }: { getDb: () => Database }) {
  const router = createListRouter({
    getDb,
    roles: ["Administrator", "Client", "Supplier", "Engineer", "Worker"],
    query: z.object({ status: z.enum(COMPLAINT_STATUSES).optional(), ...pageQueryFields() }),
    load: listComplaints,
  });

  router.patch("/:comId/status", requireRole("Administrator"), validateRequest({ params: complaintParams, body: statusBody }), async (req, res) => {
    const { comId } = res.locals.validated!.params as z.output<typeof complaintParams>;
    const { status } = req.body as z.output<typeof statusBody>;
    res.status(200).json(await updateComplaintStatus(getDb(), comId, status));
  });

  router.post("/", requireRole("Client", "Supplier", "Engineer", "Worker"), validateRequest({ body: createBody }), async (req, res) => {
    const auth = res.locals.auth!;
    const { compUserId, subject, body } = req.body as z.output<typeof createBody>;
    assertActorIsSession(compUserId, auth, "compUserId");
    res.status(201).json(await createComplaint(getDb(), { compUserId: auth.userId, subject, body }));
  });

  return router;
}
