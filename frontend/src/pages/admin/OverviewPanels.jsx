// These panels show the projects, materials and other daily operations.
import { useState } from "react";
import { Link } from "react-router";
import { adminPath } from "./navigation";
import ProjectTimeline from "./ProjectTimeline";
import {
  ArrowLeftRight,
  Boxes,
  Building2,
  CircleDollarSign,
  ClipboardList,
  HardHat,
  Mail,
  PackageSearch,
  TriangleAlert,
  Warehouse,
  ArrowUpRight,
  GanttChartSquare,
  PanelsTopLeft,
  Table2,
} from "lucide-react";
import { day, offers as defaultOffers, procurement, staff, tasks } from "./demoData";
import {
  available,
  can,
  dateText,
  material,
  money,
  overdue,
  pending,
  shortage,
  siteName,
} from "./operations";
import { Badge, DataTable, OpenLink, Panel, Progress, Select } from "../../components/DashboardUI";

export function Metrics({ db, records, profile }) {
  const count = (kind) => records.filter((r) => r.kind === kind && pending(r)).length;
  const items = [
    [
      "Active projects",
      db.projects.filter((p) => p.status === "In progress").length,
      Building2,
      "Projects",
      "Projects",
    ],
    ["Pending work requests", count("work"), ClipboardList, "Operations", "Work Requests"],
    ["Payments to verify", count("payment"), CircleDollarSign, "Finance", "Payments"],
    ["Pending transfers", count("transfer"), ArrowLeftRight, "Inventory", "Material Transfers"],
  ];
  return (
    <section aria-label="Operational indicators" className="ad-metrics">
      {items
        .filter((i) => can(profile, i[3]))
        .map(([label, num, Icon, , target]) => (
          <Link key={label} to={adminPath(target)}>
            <span className="ad-metric-icon">
              <Icon size={19} aria-hidden="true" />
            </span>
            <ArrowUpRight size={15} aria-hidden="true" />
            <strong>{num}</strong>
            <span>{label}</span>
          </Link>
        ))}
    </section>
  );
}
const handoverMonth = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const allProjectStatuses = "All statuses";

function ProjectBoard({ rows, open }) {
  return (
    <ul className="ad-site-board" aria-label="Project cards">
      {rows.map((project) => (
        <li key={project.id}>
          <div className="ad-handover">
            <span>Target</span>
            <time dateTime={project.end} aria-label={dateText(project.end)}>
              <b>{Number(project.end.slice(-2))}</b>
              {handoverMonth.format(new Date(project.end))}
            </time>
          </div>
          <div className="ad-site-info">
            <div className="ad-site-status">
              <small>{project.id}</small>
              <Badge>{project.status}</Badge>
            </div>
            <h3><OpenLink onClick={() => open("project", project.id)}>{project.name}</OpenLink></h3>
            <small>{[project.location, project.engineer].filter(Boolean).join(" · ")}</small>
            <Progress value={project.completion} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Projects({ db, open }) {
  const [view, setView] = useState("Cards");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState(allProjectStatuses);
  const [sort, setSort] = useState("Target date");
  const rows = db.projects
    .filter(
      (p) =>
        (status === allProjectStatuses || p.status === status) &&
        [p.name, p.id, p.client, p.engineer].join(" ").toLowerCase().includes(query.toLowerCase()),
    )
    .sort((a, b) => (sort === "Completion" ? b.completion - a.completion : a.end.localeCompare(b.end)));
  return (
    <Panel
      title="Projects overview"
      icon={Building2}
      id="projects"
      className="ad-projects"
      extra={
        <div className="ad-view-switch" role="group" aria-label="Project display">
          {[
            ["Cards", PanelsTopLeft],
            ["Timeline", GanttChartSquare],
            ["Table", Table2],
          ].map(([name, Icon]) => (
            <button key={name} aria-pressed={view === name} onClick={() => setView(name)}>
              <Icon size={15} aria-hidden="true" />
              {name}
            </button>
          ))}
        </div>
      }
    >
      <div className="ad-filters">
        <input
          aria-label="Search projects"
          name="project-search"
          autoComplete="off"
          placeholder="Search projects…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Select
          label="Project status"
          value={status}
          onChange={setStatus}
          options={[allProjectStatuses, ...new Set(db.projects.map((p) => p.status))]}
        />
        <Select
          label="Sort projects by"
          value={sort}
          onChange={setSort}
          options={["Target date", "Completion"]}
        />
      </div>
      {!rows.length ? (
        <p className="ad-empty">No projects match your filters.</p>
      ) : view === "Cards" ? (
        <ProjectBoard rows={rows} open={open} />
      ) : view === "Timeline" ? (
        <ProjectTimeline projects={db.projects} rows={rows} open={open} />
      ) : (
        <>
          <DataTable
            headers={[
              "Project",
              "Client",
              "Status",
              "Completion",
              "Main engineer",
              "Target date",
              "Overdue",
              "Approved budget",
            ]}
            rows={rows.map((p) => [
              <div>
                <OpenLink onClick={() => open("project", p.id)}>{p.name}</OpenLink>
                <small>{p.id}</small>
              </div>,
              p.client,
              <Badge>{p.status}</Badge>,
              <Progress value={p.completion} />,
              p.engineer,
              dateText(p.end),
              tasks.filter((t) => t.project === p.id && overdue(t)).length,
              money(p.budget),
            ])}
          />
        </>
      )}
    </Panel>
  );
}
function ShortageAlert({ db, request, open }) {
  const plan = shortage(db, request);
  const m = material(request.code);
  const transfers = db.records.filter(
    (r) =>
      r.kind === "transfer" && r.request === request.id && !["Received", "Rejected"].includes(r.status),
  );
  return (
    <article className="ad-shortage">
      <header className="ad-shortage-head">
        <div>
          <span className="ad-shortage-label">
            <TriangleAlert size={15} aria-hidden="true" /> Material shortage
          </span>
          <h3>{m.name}</h3>
          <small>{siteName(db, request.project)} · {m.code} · {request.id}</small>
        </div>
        <div className="ad-procure" data-needed={plan.procure > 0}>
          <span>To procure</span>
          <strong>{plan.procure} <small>{m.unit}</small></strong>
        </div>
      </header>
      <dl className="ad-shortage-totals">
        {[
          ["Required", request.qty],
          ["Fulfilled", request.fulfilled],
          ["Remaining", plan.outstanding],
          ["Approved or in transit", plan.committed],
        ].map(([label, quantity]) => (
          <div key={label}><dt>{label}</dt><dd>{quantity} {m.unit}</dd></div>
        ))}
      </dl>
      <div className="ad-supply-sources">
        {[
          [Building2, "Project surplus", plan.surplus, plan.transfer],
          [Warehouse, "Central warehouse", plan.central, plan.fromWarehouse],
        ].map(([Icon, label, availableQty, plannedQty]) => (
          <div className="ad-supply-source" key={label}>
            <Icon size={19} aria-hidden="true" />
            <div><b>{label}</b><small>{availableQty} {m.unit} available</small></div>
            <strong aria-label={plannedQty + " " + m.unit + " planned from " + label}>
              {plannedQty} {m.unit}
            </strong>
          </div>
        ))}
      </div>
      {transfers.length > 0 && (
        <footer className="ad-shortage-actions">
          {transfers.map((r) => (
            <OpenLink key={r.id} onClick={() => open("record", r.id)}>
              Review transfer {r.id} · {r.qty} {m.unit}
            </OpenLink>
          ))}
        </footer>
      )}
    </article>
  );
}
export function Inventory({ db, open }) {
  const [tab, setTab] = useState("Stock balances");
  return (
    <Panel title="Inventory & materials" icon={Boxes} id="inventory">
      {db.requests
        .filter((r) => r.qty > r.fulfilled)
        .map((r) => (
          <ShortageAlert key={r.id} db={db} request={r} open={open} />
        ))}
      <div className="ad-tabs">
        {["Stock balances", "Material requests", "Transfers"].map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === "Stock balances" && (
        <DataTable
          headers={[
            "Location",
            "Material / Code",
            "Unit",
            "Allocated",
            "Consumed",
            "Reserved",
            "Available",
            "Surplus",
          ]}
          rows={db.stocks.map((s) => [
            siteName(db, s.site),
            material(s.code).name + " / " + s.code,
            material(s.code).unit,
            s.allocated,
            s.consumed,
            s.reserved,
            available(s),
            s.surplus,
          ])}
        />
      )}
      {tab === "Material requests" && (
        <DataTable
          headers={["Request", "Project", "Code", "Required", "Fulfilled"]}
          rows={db.requests.map((r) => [r.id, siteName(db, r.project), r.code, r.qty, r.fulfilled])}
        />
      )}
      {tab === "Transfers" && (
        <DataTable
          headers={["Reference", "Source", "Destination", "Material", "Quantity", "Status"]}
          rows={db.records
            .filter((r) => r.kind === "transfer")
            .map((r) => [
              <OpenLink onClick={() => open("record", r.id)}>{r.id}</OpenLink>,
              siteName(db, r.from),
              siteName(db, r.to),
              r.code,
              r.qty + " " + material(r.code).unit,
              <Badge>{r.status}</Badge>,
            ])}
        />
      )}
    </Panel>
  );
}
export function OfferComparison({ selected, onSelect, request = procurement, offers = defaultOffers }) {
  const [differences, setDifferences] = useState(false);
  const unit = material(request.code).unit;
  const fields = [
    ["Material", (o) => material(o.code).name + " / " + o.code],
    ["Quantity", (o) => o.qty + " " + unit],
    ["Unit price", (o) => money(o.price)],
    [
      "Against target",
      (o) =>
        o.price === request.target
          ? "At target"
          : money(Math.abs(o.price - request.target)) +
            (o.price < request.target ? " below" : " above") +
            " / " +
            unit,
    ],
    ["Total price", (o) => money(o.qty * o.price)],
    ["Valid from", (o) => dateText(o.issued)],
    ["Valid until", (o) => dateText(o.valid)],
    ["Contact", (o) => o.contact],
  ];
  const visible = fields.filter(([, value]) => !differences || new Set(offers.map(value)).size > 1);
  const prices = offers.map((o) => o.price);
  const min = prices.length ? Math.min(...prices) : 0,
    max = prices.length ? Math.max(...prices) : 0;
  return (
    <div className="ad-compare">
      <div className="ad-compare-tools">
        <span>
          <b>{money(max - min)}</b> unit price spread
        </span>
        <label>
          <input type="checkbox" checked={differences} onChange={(e) => setDifferences(e.target.checked)} />
          Differences only
        </label>
      </div>
      <p className="ad-compare-hint">Scroll across to compare suppliers.</p>
      {!offers.length && <p className="ad-empty">No supplier offers are available.</p>}
      <div className="ad-comparison-cards" aria-label="Supplier offer cards">
        {offers.map(o => <article key={o.id}>
          <h3>{o.supplier}</h3><small>{o.id}</small>
          {selected === o.id && <Badge>Selected</Badge>}
          {onSelect && <label className="ad-offer-choice"><input type="radio" name="supplier-offer-card"
            checked={selected === o.id} disabled={o.valid < day()}
            onChange={() => onSelect(o.id)} aria-label={"Choose " + o.supplier} />Choose offer</label>}
          <dl>{visible.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value(o)}</dd></div>)}</dl>
        </article>)}
      </div>
      <div className="ad-compare-scroll" role="region" tabIndex={0} aria-label="Supplier offer comparison">
        <table>
          <thead>
            <tr>
              <th scope="col">Offer terms</th>
              {offers.map((o) => (
                <th key={o.id} scope="col" data-chosen={selected === o.id}>
                  <small>{o.id}</small>
                  <strong>{o.supplier}</strong>
                  {onSelect ? (
                    <label className="ad-offer-choice">
                      <input
                        type="radio"
                        name="supplier-offer"
                        checked={selected === o.id}
                        disabled={o.valid < day()}
                        onChange={() => onSelect(o.id)}
                        aria-label={"Choose " + o.supplier}
                      />{" "}
                      {selected === o.id ? "Chosen" : "Choose"}
                    </label>
                  ) : (
                    selected === o.id && <span className="ad-badge green">Selected</span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map(([label, value]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                {offers.map((o) => (
                  <td key={o.id} data-best={label === "Unit price" && o.price === min && min < max}>
                    {value(o)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
export function Procurement({ db, open }) {
  const r = db.records.find((r) => r.kind === "offer");
  return (
    <Panel
      title="Procurement overview"
      icon={PackageSearch}
      id="procurement"
      extra={<OpenLink onClick={() => open("record", r.id)}>Review offers</OpenLink>}
    >
      <p className="ad-note">
        {procurement.id} · {procurement.qty} t of {material(procurement.code).name} · Target{" "}
        {money(procurement.target)} / t · {r.offer ?? r.status}
      </p>
      <OfferComparison selected={r.offer} offers={db.supplierOffers.filter(o => o.requestId === procurement.id)} />
    </Panel>
  );
}
export function Finance({ db, open }) {
  const rows = db.records.filter((r) => r.kind === "payment");
  return (
    <Panel title="Financial overview" icon={CircleDollarSign} id="finance">
      <p className="ad-note">
        {rows.filter((p) => pending(p)).length} awaiting verification ·{" "}
        {rows.filter((p) => p.status === "Verified").length} verified
      </p>
      <DataTable
        headers={[
          "Payment / proof",
          "Project",
          "Amount",
          "Payment date",
          "Transaction ref.",
          "Status",
          "Verified by",
        ]}
        rows={rows.map((r) => [
          <OpenLink onClick={() => open("record", r.id)}>{r.id}</OpenLink>,
          siteName(db, r.project),
          money(r.amount),
          dateText(r.fields["Payment date"]),
          r.fields["Transaction reference"],
          <Badge>{r.status}</Badge>,
          r.status === "Verified" ? r.reviewer : "—",
        ])}
      />
    </Panel>
  );
}
export function Communication({ db, open }) {
  return (
    <Panel title="Communication" icon={Mail} id="communication">
      <div className="ad-pair">
        <div>
          <h3>Recent messages</h3>
          {db.messages.map((m) => (
            <div className="ad-mini" key={m.id}>
              <OpenLink onClick={() => open("message", m.id)}>{m.name}</OpenLink>
              <small>
                {m.from} · {dateText(m.date)}
              </small>
            </div>
          ))}
        </div>
        <div>
          <h3>Complaints</h3>
          {db.records
            .filter((r) => r.kind === "complaint")
            .map((r) => (
              <div className="ad-mini" key={r.id}>
                <OpenLink onClick={() => open("record", r.id)}>{r.title}</OpenLink>
                <small>
                  {dateText(r.date)} · {r.status}
                </small>
              </div>
            ))}
        </div>
      </div>
    </Panel>
  );
}
export function StaffDirectory({ open }) {
  const [role, setRole] = useState("All roles"),
    [spec, setSpec] = useState(""),
    [years, setYears] = useState(""),
    [availability, setAvailability] = useState("Any availability");
  const rows = staff.filter(
    (s) =>
      (role === "All roles" || s.role === role) &&
      s.specialty.toLowerCase().includes(spec.toLowerCase()) &&
      s.years >= Number(years) &&
      (availability === "Any availability" || s.available === (availability === "Available")),
  );
  return (
    <Panel title="Staff assignments" icon={HardHat}>
      <div className="ad-filters">
        <Select
          label="Staff role"
          value={role}
          onChange={setRole}
          options={["All roles", "Engineer", "Worker"]}
        />
        <input
          aria-label="Specialization or skill"
          placeholder="Specialization or skill"
          value={spec}
          onChange={(e) => setSpec(e.target.value)}
        />
        <input
          aria-label="Minimum years of experience"
          placeholder="Min. years"
          type="number"
          min="0"
          value={years}
          onChange={(e) => setYears(e.target.value)}
        />
        <Select
          label="Availability"
          value={availability}
          onChange={setAvailability}
          options={["Any availability", "Available", "Assigned"]}
        />
      </div>
      <DataTable
        headers={[
          "Name",
          "Role",
          "Specialization / skill",
          "Experience",
          "Availability",
          "Tasks / assignment dates",
          "Inspections",
        ]}
        rows={rows.map((s) => [
          <OpenLink onClick={() => open("staff", s.name)}>{s.name}</OpenLink>,
          s.role,
          s.specialty,
          s.years + " years",
          s.available ? "Available" : "Assigned",
          tasks
            .filter((t) => t.supervisor === s.name || t.worker === s.name)
            .map((t) => t.name + " (" + dateText(t.assigned) + ")")
            .join(", "),
          s.inspection ?? "—",
        ])}
      />
    </Panel>
  );
}
