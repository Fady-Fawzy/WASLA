import { z } from "zod";
import type { Database } from "../../config/database.js";
import { validateRequest } from "../../middleware/validate.js";
import { NotImplementedError } from "../../shared/errors/app-error.js";
import { requiredText } from "../../shared/http/fields.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { idFilter, pageQueryFields, statusFilter } from "../../shared/http/pagination.js";
import { listPayments, verifyPayment } from "./payments.repository.js";

const paymentParams = z.object({ payRef: requiredText("Payment reference", 100) });
const verifyBody = z.strictObject({ status: z.enum(["Verified", "Rejected"]) });

/**
 * SUP-004 (list) and ADM-015 (verify) for Administrators. Rejecting a payment and ADM-014 (create)
 * wait for BD-01: who a rejection is attributed to, and how a Pending payment is stored.
 */
export function createPaymentsRouter({ getDb }: { getDb: () => Database }) {
  const router = createListRouter({
    getDb,
    roles: ["Administrator"],
    query: z.object({ supplierOfferId: idFilter, projectId: idFilter, status: statusFilter, ...pageQueryFields() }),
    load: listPayments,
  });

  router.patch("/:payRef/verify", validateRequest({ params: paymentParams, body: verifyBody }), async (req, res) => {
    const { payRef } = res.locals.validated!.params as z.output<typeof paymentParams>;
    const { status } = req.body as z.output<typeof verifyBody>;
    if (status === "Rejected") {
      throw new NotImplementedError("Rejecting a payment is not available yet: its rules (BD-01) are still being decided.");
    }
    res.status(200).json(await verifyPayment(getDb(), payRef, res.locals.auth!.userId));
  });

  return router;
}
