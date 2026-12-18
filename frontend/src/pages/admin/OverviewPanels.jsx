// These panels display schema-aligned projects, site/warehouse stock, supplier offers, finance and staff metrics.
import { isValidElement, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { adminPath } from "./navigation";
import { comparisonByMaterial } from "./supplierOffersModel";
import { isOpenOffer, offerKeyOf } from "../../services/schema/offerStatus";
import {
  ArrowLeftRight,
  Boxes,
  Building2,
  CircleDollarSign,
  ClipboardList,
  HardHat,
  Mail,
  PackageSearch,
  ArrowUpRight,
  PanelsTopLeft,
  SlidersHorizontal,
  Table2,
} from "lucide-react";
import { formatCalendarParts } from "../../utils/dateFormat";
import { day, offers as defaultOffers, procurement, staff, tasks as defaultTasks } from "./demoData";
import {
  can,
  dateText,
  defaultPaymentFilter,
  material,
  money,
  overdue,
  pending,
  receivesComplaints,
  siteName,
  staffOnTask,
  workerAvailabilityLabel,
} from "./operations";
import { AnimatedNumber, Badge, CellLines, DataTable, DueDate, OpenLink, Panel, Progress, Select, TabButton, useAnyDialogOpen } from "../../components/DashboardUI";
import StockBalancesGrouped from "./StockBalancesGrouped";
import PaymentsGrouped, { PaymentSummaryStrip } from "./PaymentsGrouped";
import { buildPaymentGroups } from "./paymentsModel";
import { suggestionCount } from "./movementModel";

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
    // Suggested movements wait for a decision too, so they count with the pending transfer records.
    ["Pending transfers", count("transfer") + suggestionCount(db), ArrowLeftRight, "Inventory", "Material Transfers"],
  ];
  return (
    <section aria-label="Operational indicators" className="ad-metrics">
      {items
        // Only client payments are verified by an admin; suppliers verify their own.
        .filter((i) => can(profile, i[3]) && (i[4] !== "Payments" || (profile?.paymentKinds ?? ["client"]).includes("client")))
        .map(([label, num, Icon, , target]) => (
          <Link key={label} to={adminPath(target)}>
            <span className="ad-metric-icon">
              <Icon size={19} aria-hidden="true" />
            </span>
            <ArrowUpRight size={15} aria-hidden="true" />
            <strong><AnimatedNumber value={num} /></strong>
            <span>{label}</span>
          </Link>
        ))}
    </section>
  );
}
const allProjectStatuses = "All statuses";

function ProjectBoard({ rows, open, sort }) {
  return (
    <ul className="ad-site-board" aria-label="Project cards">
      {rows.map((project) => {
        const parts = formatCalendarParts(project.end);
        return (
          <li key={project.id}>
            <div className="ad-handover">
              {sort === "Completion" ? <><span>Complete</span><strong>{project.completion}%</strong></> : <><span>Target</span>
              <time dateTime={project.end} aria-label={dateText(project.end)}>
                <b>{parts.day}</b>
                {parts.monthYear}
              </time></>}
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
        );
      })}
    </ul>
  );
}

export function Projects({ db, open, action = null }) {
  const [params, setParams] = useSearchParams();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterId = useId();
  const view = params.get("view") === "table" ? "Table" : "Cards";
  const urlQuery = params.get("q") || "";
  // Typing stays local: the URL (and with it the whole admin page) updates once the typing pauses,
  // and the list filters at low priority so the field never waits for it.
  const [query, setQuery] = useState(urlQuery);
  const filterQuery = useDeferredValue(query);
  const lastWritten = useRef(urlQuery);
  useEffect(() => {
    if (urlQuery !== lastWritten.current) {
      lastWritten.current = urlQuery;
      setQuery(urlQuery);
    }
  }, [urlQuery]);
  useEffect(() => {
    if (query === lastWritten.current) return undefined;
    const timer = window.setTimeout(() => {
      lastWritten.current = query;
      change({ q: query }, true);
    }, 300);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- change reads the latest params itself.
  }, [query]);
  const statuses = [allProjectStatuses, ...new Set(db.projects.map(p => p.status))];
  const status = statuses.find(s => s.toLowerCase().replaceAll(" ", "-") === params.get("projectStatus")) ?? allProjectStatuses;
  const sort = params.get("sort") === "completion" ? "Completion" : "Target date";
  const active = [["q", query], ["projectStatus", status !== allProjectStatuses && status], ["sort", sort === "Completion" && sort]].filter(([, value]) => value);
  function change(values, replace = false) {
    if ("q" in values) {
      lastWritten.current = values.q || "";
      setQuery(values.q || "");
    }
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(values)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      return next;
    }, { replace, preventScrollReset: true });
  }
  const taskList = db.tasks ?? defaultTasks;
  const rows = useMemo(() => {
    const term = filterQuery.toLowerCase();
    return db.projects
      .filter(
        (p) =>
          (status === allProjectStatuses || p.status === status) &&
          [p.name, p.id, p.client, p.engineer].join(" ").toLowerCase().includes(term),
      )
      .sort((a, b) => (sort === "Completion" ? b.completion - a.completion : a.end.localeCompare(b.end)));
  }, [db.projects, status, sort, filterQuery]);
  return (
    <Panel
      title="Projects overview"
      icon={Building2}
      id="projects"
      className="ad-projects"
      extra={
        <div className="ad-panel-tools">
        {action}
        <div className="ad-view-switch" role="group" aria-label="Project display">
          {[
            ["Cards", PanelsTopLeft],
            ["Table", Table2],
          ].map(([name, Icon]) => (
            <TabButton
              key={name}
              active={view === name}
              layoutId={`admin-projects-view-${filterId}`}
              variant="pill"
              onClick={() => change({ view: name === "Table" && "table" })}
            >
              <Icon size={15} aria-hidden="true" />
              {name}
            </TabButton>
          ))}
        </div>
        </div>
      }
    >
      <button type="button" className="ad-filter-disclosure" aria-expanded={filtersOpen} aria-controls={filterId} onClick={() => setFiltersOpen(!filtersOpen)}>
        <SlidersHorizontal size={15} aria-hidden="true" />
        Filters{active.length > 0 && <b>{active.length} active</b>}
      </button>
      <div className="ad-filters" id={filterId} data-expanded={filtersOpen}>
        <input
          aria-label="Search projects"
          name="project-search"
          enterKeyHint="search"
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          placeholder="Search projects…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Select
          label="Project status"
          value={status}
          onChange={s => change({ projectStatus: s !== allProjectStatuses && s.toLowerCase().replaceAll(" ", "-") })}
          options={statuses}
        />
        <Select
          label="Sort projects by"
          value={sort}
          onChange={s => change({ sort: s === "Completion" && "completion" })}
          options={["Target date", "Completion"]}
        />
      </div>
      {active.length > 0 && <div className="ad-applied-filters" aria-label="Applied filters">
        {active.map(([key, label]) => <button type="button" key={key} aria-label={`Remove ${label} filter`} onClick={() => change({ [key]: null })}>{label} ×</button>)}
      </div>}
      {!rows.length ? (
        <div className="ad-empty">{db.projects.length ? "No projects match your filters." : "No projects yet."}
          {db.projects.length > 0 && <button type="button" className="wasla-link" onClick={() => change({ q: null, projectStatus: null, sort: null })}>Clear filters</button>}
        </div>
      ) : view === "Cards" ? (
        <ProjectBoard rows={rows} open={open} sort={sort} />
      ) : (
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
            taskList.filter((t) => t.project === p.id && overdue(t)).length,
            money(p.budget),
          ])}
        />
      )}
    </Panel>
  );
}

const inventoryTabs = ["Stock balances", "Material requests", "Transfers"];

/** What the system has lined up for each line of a request: covered, delivered and anything short. */
function CoverageLines({ items }) {
  return (
    <ul className="ws-cell-lines">
      {items.map((line) => {
        const unit = material(line.code)?.unit ?? "";
        return (
          <li key={line.code}>
            <span>
              Covered {line.covered ?? 0} · Delivered {line.delivered ?? 0}
              {unit && ` ${unit}`}
            </span>
            {line.shortage > 0 && <small className="ad-mv-short">Short {line.shortage}{unit && ` ${unit}`}</small>}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * `requestAction(request)`, when given, adds a Decision cell to each material request row. `requestNote` is
 * a sentence shown above the requests.
 */
export function Inventory({ db, open, initialTab = "Stock balances", requestAction = null, requestNote = null }) {
  const tabGroupId = useId();
  const [tab, setTab] = useState(inventoryTabs.includes(initialTab) ? initialTab : "Stock balances");
  // A dispatch or receipt confirmed in the drawer is counted here once the drawer closes, so the move is seen.
  const dialogOpen = useAnyDialogOpen();
  return (
    <Panel title="Inventory & materials" icon={Boxes} id="inventory">
      <div className="wasla-tabs" role="group" aria-label="Inventory sections">
        {inventoryTabs.map((t) => (
          <TabButton
            key={t}
            active={tab === t}
            layoutId={`admin-inventory-tabs-${tabGroupId}`}
            onClick={() => setTab(t)}
          >
            {t}
          </TabButton>
        ))}
      </div>
      {tab === "Stock balances" && (
        <StockBalancesGrouped db={db} open={open} dialogOpen={dialogOpen} />
      )}
      {tab === "Material requests" && (
        <>
          {requestNote && <p className="wasla-note">{requestNote}</p>}
          <DataTable
            headers={["Request", "Project", "Priority", "Material lines", "Coverage", "Needed by", "Status", ...(requestAction ? ["Decision"] : [])]}
            rowKeys={db.requests.map((r) => r.id)}
            rows={db.requests.map((r) => [
              r.id,
              siteName(db, r.project),
              <Badge>{r.priority ?? "Normal"}</Badge>,
              <CellLines lines={(r.items ?? [{ code: r.code, qty: r.qty }]).map((i) => [material(i.code)?.name ?? i.code, `${i.code} · ${i.qty} ${material(i.code)?.unit ?? ""}`.trim()])} />,
              r.items?.length ? <CoverageLines items={r.items} /> : "—",
              r.neededBy ? <DueDate value={r.neededBy} /> : "—",
              <Badge>{r.status ?? "Pending"}</Badge>,
              ...(requestAction ? [requestAction(r)] : []),
            ])}
          />
        </>
      )}
      {tab === "Transfers" && (
        <DataTable
          headers={["Reference", "Type", "Source", "Destination", "Material", "Quantity", "Status"]}
          rows={db.records
            .filter((r) => r.kind === "transfer")
            .map((r) => [
              <OpenLink onClick={() => open("record", r.id)}>{r.id}</OpenLink>,
              r.transferType ?? "Transfer",
              siteName(db, r.from),
              siteName(db, r.to),
              r.code,
              r.qty + " " + (material(r.code)?.unit ?? ""),
              <Badge>{r.status}</Badge>,
            ])}
        />
      )}
    </Panel>
  );
}

/**
 * The offers on one company material request. The admin chooses ONE whole offer (all of its
 * materials) with the radios at the top; accepting it rejects the request's other offers. The
 * per-material comparison below is for reading only and highlights the chosen offer's lines.
 * `selected` is a whole-offer key (`offerKeyOf`), never a single material line.
 */
export function OfferComparison({ selected, onSelect, request = procurement, offers = defaultOffers }) {
  if (!offers.length) return <p className="ad-empty">No supplier offers are available.</p>;
  return (
    <>
      <OfferChoice request={request} offers={offers} selected={selected} onSelect={onSelect} />
      <h3 className="ad-compare-heading">Compare by material</h3>
      {comparisonByMaterial(request, offers).map((group) => (
        <MaterialComparison key={group.code} {...group} selected={selected} />
      ))}
    </>
  );
}

/** One card per whole offer: its supplier, what it covers and its total, with one radio each. */
function OfferChoice({ request, offers, selected, onSelect }) {
  const wanted = request.items?.length ?? (request.code ? 1 : 0);
  const whole = new Map();
  for (const row of offers) {
    const key = offerKeyOf(row);
    if (!whole.has(key)) whole.set(key, { key, supplier: row.supplier, valid: row.valid, status: row.status, lines: [] });
    whole.get(key).lines.push(row);
  }
  const today = day();
  return (
    <fieldset className="ad-offer-picker">
      <legend>{onSelect ? "Choose one offer for this request" : "Offers on this request"}</legend>
      {[...whole.values()].map((offer) => {
        const total = offer.lines.reduce((sum, line) => sum + line.qty * line.price, 0);
        const open = isOpenOffer(offer, today);
        const chosen = selected === offer.key;
        return (
          <label key={offer.key} className="ad-offer-option" data-chosen={chosen || undefined} data-closed={!open || undefined}>
            {onSelect && (
              <input
                type="radio"
                name="supplier-offer"
                value={offer.key}
                checked={chosen}
                disabled={!open}
                onChange={() => onSelect(offer.key)}
              />
            )}
            <span className="ad-offer-option-main">
              <strong>{offer.supplier}</strong>
              <small>
                {offer.key} · {offer.lines.length}
                {wanted ? ` of ${wanted}` : ""} {offer.lines.length === 1 ? "material" : "materials"} · valid until {dateText(offer.valid)}
              </small>
            </span>
            <span className="ad-offer-option-total">{money(total)}</span>
            {chosen && !onSelect ? <Badge>Selected</Badge> : !open && <Badge>{offer.valid && offer.valid < today ? "Expired" : offer.status}</Badge>}
          </label>
        );
      })}
    </fieldset>
  );
}

function MaterialComparison({ name, code, target, unit, offers, selected }) {
  const [differences, setDifferences] = useState(false);
  const fields = [
    ["Material", () => name + " / " + code],
    ["Offered quantity", (o) => o.qty + " " + unit],
    ["Unit price", (o) => money(o.price)],
    [
      "Against target",
      (o) =>
        target == null ? "—" : o.price === target ? (
          "At target"
        ) : (
          <span className="ws-vs-target" data-tone={o.price < target ? "below" : "above"}>
            {money(Math.abs(o.price - target))} {o.price < target ? "below" : "above"} / {unit}
          </span>
        ),
    ],
    ["Total price", (o) => money(o.qty * o.price)],
    ["Valid from", (o) => dateText(o.issued)],
    ["Valid until", (o) => dateText(o.valid)],
  ];
  // Compared by what they show, so a styled cell counts as the same when its text is.
  const shown = (value, o) => { const v = value(o); return isValidElement(v) ? JSON.stringify(v.props) : v; };
  const visible = fields.filter(([, value]) => !differences || new Set(offers.map((o) => shown(value, o))).size > 1);
  const prices = offers.map((o) => o.price);
  const min = prices.length ? Math.min(...prices) : 0,
    max = prices.length ? Math.max(...prices) : 0;
  return (
    <div className="ad-compare">
      <h4>{name} · {code}</h4>
      <p className="wasla-note">{target == null ? "No target price" : `Target ${money(target)} / ${unit}`}</p>
      {offers.length > 1 && <div className="ad-compare-tools">
        <span>
          <b>{money(max - min)}</b> unit price spread
        </span>
        <label>
          <input type="checkbox" checked={differences} onChange={(e) => setDifferences(e.target.checked)} />
          Differences only
        </label>
      </div>}
      <div className="ad-comparison-cards" aria-label="Supplier offer cards">
        {offers.map((o) => (
          <article key={o.id} data-chosen={selected === offerKeyOf(o) || undefined}>
            <h3>{o.supplier}</h3><small>{o.id}</small>
            {selected === offerKeyOf(o) && <Badge>Chosen</Badge>}
            <dl>{visible.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value(o)}</dd></div>)}</dl>
          </article>
        ))}
      </div>
      <div className="ad-compare-scroll" role="region" tabIndex={0} aria-label={`Supplier offer comparison for ${code}`}>
        <table>
          <thead>
            <tr>
              <th scope="col">Offer terms</th>
              {offers.map((o) => (
                <th key={o.id} scope="col" data-chosen={selected === offerKeyOf(o)}>
                  <small>{o.id}</small>
                  <strong>{o.supplier}</strong>
                  {selected === offerKeyOf(o) && <span className="ad-badge green">Chosen</span>}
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
  const req = db.companyRequests[0];
  const r = db.records.find((r) => r.kind === "offer" && r.who === req?.id);
  if (!req) {
    return (
      <Panel title="Procurement overview" icon={PackageSearch} id="procurement">
        <p className="ad-empty">No company material requests yet.</p>
      </Panel>
    );
  }
  return (
    <Panel
      title="Procurement overview"
      icon={PackageSearch}
      id="procurement"
      extra={r && <OpenLink onClick={() => open("record", r.id)}>Review offers</OpenLink>}
    >
      <p className="wasla-note">
        {req.id} · {r?.offer ?? r?.status ?? req.status ?? "Open"}
      </p>
      <OfferComparison selected={r?.offer} request={req} offers={db.supplierOffers.filter((o) => o.requestId === req.id)} />
    </Panel>
  );
}

const financeTabs = [
  ["Supplier payments", "supplier"],
  ["Client payments", "client"],
];

/**
 * Payments out to suppliers (recorded by an admin, verified by the supplier) and in from clients
 * (recorded by the client, verified by an admin), on separate tabs.
 */
export function Finance({ db, open, profile = null, action = null, detailed = false }) {
  const tabGroupId = useId();
  // The General Admin sees client payments, the Material Admin supplier payments, the Super Admin both.
  const tabs = financeTabs.filter(([, kind]) => (profile?.paymentKinds ?? ["supplier", "client"]).includes(kind)).map(([label]) => label);
  const [tab, setTab] = useState(tabs[0]);
  const [chosenStatus, setChosenStatus] = useState({});
  const activeTab = tabs.includes(tab) ? tab : tabs[0];
  const clientTab = activeTab === "Client payments";
  // Stable between renders, so the grouped payment view below keeps its memoised groups.
  const rows = useMemo(
    () => db.records.filter((r) => r.kind === "payment" && (r.paymentKind === "client") === clientTab),
    [db.records, clientTab],
  );
  const kind = clientTab ? "client" : "supplier";
  // The Payments page leads with the summary tiles, outside the panel like the other modules; the overview
  // panel keeps a one-line count instead, so the two never say the same thing twice.
  const summary = useMemo(() => (detailed ? buildPaymentGroups(db, rows, { kind }).summary : null), [db, rows, kind, detailed]);
  const shownStatus = chosenStatus[activeTab] ?? (detailed && defaultPaymentFilter(rows) === "Pending" ? "Pending" : "All statuses");
  const setStatus = (status) => setChosenStatus((current) => ({ ...current, [activeTab]: status }));
  const kindTabs = tabs.length > 1 && (
    <div className="wasla-tabs" role="group" aria-label="Payment kinds">
      {tabs.map((t) => (
        <TabButton key={t} active={activeTab === t} layoutId={`admin-finance-tabs-${tabGroupId}`} onClick={() => setTab(t)}>
          {t}
        </TabButton>
      ))}
    </div>
  );
  const panel = (
    <Panel title={detailed ? activeTab : "Finance overview"} icon={CircleDollarSign} id="finance" extra={!clientTab && action}>
      {!detailed && kindTabs}
      {!detailed && (
        <p className="wasla-note">
          {rows.filter((p) => p.status === "Pending").length} awaiting {clientTab ? "your" : "supplier"} verification ·{" "}
          {rows.filter((p) => p.status === "Verified").length} verified
        </p>
      )}
      <PaymentsGrouped
        key={kind}
        db={db}
        rows={rows}
        kind={kind}
        open={open}
        profile={profile}
        defaultPending={detailed}
        chosenStatus={chosenStatus[activeTab]}
        onStatusChange={setStatus}
      />
    </Panel>
  );
  if (!detailed) return panel;
  return (
    <>
      {kindTabs && <div className="ad-page-tabs">{kindTabs}</div>}
      <PaymentSummaryStrip
        summary={summary}
        kind={kind}
        statusFilter={shownStatus}
        onTogglePending={() => setStatus(shownStatus === "Pending" ? "All statuses" : "Pending")}
      />
      {panel}
    </>
  );
}

export function Communication({ db, open, profile }) {
  // The Super Admin receives every complaint; other admins see the ones they sent.
  const receives = receivesComplaints(profile);
  const complaints = db.records.filter((r) => r.kind === "complaint" && (receives || r.mine));
  return (
    <Panel title="Communication" icon={Mail} id="communication">
      <div className="ad-pair">
        <div>
          <h3>Recent messages</h3>
          {db.messages.length ? (
            db.messages.map((m) => (
              <div className="ad-mini" key={m.id}>
                <OpenLink onClick={() => open("message", m.id)}>{m.subject ?? m.name}</OpenLink>
                <small>
                  {m.from} · {dateText(m.date)}
                </small>
              </div>
            ))
          ) : (
            <p className="ad-empty">No recent messages.</p>
          )}
        </div>
        <div>
          <h3>{receives ? "Complaints" : "Your complaints"}</h3>
          {complaints.length ? (
            complaints.map((r) => (
              <div className="ad-mini" key={r.id}>
                <OpenLink onClick={() => open("record", r.id)}>{r.title}</OpenLink>
                <small>
                  {dateText(r.date)} · {r.status}
                </small>
              </div>
            ))
          ) : (
            <p className="ad-empty">{receives ? "No complaints submitted." : "You have not sent any complaints."}</p>
          )}
        </div>
      </div>
    </Panel>
  );
}

export function StaffDirectory({ db, open, action = null }) {
  const [role, setRole] = useState("All roles"),
    [spec, setSpec] = useState(""),
    [years, setYears] = useState(""),
    [availability, setAvailability] = useState("Any availability");
  const list = (db?.users ?? staff).filter((s) => ["Engineer", "Worker"].includes(s.role));
  const taskList = db?.tasks ?? defaultTasks;

  const rows = list.filter(
    (s) =>
      (role === "All roles" || s.role === role) &&
      (s.specialty ?? "").toLowerCase().includes(spec.toLowerCase()) &&
      (years === "" || (s.role === "Engineer" && Number(s.years ?? 0) >= Number(years))) &&
      (availability === "Any availability" || (s.role === "Worker" && workerAvailabilityLabel(s) === availability)),
  );

  return (
    <Panel title="Staff assignments" icon={HardHat} extra={action}>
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
          aria-label="Minimum engineer experience"
          placeholder="Min. engineer years"
          type="number"
          inputMode="numeric"
          min="0"
          value={years}
          onChange={(e) => setYears(e.target.value)}
        />
        <Select
          label="Worker availability"
          value={availability}
          onChange={setAvailability}
          options={["Any availability", "Available", "Assigned", "Inactive"]}
        />
      </div>
      <DataTable
        headers={[
          "Name",
          "Role",
          "Specialization / Skills",
          "Experience",
          "Availability",
          "Active task / Assignments",
          "Account status",
        ]}
        rows={rows.map((s) => [
          <OpenLink onClick={() => open("staff", s.name)}>{s.name}</OpenLink>,
          s.role,
          s.specialty ?? "—",
          s.role === "Engineer" ? `${s.years ?? 0} years` : "—",
          workerAvailabilityLabel(s),
          taskList
            .filter((t) => staffOnTask(s, t))
            .map((t) => `${t.id} · ${t.name}`)
            .join(", ") || (s.taskId ?? "None"),
          <Badge>{s.accStatus ?? "Active"}</Badge>,
        ])}
      />
    </Panel>
  );
}
