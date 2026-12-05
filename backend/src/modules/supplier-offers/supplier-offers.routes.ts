import { z } from "zod";
import type { Database } from "../../config/database.js";
import { requireAdminType, requireRole } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { positiveId } from "../../shared/http/fields.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { idFilter, pageQueryFields, statusFilter } from "../../shared/http/pagination.js";
import { OFFER_DECISIONS, decideSupplierOffer, listSupplierOffers } from "./supplier-offers.repository.js";

const offerParams = z.object({ soId: positiveId });
const decisionBody = z.strictObject({ status: z.enum(OFFER_DECISIONS) });

/**
 * SUP-002: Administrators see every offer, Suppliers only their own. The frontend loads the list
 * whole, so it defaults to the 100-row maximum. ADM-013 (decide) is Administrators only. SUP-003
 * (submit) is not built yet.
 */
export function createSupplierOffersRouter({ getDb }: { getDb: () => Database }) {
  const router = createListRouter({
    getDb,
    roles: ["Administrator", "Supplier"],
    adminTypes: ["material"],
    query: z.object({ companyMaterialRequestId: idFilter, supplierId: idFilter, status: statusFilter, ...pageQueryFields(100) }),
    load: listSupplierOffers,
  });

  router.post("/:soId/decision", requireRole("Administrator"), requireAdminType("material"), validateRequest({ params: offerParams, body: decisionBody }), async (req, res) => {
    const { soId } = res.locals.validated!.params as z.output<typeof offerParams>;
    const { status } = req.body as z.output<typeof decisionBody>;
    res.status(200).json(await decideSupplierOffer(getDb(), soId, status));
  });

  return router;
}
