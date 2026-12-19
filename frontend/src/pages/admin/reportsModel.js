// What each management report is called, how its figures read, and how detailed rows are grouped and sorted.
import { dateText, money } from "./operations.js";

const numberFormat = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });
const FORMATS = {
  money,
  percent: (n) => (n == null ? "—" : `${numberFormat.format(n)}%`),
  days: (n) => (n == null ? "—" : `${numberFormat.format(n)} ${n === 1 ? "day" : "days"}`),
  number: (n) => (n == null ? "—" : numberFormat.format(n)),
  date: (value) => dateText(value),
  text: (value) => value || "—",
};
export const formatValue = (value, format = "text") => FORMATS[format](value);

/** Managerial reports by the key the server uses. `total: false` where adding the values means nothing. */
export const STATISTIC_REPORTS = {
  projectBudgets: { topic: "Projects", title: "Project budgets", note: "Approved budget by project status", group: "Project status", format: "money" },
  projectCompletion: { topic: "Projects", title: "Project completion", note: "Progress by project status", group: "Project status", format: "percent", total: false },
  projectDurations: { topic: "Projects", title: "Project duration", note: "Start to actual end, or to the target date while open", group: "Project status", format: "days", total: false },
  taskDurations: { topic: "Projects", title: "Task duration", note: "Planned start to deadline, by task status", group: "Task status", format: "days", total: false },
  inspectionCosts: { topic: "Projects", title: "Site inspection cost", note: "Estimated cost by inspection status", group: "Inspection status", format: "money" },
  staffSalaries: { topic: "Staff", title: "Staff salaries", note: "Monthly salary by role", group: "Role", format: "money" },
  quotationAmounts: { topic: "Finance", title: "Client quotations", note: "Proposed amount by the client's decision", group: "Decision", format: "money" },
  clientPayments: { topic: "Finance", title: "Client payments", note: "Amount received by verification status", group: "Payment status", format: "money" },
  supplierPayments: { topic: "Finance", title: "Supplier payments", note: "Amount paid out by verification status", group: "Payment status", format: "money" },
  offerValues: { topic: "Materials", title: "Supplier offers", note: "Total offer value by offer status", group: "Offer status", format: "money" },
  materialPrices: { topic: "Materials", title: "Material prices", note: "Unit price suppliers offered, by material", group: "Material", format: "money", total: false },
};

/** The loaded reports with their descriptions, under their topics in order. Topics with no report are left out. */
export function statisticTopics(items) {
  const topics = new Map();
  for (const item of items) {
    const about = STATISTIC_REPORTS[item.key];
    if (!about) continue;
    topics.set(about.topic, [...(topics.get(about.topic) ?? []), { ...about, ...item }]);
  }
  return [...topics].map(([name, reports]) => ({ name, reports }));
}

const column = (key, label, format = "text", extra = {}) => ({ key, label, format, ...extra });

/**
 * Detailed reports. `groupBy` lists the columns the rows can be grouped on (the first is the default),
 * `sort` is the default order, and columns marked `sum` are added up for each group.
 */
export const DETAILED_REPORTS = {
  projects: {
    title: "Projects",
    noun: ["project", "projects"],
    groupBy: ["status", "clientName", "leaderName"],
    sort: "budget",
    columns: [
      column("projectName", "Project"),
      column("status", "Status"),
      column("clientName", "Client"),
      column("leaderName", "Main engineer"),
      column("completion", "Completion", "percent"),
      column("targetDate", "Target date", "date"),
      column("tasks", "Tasks", "number", { sum: true }),
      column("overdueTasks", "Overdue tasks", "number", { sum: true }),
      column("inspections", "Inspections", "number"),
      column("budget", "Budget", "money", { sum: true }),
      column("paid", "Verified payments", "money", { sum: true }),
      column("remaining", "Still to pay", "money"),
    ],
  },
  engineers: {
    title: "Engineers",
    noun: ["engineer", "engineers"],
    groupBy: ["specialization"],
    sort: "openTasks",
    columns: [
      column("engineerName", "Engineer"),
      column("specialization", "Specialization"),
      column("experienceYears", "Years of experience", "number"),
      column("projectsLed", "Projects led", "number", { sum: true }),
      column("averageCompletion", "Average completion", "percent"),
      column("tasks", "Tasks supervised", "number", { sum: true }),
      column("openTasks", "Open tasks", "number", { sum: true }),
      column("overdueTasks", "Overdue tasks", "number", { sum: true }),
      column("inspections", "Inspections", "number"),
    ],
  },
  suppliers: {
    title: "Suppliers",
    noun: ["supplier", "suppliers"],
    groupBy: ["accountStatus"],
    sort: "wonValue",
    columns: [
      column("supplierName", "Supplier"),
      column("accountStatus", "Account status"),
      column("offers", "Offers", "number", { sum: true }),
      column("offersWon", "Offers won", "number", { sum: true }),
      column("averageOffer", "Average offer", "money"),
      column("wonValue", "Value won", "money", { sum: true }),
      column("paid", "Verified payments", "money", { sum: true }),
      column("awaiting", "Awaiting verification", "money"),
    ],
  },
  materials: {
    title: "Materials",
    noun: ["material", "materials"],
    groupBy: ["unit"],
    sort: "consumed",
    // Quantities are added up only inside a unit group, so every sum is of one unit.
    columns: [
      column("materialName", "Material"),
      column("unit", "Unit"),
      column("warehouses", "Warehouses", "number"),
      column("inWarehouses", "In warehouses", "number", { sum: true }),
      column("projects", "Projects", "number"),
      column("allocated", "Allocated to sites", "number", { sum: true }),
      column("consumed", "Consumed", "number", { sum: true }),
      column("onSite", "Left on sites", "number", { sum: true }),
      column("lowestPrice", "Lowest price", "money"),
      column("averagePrice", "Average price", "money"),
    ],
  },
};

const isText = (format) => format === "text" || format === "date";

/** Compares two values of a column ascending; missing values always go last, whichever the direction. */
function compare(a, b, format, descending) {
  if (a == null || b == null) return Number(a == null) - Number(b == null);
  const order = isText(format) ? String(a).localeCompare(String(b)) : a - b;
  return descending ? -order : order;
}

/** The rows under their groups: groups by name, rows by the chosen column, with each group's sums. */
export function groupReportRows(report, rows, { groupBy, sortBy, descending }) {
  const sortFormat = report.columns.find((c) => c.key === sortBy).format;
  const nameKey = report.columns[0].key;
  const groups = new Map();
  for (const row of rows) {
    const name = row[groupBy] || "—";
    groups.set(name, [...(groups.get(name) ?? []), row]);
  }
  return [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, members]) => ({
      name,
      rows: members.sort((a, b) => compare(a[sortBy], b[sortBy], sortFormat, descending) || compare(a[nameKey], b[nameKey], "text", false)),
      sums: report.columns
        .filter((c) => c.sum)
        .map((c) => ({ label: c.label, value: formatValue(members.reduce((total, row) => total + (row[c.key] ?? 0), 0), c.format) })),
    }));
}

/** The words for a direction, which depend on what is sorted. */
export function directionLabels(format) {
  if (format === "date") return { asc: "Earliest first", desc: "Latest first" };
  return format === "text" ? { asc: "A to Z", desc: "Z to A" } : { asc: "Lowest first", desc: "Highest first" };
}
