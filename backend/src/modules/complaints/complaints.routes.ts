import { z } from "zod";
import type { Database } from "../../config/database.js";
import { requireRole } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { positiveId } from "../../shared/http/fields.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { pageQueryFields } from "../../shared/http/pagination.js";
import { COMPLAINT_STATUSES, listComplaints, updateComplaintStatus } from "./complaints.repository.js";

const complaintParams = z.object({ comId: positiveId });
const statusBody = z.strictObject({ status: z.enum(COMPLAINT_STATUSES) });

/** COMM-003: Administrators see every complaint, Clients and Suppliers their own. ADM-016 (status) is Administrators only. */
export function createComplaintsRouter({ getDb }: { getDb: () => Database }) {
  const router = createListRouter({
    getDb,
    roles: ["Administrator", "Client", "Supplier"],
    query: z.object({ status: z.enum(COMPLAINT_STATUSES).optional(), ...pageQueryFields() }),
    load: listComplaints,
  });

  router.patch("/:comId/status", requireRole("Administrator"), validateRequest({ params: complaintParams, body: statusBody }), async (req, res) => {
    const { comId } = res.locals.validated!.params as z.output<typeof complaintParams>;
    const { status } = req.body as z.output<typeof statusBody>;
    res.status(200).json(await updateComplaintStatus(getDb(), comId, status));
  });

  return router;
}
