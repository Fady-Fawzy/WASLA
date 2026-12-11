import { z } from "zod";
import type { Database } from "../../config/database.js";
import { requireAdminType, requireRole } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { actorId, assertActorIsSession, positiveId, positiveQuantity, requiredText, unitPrice } from "../../shared/http/fields.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { idFilter, pageQueryFields, statusFilter } from "../../shared/http/pagination.js";
import {
  OFFER_DECISIONS,
  createSupplierOffer,
  decideSupplierOffer,
  listSupplierOffers,
  updateOrderStatus,
  updateSupplierOffer,
  withdrawSupplierOffer,
} from "./supplier-offers.repository.js";

const offerParams = z.object({ soId: positiveId });

const decisionBody = z.strictObject({ status: z.enum(OFFER_DECISIONS) });

/** One offered material: the quantity the supplier can supply (`qty`, as in the offer DTO) and their unit price. */
const offerLine = z.strictObject({ materialCode: requiredText("Material code", 50), qty: positiveQuantity, unitPrice });

const offerLines = z
  .array(offerLine)
  .min(1, "Add at least one material line.")
  .max(100, "Add at most 100 material lines.")
  .refine((items) => new Set(items.map((item) => item.materialCode)).size === items.length, "Each material can appear only once.");

const validityDays = z.number({ error: "Validity must be a number of days." }).int("Use a whole number of days.").min(0, "Validity must be 0 or more days.").max(365, "Validity must be at most 365 days.");

/** The shape `validateSupplierOfferInput` sends; `supplierId` must be the session's own account. */
const createBody = z.strictObject({
  supplierId: actorId,
  companyMaterialRequestId: positiveId,
  validityDays,
  items: offerLines,
});

/** SUP-005: any of the validity and the lines (which replace the old ones), at least one. */
const updateBody = z
  .strictObject({ validityDays: validityDays.optional(), items: offerLines.optional() })
  .refine((body) => body.validityDays !== undefined || body.items !== undefined, { message: "Change at least one field." });

const orderStatusBody = z.strictObject({
  status: z.enum(["Confirmed", "Shipped", "Delivered"], { error: "Choose Confirmed, Shipped or Delivered." }),
  deliveryNotes: z
    .string()
    .trim()
    .max(2000, "Delivery notes must be at most 2000 characters.")
    .nullish()
    .transform((v) => v || null),
});

/**
 * SUP-002: Administrators see every offer, Suppliers only their own. The frontend loads the list
 * whole, so it defaults to the 100-row maximum. ADM-013 (decide) is Administrators only. The rest are
 * the signed-in Supplier's own: SUP-003 submit, SUP-005 edit, withdraw, and the purchase-order status
 * steps (an Accepted offer is the purchase order).
 */
export function createSupplierOffersRouter({ getDb }: { getDb: () => Database }) {
  const router = createListRouter({
    getDb,
    roles: ["Administrator", "Supplier"],
    adminTypes: ["material"],
    query: z.object({ companyMaterialRequestId: idFilter, supplierId: idFilter, status: statusFilter, ...pageQueryFields(100) }),
    load: listSupplierOffers,
  });

  router.post("/", requireRole("Supplier"), validateRequest({ body: createBody }), async (req, res) => {
    const auth = res.locals.auth!;
    const { supplierId, ...input } = req.body as z.output<typeof createBody>;
    assertActorIsSession(supplierId, auth, "supplierId");
    res.status(201).json(await createSupplierOffer(getDb(), auth.userId, input));
  });

  router.post("/:soId/decision", requireRole("Administrator"), requireAdminType("material"), validateRequest({ params: offerParams, body: decisionBody }), async (req, res) => {
    const { soId } = res.locals.validated!.params as z.output<typeof offerParams>;
    const { status } = req.body as z.output<typeof decisionBody>;
    res.status(200).json(await decideSupplierOffer(getDb(), soId, status));
  });

  router.patch("/:soId", requireRole("Supplier"), validateRequest({ params: offerParams, body: updateBody }), async (req, res) => {
    const { soId } = res.locals.validated!.params as z.output<typeof offerParams>;
    res.status(200).json(await updateSupplierOffer(getDb(), res.locals.auth!.userId, soId, req.body as z.output<typeof updateBody>));
  });

  router.post("/:soId/withdraw", requireRole("Supplier"), validateRequest({ params: offerParams, body: z.strictObject({}).optional() }), async (_req, res) => {
    const { soId } = res.locals.validated!.params as z.output<typeof offerParams>;
    res.status(200).json(await withdrawSupplierOffer(getDb(), res.locals.auth!.userId, soId));
  });

  router.patch("/:soId/order-status", requireRole("Supplier"), validateRequest({ params: offerParams, body: orderStatusBody }), async (req, res) => {
    const { soId } = res.locals.validated!.params as z.output<typeof offerParams>;
    res.status(200).json(await updateOrderStatus(getDb(), res.locals.auth!, soId, req.body as z.output<typeof orderStatusBody>));
  });

  return router;
}
