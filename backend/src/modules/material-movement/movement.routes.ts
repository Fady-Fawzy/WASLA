import { Router } from "express";
import { z } from "zod";
import type { Database } from "../../config/database.js";
import { requireAdminType, requireAuth, requireRole } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { positiveQuantity, requiredText } from "../../shared/http/fields.js";
import { computeSuggestions, decideSuggestion, toPlanDto } from "./movement.service.js";

const lineBody = z.strictObject({ materialCode: requiredText("Material code", 50), quantity: positiveQuantity });
const uniqueCodes = (lines: { materialCode: string }[]) => new Set(lines.map((l) => l.materialCode)).size === lines.length;

const decisionBody = z.strictObject({
  key: requiredText("Key", 100),
  decision: z.enum(["Approve", "Reject"], { error: "Choose Approve or Reject." }),
  lines: z.array(lineBody).min(1, "Send the lines you saw.").max(100).refine(uniqueCodes, "Each material can appear only once."),
  sources: z
    .array(
      z.strictObject({
        sourceProjectId: z.number().int().positive().nullable(),
        warehouseId: z.number().int().positive().nullable(),
        lines: z.array(lineBody).min(1, "Send the lines you saw.").max(100).refine(uniqueCodes, "Each material can appear only once."),
      }),
    )
    .min(1, "Send the sources you saw.")
    .max(50),
});

/**
 * Automatic material movement: the live suggestions and the admin's decision on one. Super Admin
 * and Material Admin only; the General Admin and every other role get 403.
 */
export function createMaterialMovementsRouter({ getDb }: { getDb: () => Database }) {
  const router = Router();
  router.use(requireAuth(getDb), requireRole("Administrator"), requireAdminType("material"));

  router.get("/suggestions", async (_req, res) => {
    res.status(200).json(toPlanDto(await computeSuggestions(getDb())));
  });

  router.post("/suggestions/decision", validateRequest({ body: decisionBody }), async (req, res) => {
    const input = req.body as z.output<typeof decisionBody>;
    res.status(201).json(await decideSuggestion(getDb(), res.locals.auth!.userId, input));
  });

  return router;
}
