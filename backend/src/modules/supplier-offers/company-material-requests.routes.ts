import { z } from "zod";
import type { Database } from "../../config/database.js";
import { requireAdminType, requireRole } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { actorId, assertActorIsSession, isoDate, nonNegativeMoney, positiveId, requiredText } from "../../shared/http/fields.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { idFilter, pageQueryFields, statusFilter } from "../../shared/http/pagination.js";
import { createCompanyMaterialRequest, listCompanyMaterialRequests } from "./company-material-requests.repository.js";

// Lines are strict objects: the table stores a target price only, so qty/quantity fields are refused.
const line = z.strictObject({ materialCode: requiredText("Material code", 50), targetUnitPrice: nonNegativeMoney });

const createBody = z
  .strictObject({
    adminId: actorId,
    warehouseId: positiveId,
    issueDate: isoDate,
    closingDate: isoDate.nullish().transform((v) => v ?? null),
    items: z
      .array(line)
      .min(1, "Add at least one material line.")
      .max(100)
      .superRefine((items, ctx) => {
        const seen = new Set<string>();
        items.forEach((item, index) => {
          if (seen.has(item.materialCode)) {
            ctx.addIssue({ code: "custom", path: [index, "materialCode"], message: "Each material can appear only once." });
          }
          seen.add(item.materialCode);
        });
      }),
  })
  .refine((body) => !body.closingDate || body.closingDate >= body.issueDate, {
    path: ["closingDate"],
    message: "The closing date cannot be before the issue date.",
  });

/**
 * SUP-001 (list): Administrators see every request; Suppliers see Open requests and any request they
 * have made an offer on. ADM-012 (create) is Administrators only.
 */
export function createCompanyMaterialRequestsRouter({ getDb }: { getDb: () => Database }) {
  const router = createListRouter({
    getDb,
    roles: ["Administrator", "Supplier"],
    adminTypes: ["material"],
    query: z.object({ status: statusFilter, warehouseId: idFilter, ...pageQueryFields() }),
    load: listCompanyMaterialRequests,
  });

  router.post("/", requireRole("Administrator"), requireAdminType("material"), validateRequest({ body: createBody }), async (req, res) => {
    const auth = res.locals.auth!;
    const { adminId, ...input } = req.body as z.output<typeof createBody>;
    assertActorIsSession(adminId, auth, "adminId");
    res.status(201).json(await createCompanyMaterialRequest(getDb(), { ...input, adminId: auth.userId }));
  });

  return router;
}
