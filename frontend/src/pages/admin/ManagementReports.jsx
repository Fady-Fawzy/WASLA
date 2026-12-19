// The Reports page: managerial statistics and detailed reports, both calculated by the database over every
// record, and the operational charts of the workspace.
import { useId, useState } from "react";
import { Sigma, TableProperties } from "lucide-react";
import { Panel, Select, SkeletonRows, TabButton } from "../../components/DashboardUI";
import { Cell, GroupTable } from "../../components/GroupedCards";
import { useAuth } from "../../context/AuthContext";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { loadDetailedReport, loadReportStatistics } from "../../services/domains/reportService";
import { can } from "./operations";
import Reports from "./Reports";
import { DETAILED_REPORTS, directionLabels, formatValue, groupReportRows, statisticTopics } from "./reportsModel";

function Tabs({ label, tabs, active, onChange }) {
  const id = useId();
  return (
    <div className="wasla-tabs" role="group" aria-label={label}>
      {tabs.map(([key, text]) => (
        <TabButton key={key} active={active === key} layoutId={`${label}-${id}`} onClick={() => onChange(key)}>
          {text}
        </TabButton>
      ))}
    </div>
  );
}

/** Shows the loading and failure states of a report, then its content. */
function Loaded({ resource, label, children }) {
  if (resource.error) {
    return (
      <div className="ad-empty">
        <p role="alert">{resource.error.message}</p>
        <button type="button" className="ad-secondary" onClick={resource.reload}>Retry</button>
      </div>
    );
  }
  if (!resource.data) return <SkeletonRows label={label} />;
  return children(resource.data);
}

/** Lowest to highest as a band with the average marked, on the scale of the whole report. */
function RangeBar({ row, max, format }) {
  const at = (value) => `${max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0}%`;
  const read = (value) => formatValue(value, format);
  return (
    <span className="ad-range" aria-hidden="true" title={`${read(row.minimum)} to ${read(row.maximum)}, average ${read(row.average)}`}>
      <i style={{ insetInlineStart: at(row.minimum), insetInlineEnd: `calc(100% - ${at(row.maximum)})` }} />
      <b style={{ insetInlineStart: at(row.average) }} />
    </span>
  );
}

function StatisticReport({ report }) {
  const { title, note, group, format, overall, groups, total = true } = report;
  const read = (value) => formatValue(value, format);
  const headers = [group, ["Records", true], ["Minimum", true], ["Average", true], ["Maximum", true], ...(total ? [["Total", true]] : []), "Range"];
  return (
    <section className="ad-stat-report">
      <h3>{title}</h3>
      <p>{note}</p>
      {overall ? (
        <GroupTable label={title} headers={headers}>
          {[...groups, { ...overall, name: "All", all: true }].map((row) => (
            <tr key={row.all ? "all" : `group:${row.name}`} role="row" data-total={row.all || undefined}>
              <Cell label={group}>{row.name}</Cell>
              <Cell label="Records" numeric>{formatValue(row.records, "number")}</Cell>
              <Cell label="Minimum" numeric>{read(row.minimum)}</Cell>
              <Cell label="Average" numeric><strong>{read(row.average)}</strong></Cell>
              <Cell label="Maximum" numeric>{read(row.maximum)}</Cell>
              {total && <Cell label="Total" numeric>{read(row.total)}</Cell>}
              <Cell label="Range"><RangeBar row={row} max={overall.maximum} format={format} /></Cell>
            </tr>
          ))}
        </GroupTable>
      ) : (
        <p className="ad-empty">No records for this report yet.</p>
      )}
    </section>
  );
}

function ManagerialReports({ items }) {
  const topics = statisticTopics(items);
  const [chosen, setChosen] = useState(null);
  const topic = topics.find((t) => t.name === chosen) ?? topics[0];
  return (
    <>
      <Tabs label="Managerial report topics" tabs={topics.map((t) => [t.name, t.name])} active={topic.name} onChange={setChosen} />
      <div className="ad-stat-reports">
        {topic.reports.map((report) => <StatisticReport key={report.key} report={report} />)}
      </div>
    </>
  );
}

function DetailedTable({ name, rows }) {
  const report = DETAILED_REPORTS[name];
  const [groupBy, setGroupBy] = useState(report.groupBy[0]);
  const [sortBy, setSortBy] = useState(report.sort);
  const [direction, setDirection] = useState("desc");
  const labelOf = (key) => report.columns.find((c) => c.key === key).label;
  const directions = directionLabels(report.columns.find((c) => c.key === sortBy).format);
  const columns = report.columns.filter((c) => c.key !== groupBy);
  const groups = groupReportRows(report, rows, { groupBy, sortBy, descending: direction === "desc" });
  return (
    <>
      <div className="ad-report-controls">
        <label>
          <span>Group by</span>
          <Select label="Group by" value={groupBy} onChange={setGroupBy} options={report.groupBy.map((key) => ({ value: key, label: labelOf(key) }))} />
        </label>
        <label>
          <span>Sort by</span>
          <Select label="Sort by" value={sortBy} onChange={setSortBy} options={report.columns.map((c) => ({ value: c.key, label: c.label }))} />
        </label>
        <label>
          <span>Order</span>
          <Select label="Order" value={direction} onChange={setDirection} options={[{ value: "desc", label: directions.desc }, { value: "asc", label: directions.asc }]} />
        </label>
      </div>
      {groups.length === 0 && <p className="ad-empty">No records for this report yet.</p>}
      <div className="ad-stat-reports">
        {groups.map((group) => (
          <section className="ad-stat-report" key={group.name}>
            <h3>{labelOf(groupBy)}: {group.name}</h3>
            <p>
              {[`${group.rows.length} ${report.noun[group.rows.length === 1 ? 0 : 1]}`, ...group.sums.map((sum) => `${sum.label}: ${sum.value}`)].join(" · ")}
            </p>
            <GroupTable label={`${report.title}, ${labelOf(groupBy)}: ${group.name}`} headers={columns.map((c) => [c.label, !["text", "date"].includes(c.format)])}>
              {group.rows.map((row, index) => (
                <tr key={index} role="row">
                  {columns.map((c, i) => (
                    <Cell key={c.key} label={c.label} numeric={!["text", "date"].includes(c.format)}>
                      {i === 0 ? <strong>{formatValue(row[c.key], c.format)}</strong> : formatValue(row[c.key], c.format)}
                    </Cell>
                  ))}
                </tr>
              ))}
            </GroupTable>
          </section>
        ))}
      </div>
    </>
  );
}

function DetailedReport({ name, mode }) {
  const resource = useAsyncResource((signal) => loadDetailedReport(name, { mode, signal }), [name, mode]);
  return <Loaded resource={resource} label="Loading the report">{(rows) => <DetailedTable name={name} rows={rows} />}</Loaded>;
}

export default function ManagementReports({ db, profile }) {
  const { mode } = useAuth();
  const statistics = useAsyncResource((signal) => loadReportStatistics({ mode, signal }), [mode]);
  const [detail, setDetail] = useState("projects");
  // The supplier and material reports follow the same limits as the rest of the workspace.
  const details = Object.keys(DETAILED_REPORTS).filter((name) => can(profile, "Inventory") || !["suppliers", "materials"].includes(name));
  return (
    <>
      <Panel title="Managerial reports" icon={Sigma}>
        <Loaded resource={statistics} label="Loading the managerial reports">{(items) => <ManagerialReports items={items} />}</Loaded>
      </Panel>
      <Panel title="Detailed reports" icon={TableProperties}>
        <Tabs label="Detailed reports" tabs={details.map((name) => [name, DETAILED_REPORTS[name].title])} active={detail} onChange={setDetail} />
        <DetailedReport key={detail} name={detail} mode={mode} />
      </Panel>
      <Reports db={db} profile={profile} title="Operational charts" />
    </>
  );
}
