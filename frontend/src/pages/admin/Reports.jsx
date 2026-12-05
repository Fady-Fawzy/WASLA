// This panel renders schema-aligned operational charts without fabricated surplus or reservation metrics.
import { useId, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE_OUT, staggerDelay } from "../../utils/motion";
import { tasks as defaultTasks } from "./demoData";
import { activeStaffList, available, can, canSeeRecord, isWarehouseStock, materialCatalog, overdue, siteName } from "./operations";
import { Panel, TabButton } from "../../components/DashboardUI";

function counts(values) {
  const totals = new Map();
  for (const value of values) {
    totals.set(value, (totals.get(value) ?? 0) + 1);
  }
  return [...totals];
}

// Names for the loaded lists, used when a report is built from only the first page of one.
const LIST_NAMES = {
  users: "accounts",
  projects: "projects",
  inspections: "site inspections",
  payments: "payments",
  tasks: "tasks",
  projectStock: "project stock",
  warehouseStock: "warehouse stock",
  transfers: "material transfers",
  workRequests: "work requests",
  quotations: "quotations",
  supplierOffers: "supplier offers",
  companyRequests: "company material requests",
  projectRequests: "project material requests",
  complaints: "complaints",
  materials: "materials",
  warehouses: "warehouses",
};

function ReportChart({ name, rows }) {
  const reduced = useReducedMotion();
  const isPercent = name.includes("(%)");
  const max = isPercent ? 100 : Math.max(1, ...rows.map(([, value]) => value));
  return (
    <div className="ad-report-group">
      <h3>{name}</h3>
      {rows.length ? (
        rows.map(([label, value], index) => {
          const pct = Math.max(0, Math.min(100, (value / max) * 100));
          return (
            <div className="ad-report-row" key={`${index}:${label}`} title={`${label}: ${value}${isPercent ? "%" : ""}`}>
              <span className="ad-report-label">{label}</span>
              <div
                className="ad-report-track"
                role="meter"
                aria-label={label}
                aria-valuemin={0}
                aria-valuemax={max}
                aria-valuenow={value}
              >
                <motion.div
                  className="ad-report-fill"
                  initial={reduced ? false : { width: 0 }}
                  animate={{ width: `${pct}%` }}
                  transition={
                    reduced
                      ? { duration: 0 }
                      : { duration: 0.55, delay: staggerDelay(index), ease: EASE_OUT }
                  }
                />
              </div>
              <b className="ad-report-value">
                {value}
                {isPercent ? "%" : ""}
              </b>
            </div>
          );
        })
      ) : (
        <p className="ad-empty">No records available for this metric.</p>
      )}
    </div>
  );
}

export default function Reports({ db, profile = null }) {
  const tabGroupId = useId();
  const reduced = useReducedMotion();
  const [topic, setTopic] = useState("Projects & staff");
  const taskList = db.tasks ?? defaultTasks;
  const projectStocks = db.stocks.filter((stock) => !isWarehouseStock(stock));
  const stocks = (name, list, key) =>
    materialCatalog().map((m) => [
      name + " · " + m.code + " (" + m.unit + ")",
      list
        .filter((s) => s.code === m.code)
        .map((s) => [siteName(db, s.site), key === "available" ? available(s) : s[key]]),
    ]);
  const allSeries = {
    "Projects & staff": [
      ["Projects by status", counts(db.projects.map((p) => p.status))],
      ["Project completion (%)", db.projects.map((p) => [p.id, p.completion])],
      [
        "Overdue tasks",
        db.projects.map((p) => [p.id, taskList.filter((t) => t.project === p.id && overdue(t)).length]),
      ],
      [
        "Active staff assignments",
        activeStaffList(db).map((s) => [
          s.name,
          taskList.filter((t) => !t.done && t.status !== "Completed" && [t.supervisor, t.worker].includes(s.name)).length,
        ]),
      ],
    ],
    Materials: [
      ...stocks("Site consumption", projectStocks, "consumed"),
      ...stocks("Site remaining stock", projectStocks, "available"),
      ...stocks(
        "Warehouse available",
        db.stocks.filter(isWarehouseStock),
        "available",
      ),
      ["Material transfers", counts(db.records.filter((r) => r.kind === "transfer").map((r) => r.status))],
    ],
    Finance: [
      [
        "Payment verification",
        counts(db.records.filter((r) => r.kind === "payment" && (!profile || canSeeRecord(profile, r))).map((r) => r.status)),
      ],
    ],
  };
  // Material reports only for the admin types that handle materials.
  const series = Object.fromEntries(
    Object.entries(allSeries).filter(([label]) => label !== "Materials" || !profile || can(profile, "Inventory")),
  );
  return (
    <Panel title="Management reports" id="reports">
      <div className="ad-tabs" role="group" aria-label="Report topics">
        {Object.keys(series).map((label) => (
          <TabButton
            key={label}
            active={topic === label}
            layoutId={`admin-reports-tabs-${tabGroupId}`}
            onClick={() => setTopic(label)}
          >
            {label}
          </TabButton>
        ))}
      </div>
      {db.truncated?.length > 0 && (
        <p className="ad-note" role="status">
          These reports count only the first 100{" "}
          {db.truncated.map((key) => LIST_NAMES[key] ?? key).join(", ")}; there are more on the server.
        </p>
      )}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={topic}
          className="ad-charts"
          initial={reduced ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? undefined : { opacity: 0, y: -4 }}
          transition={reduced ? { duration: 0 } : { duration: 0.18, ease: EASE_OUT }}
        >
          {series[topic].map(([name, rows]) => (
            <ReportChart key={name} name={name} rows={rows} />
          ))}
        </motion.div>
      </AnimatePresence>
    </Panel>
  );
}
