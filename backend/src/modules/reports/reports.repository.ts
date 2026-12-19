import { sql, type SQL } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import { adminTypeOf, type AuthState } from "../../middleware/authenticate.js";
import { ForbiddenError } from "../../shared/errors/app-error.js";
import { localIsoDate } from "../../shared/utils/dates.js";
import { toNumber } from "../../shared/utils/dto.js";

// The figures come from the report functions in database/stored-procedures.sql, so they cover every
// row in the database, not one page of a list.

/** Managerial reports. Those marked `materials` follow the General Admin's limits: material handling is hidden from them. */
export const STATISTICS = [
  { key: "projectBudgets", materials: false },
  { key: "projectCompletion", materials: false },
  { key: "projectDurations", materials: false },
  { key: "taskDurations", materials: false },
  { key: "inspectionCosts", materials: false },
  { key: "staffSalaries", materials: false },
  { key: "quotationAmounts", materials: false },
  { key: "clientPayments", materials: false },
  { key: "supplierPayments", materials: true },
  { key: "offerValues", materials: true },
  { key: "materialPrices", materials: true },
] as const;

type StatisticsRow = {
  report: string;
  group_name: string | null;
  records: string;
  minimum: string;
  average: string;
  maximum: string;
  total: string;
};

const seesMaterials = (viewer: AuthState) => adminTypeOf(viewer) === "super";

/**
 * Count, minimum, average, maximum and total of each managerial report the viewer may see:
 * `groups` per status, role or material, and `overall` for all of them (null when there are no rows).
 */
export async function loadStatistics(db: Database, viewer: AuthState) {
  const keys = STATISTICS.filter((report) => !report.materials || seesMaterials(viewer)).map((report) => report.key);
  const { rows } = await db.execute<StatisticsRow>(sql`SELECT * FROM dbo.fn_report_statistics(${sql.param(keys)}::text[])`);
  const toFigures = (row: StatisticsRow) => ({
    records: Number(row.records),
    minimum: toNumber(row.minimum),
    average: toNumber(row.average),
    maximum: toNumber(row.maximum),
    total: toNumber(row.total),
  });
  return keys.map((key) => {
    const mine = rows.filter((row) => row.report === key);
    const overall = mine.find((row) => row.group_name === null);
    return {
      key,
      overall: overall ? toFigures(overall) : null,
      groups: mine.filter((row) => row.group_name !== null).map((row) => ({ name: row.group_name!, ...toFigures(row) })),
    };
  });
}

export const DETAILED_REPORTS = ["projects", "engineers", "suppliers", "materials"] as const;
export type DetailedReport = (typeof DETAILED_REPORTS)[number];

/** Columns that hold text or a date; every other column of a detailed report is a number. */
const TEXT_COLUMNS = new Set([
  "project_name", "status", "client_name", "leader_name", "target_date",
  "engineer_name", "specialization", "supplier_name", "account_status", "material_name", "unit",
]);

const camel = (name: string) => name.replace(/_([a-z])/g, (_match, letter: string) => letter.toUpperCase());

/** A detailed report: one row per project, engineer, supplier or material. The last two are for the Super Admin. */
export async function loadDetailedReport(db: Database, report: DetailedReport, viewer: AuthState) {
  if ((report === "suppliers" || report === "materials") && !seesMaterials(viewer)) {
    throw new ForbiddenError("Your admin type does not have access to this area.", "ADMIN_AREA_FORBIDDEN");
  }
  const today = localIsoDate();
  const source: Record<DetailedReport, SQL> = {
    projects: sql`dbo.fn_report_projects(${today}::date)`,
    engineers: sql`dbo.fn_report_engineers(${today}::date)`,
    suppliers: sql`dbo.fn_report_suppliers()`,
    materials: sql`dbo.fn_report_materials()`,
  };
  const { rows } = await db.execute<Record<string, string | number | null>>(sql`SELECT * FROM ${source[report]}`);
  return rows.map((row) =>
    Object.fromEntries(Object.entries(row).map(([name, value]) => [camel(name), value === null || TEXT_COLUMNS.has(name) ? value : Number(value)])),
  );
}
