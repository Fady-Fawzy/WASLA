import { z } from "zod";
import type { Database } from "../../config/database.js";
import { requireAdminType, requireRole } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { actorId, assertActorIsSession, positiveId, requiredText } from "../../shared/http/fields.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { idFilter, pageQueryFields, statusFilter } from "../../shared/http/pagination.js";
import {
  TRANSFER_STATUS_CHANGES,
  changeTransferStatus,
  createMaterialTransfer,
  listMaterialTransfers,
} from "./material-transfers.repository.js";
import { TRANSFER_TYPES } from "./transfer-records.js";

/** NUMERIC(18,3) quantity, more than zero. */
const quantity = z.number().finite().gt(0, "Must be more than 0.").max(999_999_999_999_999, "Is too large.");

const createBody = z.strictObject({
  adminId: actorId,
  type: z.enum(TRANSFER_TYPES),
  sourceProjectId: positiveId.nullish().transform((v) => v ?? null),
  destinationProjectId: positiveId.nullish().transform((v) => v ?? null),
  involvedWarehouseId: positiveId.nullish().transform((v) => v ?? null),
  items: z
    .array(z.strictObject({ materialCode: requiredText("Material code", 50), quantity }))
    .min(1, "Add at least one material.")
    .max(100)
    .refine((items) => new Set(items.map((i) => i.materialCode)).size === items.length, "Each material can appear only once."),
});

const transferParams = z.object({ mtId: positiveId });
const statusBody = z.strictObject({ status: z.enum(TRANSFER_STATUS_CHANGES) });

/**
 * ENG-012 (list), ADM-010 (create) and ADM-011 (approve, reject, complete) are for the Super Admin and
 * Material Admin only; Engineers see their request progress instead (D5). The list is loaded
 * whole, so it defaults to 100 rows.
 */
export function createMaterialTransfersRouter({ getDb }: { getDb: () => Database }) {
  const router = createListRouter({
    getDb,
    roles: ["Administrator"],
    adminTypes: ["material"],
    query: z.object({ projectId: idFilter, warehouseId: idFilter, status: statusFilter, ...pageQueryFields(100) }),
    load: listMaterialTransfers,
  });

  router.post("/", requireRole("Administrator"), requireAdminType("material"), validateRequest({ body: createBody }), async (req, res) => {
    const auth = res.locals.auth!;
    const { adminId, ...input } = req.body as z.output<typeof createBody>;
    assertActorIsSession(adminId, auth, "adminId");
    res.status(201).json(await createMaterialTransfer(getDb(), { ...input, adminId: auth.userId }));
  });

  router.patch("/:mtId/status", requireRole("Administrator"), requireAdminType("material"), validateRequest({ params: transferParams, body: statusBody }), async (req, res) => {
    const { mtId } = res.locals.validated!.params as z.output<typeof transferParams>;
    const { status } = req.body as z.output<typeof statusBody>;
    res.status(200).json(await changeTransferStatus(getDb(), mtId, status));
  });

  return router;
}
