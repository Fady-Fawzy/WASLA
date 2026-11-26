// These screens show the client overview, records, conversations and account settings.
import { useId, useState } from "react";
import { Link } from "react-router";
import { ArrowRight, Building2, CalendarDays, ChevronDown, ChevronRight, ClipboardList, FileCheck2, Mail, Plus, Search, SlidersHorizontal, Wallet } from "lucide-react";
import Conversation from "../../components/Conversation";
export { Conversation };
import siteImage from "../../assets/construction-planning.webp";
import PasswordToggle from "../../components/auth/PasswordToggle";
import { Badge, DataTable, Facts, OpenLink, Panel, Progress, Select } from "../../components/DashboardUI";
import { dateText, money } from "../admin/operations";
import { day } from "../admin/demoData";
import { demoPolicy } from "./clientState";

const recordSections = {
  requests: { intro: "Submit work and follow each request from your first brief.", key: "requests", action: "Submit New Request", form: "requestForm" },
  inspections: { intro: "Review upcoming visits, date requests and completed inspection results.", key: "inspections", action: "Request inspection date", form: "inspectionForm" },
  quotes: { intro: "Compare scopes, prices and validity before you make a decision.", key: "quotes" },
  projects: { intro: "Follow site progress, milestones and your assigned team.", key: "projects" },
  payments: { intro: "Record payments and follow WASLA’s verification. Demo submissions upload nothing to a server.", key: "payments", action: "Submit payment details", form: "paymentForm" },
  complaints: { intro: "Raise a concern and follow the response from WASLA.", key: "complaints", action: "Submit complaint", form: "complaintForm" },
};


const dateOf = (value) => value ? dateText(value) : "—";
const Button = ({ onClick, children, secondary = false }) => (
  <button type="button" className={secondary ? "ad-secondary" : "ad-primary"} onClick={onClick}>{children}</button>
);

function ProjectCard({ project, open }) {
  return (
    <article className="cl-project">
      <header><span>{project.id}</span><Badge>{project.status}</Badge></header>
      <h3>{project.title}</h3>
      <small>{project.location}</small>
      <div className="cl-project-progress"><span>Completion</span><Progress value={project.completion} /></div>
      <dl>
        <div><dt>Main engineer</dt><dd>{project.engineer}</dd></div>
        <div><dt>Expected completion</dt><dd>{dateOf(project.target)}</dd></div>
        <div><dt>Started</dt><dd>{dateOf(project.start)}</dd></div>
        {project.completed && <div><dt>Completed</dt><dd>{dateOf(project.completed)}</dd></div>}
      </dl>
      <OpenLink onClick={() => open("projects", project.id)}>View project details</OpenLink>
    </article>
  );
}

export function Overview({ account, data, open, pathFor, preferences }) {
  const [showAll, setShowAll] = useState(false);
  const active = data.projects.filter((item) => item.status !== "Completed");
  const pending = data.requests.filter((item) => item.status === "Pending");
  const quotes = data.quotes.filter(demoPolicy.quoteDecision);
  const payments = data.payments.filter((item) => item.status === "Pending");
  const inspections = data.inspections.filter((item) => item.needsConfirmation);
  const today = day();
  const nextVisit = data.inspections.filter((item) => item.status === "Scheduled" && item.date >= today)
    .sort((first, second) => first.date.localeCompare(second.date))[0];
  const kpis = [
    ["Active projects", active.length, Building2, "projects"],
    ["Pending requests", pending.length, ClipboardList, "requests"],
    ["Quotations awaiting decision", quotes.length, FileCheck2, "quotes"],
    ["Payments awaiting confirmation", payments.length, Wallet, "payments"],
  ];
  const actions = [
    ...quotes.map((item) => ["quotes", item, "Quotation ready to review", money(item.amount)]),
    ...inspections.map((item) => ["inspections", item, "Inspection needs confirmation", dateOf(item.date)]),
    ...payments.map((item) => ["payments", { ...item, title: item.reference }, "Payment awaiting verification", money(item.amount)]),
    ...active.filter((item) => item.updates.length).map((item) => ["projects", item, "Latest site update", item.updates[0].text]),
  ];
  const actionIcons = { quotes: FileCheck2, inspections: CalendarDays, payments: Wallet, projects: Building2 };
  const shownActions = showAll ? actions : actions.slice(0, 3);
  return (
    <>
      <section className="cl-welcome">
        <div className="cl-welcome-copy">
          <span>{account.company ?? account.type + " client"}</span>
          <h1>Welcome back, {account.name}</h1>
          <p>Manage your construction projects and stay updated every step of the way.</p>
          <Button onClick={() => open("requestForm")}><Plus size={18} aria-hidden="true" /> Submit New Request</Button>
        </div>
        <div className="cl-site-photo">
          <img src={siteImage} width="960" height="640" alt="" fetchPriority="high" />
          {nextVisit && <button className="cl-next-visit" onClick={() => open("inspections", nextVisit.id)}>
            <CalendarDays size={20} aria-hidden="true" />
            <span><small>Next site visit · {dateOf(nextVisit.date)}</small><strong>{nextVisit.title}</strong></span>
            <ChevronRight size={18} aria-hidden="true" />
          </button>}
        </div>
      </section>
      <div className="cl-kpis" aria-label="Workspace totals">
        {kpis.map(([label, value, Icon, kind]) => (
          <Link key={label} to={pathFor(kind)}>
            <span className="cl-kpi-icon"><Icon size={20} aria-hidden="true" /></span>
            <strong>{value}</strong><span>{label}</span>
          </Link>
        ))}
      </div>
      <div className="cl-overview-grid">
        <Panel title="Pending actions" className="cl-pending" extra={<span className="cl-action-count">{actions.length}</span>}>
          <ul className="cl-action-list" id="client-pending-actions">
            {shownActions.map(([kind, item, label, subtitle]) => {
              const Icon = actionIcons[kind];
              return <li key={item.id}>
                <button type="button" onClick={() => open(kind, item.id)}>
                  <span className="cl-action-icon"><Icon size={18} aria-hidden="true" /></span>
                  <span><small>{label}</small><strong>{item.title}</strong><small>{subtitle}</small></span>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </li>;
            })}
          </ul>
          {actions.length > 3 && <button className="cl-expand-actions" type="button" aria-expanded={showAll}
            aria-controls="client-pending-actions" onClick={() => setShowAll(!showAll)}>
            {showAll ? "Show fewer actions" : "Show all " + actions.length + " actions"}<ChevronDown size={16} aria-hidden="true" />
          </button>}
          {actions.length === 0 && <p className="ad-empty">You’re all caught up.</p>}
        </Panel>
        <Panel title="My active projects" className="cl-active" extra={<Link className="cl-text-link" to={pathFor("projects")}>All projects <ArrowRight size={15} aria-hidden="true" /></Link>}>
          <div className="cl-project-grid">{active.map((project) => <ProjectCard key={project.id} project={project} open={open} />)}</div>
          {active.length === 0 && <p className="ad-empty">You have no active projects yet.</p>}
        </Panel>
        {preferences?.home !== false && <Panel title="Recent activity" className="cl-recent">
          <ul className="cl-activity cl-panel-list">
            {[...data.notifications].sort((a,b) => b.date.localeCompare(a.date)).slice(0, 6).map((item) => (
              <li key={item.id}>
                <div><OpenLink onClick={() => open(item.kind === "messages" ? "conversations" : item.kind, item.recordId)}>{item.title}</OpenLink><small>{dateOf(item.date)}</small></div>
              </li>
            ))}
          </ul>
          {data.notifications.length === 0 && <p className="ad-empty">New activity will appear here.</p>}
        </Panel>}
      </div>
    </>
  );
}

function RecordRows({ section, open, rows, data }) {
  const name = (row) => <><OpenLink onClick={() => open(section, row.id)}>{row.title ?? row.id}</OpenLink>{row.title && <small>{row.id}</small>}</>;
  const badge = (row) => <Badge>{row.status}</Badge>;
  const projectName = (id) => data.projects.find((item) => item.id === id)?.title;
  const columns = {
    requests: [["Request", name], ["Type", (r) => r.type], ["Location", (r) => r.location], ["Submitted", (r) => dateOf(r.date)], ["Status", badge]],
    inspections: [["Inspection", name], ["Location", (r) => r.location], ["Scheduled date", (r) => r.status === "Pending" ? "Awaiting schedule" : dateOf(r.date)], ["Engineer", (r) => r.engineer ?? "To be assigned"], ["Status", badge]],
    quotes: [["Quotation", name], ["Work request", (r) => r.requestId], ["Total", (r) => money(r.amount)], ["Valid until", (r) => dateOf(r.validUntil)], ["Status", badge],
      ["Compare", (r) => data.quotes.filter((item) => item.requestId === r.requestId).length > 1 ? <OpenLink onClick={() => open("compare", r.requestId)}>Compare quotes</OpenLink> : "—"]],
    payments: [["Payment", name], ["Project", (r) => projectName(r.projectId)], ["Amount", (r) => money(r.amount)], ["Payment date", (r) => dateOf(r.date)], ["Transaction reference", (r) => r.reference], ["Proof", (r) => r.attachment?.name ?? r.attachment ?? "—"], ["Status", badge]],
    complaints: [["Complaint", name], ["Submitted", (r) => dateOf(r.date)], ["Status", badge]],
  }[section];
  return <DataTable headers={columns.map(([label]) => label)} rows={rows.map((row) => columns.map(([, render]) => render(row)))} empty="No records match your search or filters." />;
}

export function Records({ section, title, data, open }) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterId = useId();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("All statuses");
  const [sort, setSort] = useState("Newest first");
  const [projectTab, setProjectTab] = useState("Active");
  const appliedFilterCount = Number(status !== "All statuses") + Number(sort !== "Newest first");
  const { intro, action, form, key } = recordSections[section];
  const records = data[key];
  const statuses = ["All statuses", ...new Set(records.map((row) => row.status)), status].filter((value, index, list) => list.indexOf(value) === index);
  const searched = records.filter((item) =>
    [item.id, item.title, item.type, item.location, item.reference, item.engineer, data.projects.find((project) => project.id === item.projectId)?.title]
      .join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const rows = section === "projects"
    ? searched.filter((item) => (item.status === "Completed") === (projectTab === "Completed"))
    : searched.filter((item) => status === "All statuses" || item.status === status)
      .sort((a,b) => sort === "Newest first" ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date));

  return (
    <>
      <header className="cl-page-title">
        <div><h1>{title}</h1><p>{intro}</p></div>
        {action && <Button onClick={() => open(form)}><Plus size={18} aria-hidden="true" />{action}</Button>}
      </header>
      <Panel title={section === "projects" ? projectTab + " projects" : "Records"} extra={<span className="cl-record-total">{rows.length} of {records.length}</span>}>
        <div className="cl-filters">
          <label className="cl-search-field"><Search size={17} aria-hidden="true" /><input type="search" aria-label={"Search " + title.toLowerCase()} placeholder="Search records…" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
          {section === "projects" ? (
            <div className="ad-tabs cl-tabs" role="group" aria-label="Project groups">
              {["Active", "Completed"].map((name) => <button type="button" key={name} aria-pressed={name === projectTab} onClick={() => setProjectTab(name)}>{name}</button>)}
            </div>
          ) : (
            <>
              <button type="button" className="ad-secondary cl-filter-toggle" aria-expanded={filtersOpen} aria-controls={filterId}
                onClick={() => setFiltersOpen(!filtersOpen)}><SlidersHorizontal size={16} aria-hidden="true" />Filters{appliedFilterCount > 0 && <span>({appliedFilterCount})</span>}</button>
              <div className="cl-filter-options" id={filterId} data-open={filtersOpen}>
                <Select label="Filter by status" value={status} onChange={setStatus} options={statuses} />
                <Select label="Sort by date" value={sort} onChange={setSort} options={["Newest first", "Oldest first"]} />
              </div>
            </>
          )}
        </div>
        {section === "projects" ? (
          rows.length ? <div className="cl-project-grid">{rows.map((project) => <ProjectCard key={project.id} project={project} open={open} />)}</div> :
            <p className="ad-empty">No projects match this view.</p>
        ) : (
          <RecordRows section={section} open={open} rows={rows} data={data} />
        )}
      </Panel>
    </>
  );
}

export function Messages({ data, apply }) {
  const [active, setActive] = useState(data.conversations[0]?.id);
  const thread = data.conversations.find((item) => item.id === active);
  return (
    <>
      <header className="cl-page-title"><div><h1>Messages</h1><p>Keep conversations with your project team and WASLA in one place.</p></div></header>
      <div className="cl-messages-layout">
        <Panel title="Conversations" icon={Mail}>
          {thread && <select className="cl-thread-picker" aria-label="Choose conversation" value={active}
            onChange={(event) => setActive(event.target.value)}>
            {data.conversations.map((item) => <option key={item.id} value={item.id}>{item.title} · {item.contact}</option>)}
          </select>}
          <ul className="cl-threads">
            {data.conversations.map((item) => (
              <li key={item.id}><button type="button" aria-pressed={item.id === active} onClick={() => setActive(item.id)}><b>{item.title}</b><small>{item.contact} · {item.role}</small></button></li>
            ))}
          </ul>
          {!data.conversations.length && <p className="ad-empty">You have no conversations yet.</p>}
        </Panel>
        {thread && <Panel title={thread.title}><Conversation thread={thread} key={thread.id} apply={apply} /></Panel>}
      </div>
    </>
  );
}

export function Account({ section, account, data, open, preferences = {}, apply }) {
  const [visible, setVisible] = useState(false);
  const [passwordResult, setPasswordResult] = useState(null);
  if (section === "profile") {
    const corporate = account.type === "Corporate";
    return (
      <>
        <header className="cl-page-title"><div><h1>My Profile</h1><p>Review the contact details linked to your client workspace.</p></div></header>
        <div className="cl-account-grid">
          <Panel title="Personal information">
            <div className="cl-panel-body">
              <div className="cl-identity"><span className="cl-avatar">{account.initials}</span><h3>{account.name}</h3><Badge>{account.type}</Badge></div>
              <Facts values={{ "Full name": account.name, Email: account.email, Phone: account.phone, Address: account.address, "Client type": account.type }} />
            </div>
          </Panel>
          {corporate && <Panel title="Company information">
            <div className="cl-panel-body"><Facts values={{ Company: account.company, "Company contact person": account.contact, Email: account.companyEmail, Phone: account.companyPhone, Address: account.companyAddress }} />
              <OpenLink onClick={() => open("conversations", data.conversations.find((item) => item.role === "Corporate account desk")?.id)}>Contact corporate support</OpenLink>
            </div>
          </Panel>}
        </div>
      </>
    );
  }
  return (
    <>
      <header className="cl-page-title"><div><h1>Settings</h1><p>Manage workspace preferences and preview the password change form.</p></div></header>
      <div className="cl-account-grid">
        <Panel title="Preferences">
          <form className="cl-form cl-panel-body" onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            apply({ action: "preferences", values: { home: fields.get("home") === "on", activity: fields.get("activity") === "on" } }, "Demo preferences saved.");
          }}>
            <label className="cl-check"><input type="checkbox" name="home" defaultChecked={preferences.home ?? true} /> Show recent activity on the overview</label>
            <label className="cl-check"><input type="checkbox" name="activity" defaultChecked={preferences.activity ?? true} /> Show unread notification indicator</label>
            <button className="ad-primary cl-fit" type="submit">Save preferences</button>
          </form>
        </Panel>
        <Panel title="Change password">
          <form className="cl-form cl-panel-body" onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const fields = new FormData(form);
            if (fields.get("new") !== fields.get("confirm")) {
              setPasswordResult({ error: true, text: "The new passwords do not match." });
              return;
            }
            setPasswordResult({ text: "Form checked. Password changes require authentication integration." });
            form.reset();
            setVisible(false);
          }}>
            <label>Current password<input type="password" name="current" autoComplete="current-password" required /></label>
            <label htmlFor="client-new-password">New password</label>
            <div className="cl-password">
              <input id="client-new-password" type={visible ? "text" : "password"} name="new" required autoComplete="new-password" />
              <PasswordToggle visible={visible} onToggle={() => setVisible(!visible)} />
            </div>
            <label>Confirm new password<input type="password" name="confirm" required autoComplete="new-password" /></label>
            {passwordResult && <p role={passwordResult.error ? "alert" : "status"} className={passwordResult.error ? "cl-error" : "cl-feedback"}>{passwordResult.text}</p>}
            <button className="ad-secondary cl-fit" type="submit">Check password form</button>
          </form>
        </Panel>
      </div>
    </>
  );
}
