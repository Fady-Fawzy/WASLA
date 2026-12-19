import { Router } from "express";
import { z } from "zod";
import type { Database } from "../../config/database.js";
import { requireAdminType, requireAuth, requireRole } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { DETAILED_REPORTS, loadDetailedReport, loadStatistics } from "./reports.repository.js";

const detailParams = z.object({ report: z.enum(DETAILED_REPORTS) });

/** Management reports, for the Super Admin and (without the material ones) the General Admin. */
export function createReportsRouter({ getDb }: { getDb: () => Database }) {
  const router = Router();
  router.use(requireAuth(getDb), requireRole("Administrator"), requireAdminType("general"));

  router.get("/statistics", async (_req, res) => {
    res.status(200).json({ items: await loadStatistics(getDb(), res.locals.auth!) });
  });

  router.get("/details/:report", validateRequest({ params: detailParams }), async (_req, res) => {
    const { report } = res.locals.validated!.params as z.output<typeof detailParams>;
    res.status(200).json({ items: await loadDetailedReport(getDb(), report, res.locals.auth!) });
  });

  return router;
}
