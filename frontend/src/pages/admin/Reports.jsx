// This panel renders schema-aligned operational charts without fabricated surplus or reservation metrics.
import { useId, useMemo, useState } from "react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { BarChart3 } from "lucide-react";
import { EASE_OUT, staggerDelay } from "../../utils/motion";
import { tasks as defaultTasks } from "./demoData";
import { activeStaffList, available, can, canSeeRecord, isWarehouseStock, materialCatalog, overdue, siteName, staffOnTask } from "./operations";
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
  const rtl = document.documentElement.dir === "rtl";
  const start = rtl ? 100 : -100;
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
                <m.div
                  className="ad-report-fill"
                  // Full-width fill sliding in from the start edge (transform only); the track clips it.
                  initial={reduced ? false : { x: `${start}%` }}
                  animate={{ x: `${start + (rtl ? -pct : pct)}%` }}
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

function buildSeries(db, profile, topic) {
  const taskList = db.tasks ?? defaultTasks;
  const stocks = (name, list, key) =>
    materialCatalog().map((m) => [
      name + " · " + m.code + " (" + m.unit + ")",
      list
        .filter((s) => s.code === m.code)
        .map((s) => [siteName(db, s.site), key === "available" ? available(s) : s[key]]),
    ]);
  if (topic === "Materials") {
    const projectStocks = db.stocks.filter((stock) => !isWarehouseStock(stock));
    return [
      ...stocks("Site consumption", projectStocks, "consumed"),
      ...stocks("Site remaining stock", projectStocks, "available"),
      ...stocks("Warehouse available", db.stocks.filter(isWarehouseStock), "available"),
      ["Material transfers", counts(db.records.filter((r) => r.kind === "transfer").map((r) => r.status))],
    ];
  }
  if (topic === "Finance") {
    return [
      [
        "Payment verification",
        counts(db.records.filter((r) => r.kind === "payment" && (!profile || canSeeRecord(profile, r))).map((r) => r.status)),
      ],
    ];
  }
  return [
    ["Projects by status", counts(db.projects.map((p) => p.status))],
    ["Project completion (%)", db.projects.map((p) => [p.name ?? p.id, p.completion])],
    ["Overdue tasks", db.projects.map((p) => [p.name ?? p.id, taskList.filter((t) => t.project === p.id && overdue(t)).length])],
    [
      "Active staff assignments",
      activeStaffList(db).map((s) => [
        s.name,
        taskList.filter((t) => !t.done && t.status !== "Completed" && staffOnTask(s, t)).length,
      ]),
    ],
  ];
}

export default function Reports({ db, profile = null, title = "Management reports" }) {
  const tabGroupId = useId();
  const reduced = useReducedMotion();
  const [topic, setTopic] = useState("Projects & staff");
  // Material reports only for the admin types that handle materials.
  const topics = ["Projects & staff", ...(!profile || can(profile, "Inventory") ? ["Materials"] : []), "Finance"];
  const activeTopic = topics.includes(topic) ? topic : topics[0];
  // Only the topic on screen is built, and only again when the data or the topic changes: the materials
  // series cross every catalog item with every stock row, which is too much to redo on each render.
  const charts = useMemo(() => buildSeries(db, profile, activeTopic), [db, profile, activeTopic]);
  return (
    <Panel title={title} icon={BarChart3} id="reports">
      <div className="wasla-tabs" role="group" aria-label="Report topics">
        {topics.map((label) => (
          <TabButton
            key={label}
            active={activeTopic === label}
            layoutId={`admin-reports-tabs-${tabGroupId}`}
            onClick={() => setTopic(label)}
          >
            {label}
          </TabButton>
        ))}
      </div>
      {db.truncated?.length > 0 && (
        <p className="wasla-note" role="status">
          These reports count only the first 100{" "}
          {db.truncated.map((key) => LIST_NAMES[key] ?? key).join(", ")}; there are more on the server.
        </p>
      )}
      <AnimatePresence mode="wait" initial={false}>
        <m.div
          key={activeTopic}
          className="ad-charts"
          initial={reduced ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? undefined : { opacity: 0, y: -4 }}
          transition={reduced ? { duration: 0 } : { duration: 0.18, ease: EASE_OUT }}
        >
          {charts.map(([name, rows]) => (
            <ReportChart key={name} name={name} rows={rows} />
          ))}
        </m.div>
      </AnimatePresence>
    </Panel>
  );
}
