// This panel renders schema-aligned operational charts without fabricated surplus or reservation metrics.
import { useState } from "react";
import { materials, tasks as defaultTasks, warehouse } from "./demoData";
import { activeStaffList, available, overdue, siteName } from "./operations";
import { Panel } from "../../components/DashboardUI";

function counts(values) {
  const totals = new Map();
  for (const value of values) {
    totals.set(value, (totals.get(value) ?? 0) + 1);
  }
  return [...totals];
}

function ReportChart({ name, rows }) {
  const max = name.includes("(%)") ? 100 : Math.max(1, ...rows.map(([, value]) => value));
  return (
    <div>
      <h3>{name}</h3>
      {rows.length ? (
        rows.map(([label, value]) => (
          <div className="ad-bar" key={label}>
            <span>{label}</span>
            <meter min="0" max={max} value={value} aria-label={label} />
            <b>{value}</b>
          </div>
        ))
      ) : (
        <p className="ad-empty">No records available for this metric.</p>
      )}
    </div>
  );
}

export default function Reports({ db }) {
  const [topic, setTopic] = useState("Projects & staff");
  const taskList = db.tasks ?? defaultTasks;
  const projectStocks = db.stocks.filter((stock) => stock.site !== warehouse);
  const stocks = (name, list, key) =>
    materials.map((m) => [
      name + " · " + m.code + " (" + m.unit + ")",
      list
        .filter((s) => s.code === m.code)
        .map((s) => [siteName(db, s.site), key === "available" ? available(s) : s[key]]),
    ]);
  const series = {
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
        db.stocks.filter((s) => s.site === warehouse),
        "available",
      ),
      ["Material transfers", counts(db.records.filter((r) => r.kind === "transfer").map((r) => r.status))],
    ],
    Finance: [
      ["Supplier payment verification", counts(db.records.filter((r) => r.kind === "payment").map((r) => r.status))],
    ],
  };
  return (
    <Panel title="Management reports" id="reports">
      <div className="ad-tabs" aria-label="Report topics">
        {Object.keys(series).map((label) => (
          <button key={label} type="button" aria-pressed={topic === label} onClick={() => setTopic(label)}>
            {label}
          </button>
        ))}
      </div>
      <div className="ad-charts">
        {series[topic].map(([name, rows]) => (
          <ReportChart key={name} name={name} rows={rows} />
        ))}
      </div>
    </Panel>
  );
}
