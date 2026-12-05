import { z } from "zod";
import type { Database } from "../../config/database.js";
import { requireAdminType, requireRole } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { actorId, assertActorIsSession, isoDate, nonNegativeMoney, positiveId } from "../../shared/http/fields.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { idFilter, pageQueryFields, statusFilter } from "../../shared/http/pagination.js";
import { QUOTATION_DECISIONS, createQuotation, decideQuotation, listQuotations, updateQuotation } from "./quotations.repository.js";

const summary = z
  .string()
  .trim()
  .max(10_000)
  .nullish()
  .transform((v) => v || null);

const createBody = z
  .strictObject({
    adminId: actorId,
    workRequestId: positiveId,
    issueDate: isoDate,
    validUntilDate: isoDate,
    proposedTotalAmount: nonNegativeMoney,
    summary,
  })
  .refine((body) => body.validUntilDate >= body.issueDate, {
    path: ["validUntilDate"],
    message: "The valid-until date cannot be before the issue date.",
  });

const patchBody = z
  .strictObject({
    issueDate: isoDate.optional(),
    validUntilDate: isoDate.optional(),
    proposedTotalAmount: nonNegativeMoney.optional(),
    summary: z.string().trim().max(10_000).nullable().optional().transform((v) => (v === undefined ? undefined : v || null)),
  })
  .refine((body) => Object.values(body).some((v) => v !== undefined), { message: "Change at least one field." });

const cqParams = z.object({ cqId: positiveId });
const decisionBody = z.strictObject({ decision: z.enum(QUOTATION_DECISIONS) });

/**
 * CLIENT-003 (list): Administrators see every quotation, Clients those for their own work requests.
 * ADM-004 (create) and updating a Pending quotation are Administrators only. CLIENT-004: the Client
 * who owns the work request accepts or rejects a Pending quotation that has not expired.
 */
export function createQuotationsRouter({ getDb }: { getDb: () => Database }) {
  const router = createListRouter({
    getDb,
    roles: ["Administrator", "Client"],
    adminTypes: ["general"],
    query: z.object({ workRequestId: idFilter, status: statusFilter, ...pageQueryFields() }),
    load: listQuotations,
  });

  router.post("/", requireRole("Administrator"), requireAdminType("general"), validateRequest({ body: createBody }), async (req, res) => {
    const auth = res.locals.auth!;
    const { adminId, ...input } = req.body as z.output<typeof createBody>;
    assertActorIsSession(adminId, auth, "adminId");
    res.status(201).json(await createQuotation(getDb(), { ...input, adminId: auth.userId }));
  });

  router.patch("/:cqId", requireRole("Administrator"), requireAdminType("general"), validateRequest({ params: cqParams, body: patchBody }), async (req, res) => {
    const { cqId } = res.locals.validated!.params as z.output<typeof cqParams>;
    res.status(200).json(await updateQuotation(getDb(), cqId, req.body as z.output<typeof patchBody>));
  });

  router.post("/:cqId/decision", requireRole("Client"), validateRequest({ params: cqParams, body: decisionBody }), async (req, res) => {
    const { cqId } = res.locals.validated!.params as z.output<typeof cqParams>;
    const { decision } = req.body as z.output<typeof decisionBody>;
    res.status(200).json(await decideQuotation(getDb(), cqId, res.locals.auth!.userId, decision));
  });

  return router;
}
