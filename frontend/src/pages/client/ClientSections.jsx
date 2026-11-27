// These screens render schema-aligned Client overview, records, direct messages and profile settings.
import { useId, useState } from "react";
import { Link } from "react-router";
import {
  ArrowRight, Building2, CalendarDays, ChevronDown, ChevronRight,
  ClipboardList, FileCheck2, Mail, MessageSquareWarning, Plus, Search, SlidersHorizontal,
} from "lucide-react";
import Conversation from "../../components/Conversation";
export { Conversation };
import siteImage from "../../assets/construction-planning.webp";
import PasswordToggle from "../../components/auth/PasswordToggle";
import { Badge, DataTable, Facts, OpenLink, Panel, Progress, Select } from "../../components/DashboardUI";
import { dateText, money } from "../admin/operations";
import { day } from "../admin/demoData";
import { clientPolicy } from "./clientState";

const recordSections = {
  requests: { intro: "Submit work requests and manage Pending briefs before quotation.", key: "requests", action: "Submit New Request", form: "requestForm" },
  inspections: { intro: "Review project-linked site inspections scheduled by WASLA Administration.", key: "inspections" },
  quotes: { intro: "Compare total quotation amounts, validity dates and scope summaries before deciding.", key: "quotations" },
  projects: { intro: "Follow construction progress, assigned project tasks and allocated materials.", key: "projects" },
  complaints: { intro: "Raise a complaint with WASLA Administration and track its current status.", key: "complaints", action: "Submit complaint", form: "complaintForm" },
};

const dateOf = (value) => (value ? dateText(String(value).slice(0, 10)) : "—");
const Button = ({ onClick, children, secondary = false }) => (
  <button type="button" className={secondary ? "ad-secondary" : "ad-primary"} onClick={onClick}>{children}</button>
);

function ProjectCard({ project, open }) {
  return (
    <article className="cl-project">
      <header><span>{project.displayRef}</span><Badge>{project.status}</Badge></header>
      <h3>{project.name}</h3>
      <small>{project.location}</small>
      <div className="cl-project-progress"><span>Completion</span><Progress value={project.completionPercent} /></div>
      <dl>
        <div><dt>Main engineer</dt><dd>{project.engineerName ?? "—"}</dd></div>
        <div><dt>Target completion</dt><dd>{dateOf(project.targetDate)}</dd></div>
        <div><dt>Started</dt><dd>{dateOf(project.startDate)}</dd></div>
        {project.actualEndDate && <div><dt>Completed</dt><dd>{dateOf(project.actualEndDate)}</dd></div>}
      </dl>
      <OpenLink onClick={() => open("projects", project.id)}>View project details</OpenLink>
    </article>
  );
}

export function Overview({ account, data, open, pathFor, showHomeActivity = true }) {
  const [showAll, setShowAll] = useState(false);
  const activeProjects = data.projects.filter((item) => item.status !== "Completed");
  const pendingRequests = data.requests.filter((item) => item.status === "Pending");
  const actionableQuotes = data.quotations.filter(clientPolicy.quoteDecision);
  const openComplaints = data.complaints.filter((item) => item.status === "Open");
  const today = day();
  const nextVisit = data.inspections
    .filter((item) => item.status === "Scheduled" && String(item.date).slice(0, 10) >= today)
    .sort((first, second) => String(first.date).localeCompare(String(second.date)))[0];

  const kpis = [
    ["Active projects", activeProjects.length, Building2, "projects"],
    ["Pending requests", pendingRequests.length, ClipboardList, "requests"],
    ["Quotations awaiting decision", actionableQuotes.length, FileCheck2, "quotes"],
    ["Open complaints", openComplaints.length, MessageSquareWarning, "complaints"],
  ];

  const actions = [
    ...actionableQuotes.map((item) => ["quotes", item, `${item.displayRef} · Quotation ready to decide`, money(item.proposedTotalAmount)]),
    ...pendingRequests.map((item) => ["requests", item, `${item.displayRef} · Pending work request`, item.siteAddress]),
    ...openComplaints.map((item) => ["complaints", { ...item, title: item.subject }, `${item.displayRef} · Open complaint`, dateOf(item.sentDate)]),
  ];
  const actionIcons = { quotes: FileCheck2, requests: ClipboardList, complaints: MessageSquareWarning };
  const shownActions = showAll ? actions : actions.slice(0, 3);

  return (
    <>
      <section className="cl-welcome">
        <div className="cl-welcome-copy">
          <span>Client Workspace · {account.displayRef ?? "WASLA"}</span>
          <h1>Welcome back, {account.name}</h1>
          <p>Submit work requests, review quotations and follow your construction projects.</p>
          <Button onClick={() => open("requestForm")}><Plus size={18} aria-hidden="true" /> Submit New Request</Button>
        </div>
        <div className="cl-site-photo">
          <img src={siteImage} width="960" height="640" alt="" fetchPriority="high" />
          {nextVisit && (
            <button type="button" className="cl-next-visit" onClick={() => open("inspections", nextVisit.id)}>
              <CalendarDays size={20} aria-hidden="true" />
              <span><small>Next site visit · {dateOf(nextVisit.date)}</small><strong>{nextVisit.displayRef} · {nextVisit.description}</strong></span>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          )}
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
              return (
                <li key={kind + "-" + item.id}>
                  <button type="button" onClick={() => open(kind, item.id)}>
                    <span className="cl-action-icon"><Icon size={18} aria-hidden="true" /></span>
                    <span><small>{label}</small><strong>{item.title ?? item.subject ?? item.displayRef}</strong><small>{subtitle}</small></span>
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
          {actions.length > 3 && (
            <button
              className="cl-expand-actions"
              type="button"
              aria-expanded={showAll}
              aria-controls="client-pending-actions"
              onClick={() => setShowAll(!showAll)}
            >
              {showAll ? "Show fewer actions" : "Show all " + actions.length + " actions"}<ChevronDown size={16} aria-hidden="true" />
            </button>
          )}
          {actions.length === 0 && <p className="ad-empty">You’re all caught up.</p>}
        </Panel>

        <Panel
          title="My active projects"
          className="cl-active"
          extra={<Link className="cl-text-link" to={pathFor("projects")}>All projects <ArrowRight size={15} aria-hidden="true" /></Link>}
        >
          <div className="cl-project-grid">{activeProjects.map((project) => <ProjectCard key={project.id} project={project} open={open} />)}</div>
          {activeProjects.length === 0 && <p className="ad-empty">You have no active projects yet.</p>}
        </Panel>

        {showHomeActivity && (
          <Panel title="Workspace activity summary" className="cl-recent">
            <ul className="cl-activity cl-panel-list">
              {data.activityItems.slice(0, 6).map((item) => (
                <li key={item.id}>
                  <div><OpenLink onClick={() => open(item.kind, item.recordId)}>{item.title}</OpenLink><small>{dateOf(item.date)}</small></div>
                </li>
              ))}
            </ul>
            {data.activityItems.length === 0 && <p className="ad-empty">Activity derived from your records will appear here.</p>}
          </Panel>
        )}
      </div>
    </>
  );
}

function RecordRows({ section, open, rows, data }) {
  const badge = (row) => <Badge>{row.status ?? row.decisionStatus}</Badge>;
  const projectLabel = (id) => data.projects.find((item) => item.id === id)?.name ?? `Project #${id}`;
  const requestLabel = (id) => data.requests.find((item) => item.id === id)?.displayRef ?? `WR-${id}`;

  const columns = {
    requests: [
      ["Request", (r) => <><OpenLink onClick={() => open("requests", r.id)}>{r.title}</OpenLink><small>{r.displayRef}</small></>],
      ["Site address", (r) => r.siteAddress],
      ["Submitted", (r) => dateOf(r.submissionDate)],
      ["Status", badge],
    ],
    inspections: [
      ["Inspection", (r) => <><OpenLink onClick={() => open("inspections", r.id)}>{r.description}</OpenLink><small>{r.displayRef}</small></>],
      ["Project", (r) => projectLabel(r.projectId)],
      ["Conducting engineer", (r) => r.engineerName ?? "—"],
      ["Scheduled date", (r) => dateOf(r.date)],
      ["Estimated cost", (r) => money(r.estimatedCost)],
      ["Status", badge],
    ],
    quotes: [
      ["Quotation", (r) => <><OpenLink onClick={() => open("quotes", r.id)}>{r.displayRef}</OpenLink><small>{requestLabel(r.workRequestId)}</small></>],
      ["Summary", (r) => r.summary ?? "—"],
      ["Proposed total", (r) => money(r.proposedTotalAmount)],
      ["Valid until", (r) => dateOf(r.validUntilDate)],
      ["Decision", badge],
      ["Compare", (r) => data.quotations.filter((item) => item.workRequestId === r.workRequestId).length > 1
        ? <OpenLink onClick={() => open("compare", r.workRequestId)}>Compare options</OpenLink>
        : "—"],
    ],
    complaints: [
      ["Complaint", (r) => <><OpenLink onClick={() => open("complaints", r.id)}>{r.subject}</OpenLink><small>{r.displayRef}</small></>],
      ["Submitted", (r) => dateOf(r.sentDate)],
      ["Status", badge],
    ],
  }[section];

  return (
    <DataTable
      headers={columns.map(([label]) => label)}
      rowKeys={rows.map((row) => row.id)}
      rows={rows.map((row) => columns.map(([, render]) => render(row)))}
      empty="No records match your search or filters."
    />
  );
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
  const records = data[key] ?? [];
  const rowStatus = (row) => row.status ?? row.decisionStatus ?? "";
  const rowDate = (row) => String(row.submissionDate ?? row.issueDate ?? row.date ?? row.sentDate ?? row.startDate ?? "");
  const statuses = ["All statuses", ...new Set(records.map(rowStatus).filter(Boolean)), status].filter((value, index, list) => list.indexOf(value) === index);

  const searched = records.filter((item) =>
    [item.id, item.displayRef, item.title, item.name, item.subject, item.summary, item.siteAddress, item.location, item.description]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );

  const rows = section === "projects"
    ? searched.filter((item) => (item.status === "Completed") === (projectTab === "Completed"))
    : searched
        .filter((item) => status === "All statuses" || rowStatus(item) === status)
        .sort((a, b) => (sort === "Newest first" ? rowDate(b).localeCompare(rowDate(a)) : rowDate(a).localeCompare(rowDate(b))));

  return (
    <>
      <header className="cl-page-title">
        <div><h1>{title}</h1><p>{intro}</p></div>
        {action && <Button onClick={() => open(form)}><Plus size={18} aria-hidden="true" /> {action}</Button>}
      </header>
      <Panel title={section === "projects" ? projectTab + " projects" : "Records"} extra={<span className="cl-record-total">{rows.length} of {records.length}</span>}>
        <div className="cl-filters">
          <label className="cl-search-field">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              aria-label={"Search " + title.toLowerCase()}
              placeholder="Search records…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {section === "projects" ? (
            <div className="ad-tabs cl-tabs" role="group" aria-label="Project groups">
              {["Active", "Completed"].map((name) => (
                <button type="button" key={name} aria-pressed={name === projectTab} onClick={() => setProjectTab(name)}>{name}</button>
              ))}
            </div>
          ) : (
            <>
              <button
                type="button"
                className="ad-secondary cl-filter-toggle"
                aria-expanded={filtersOpen}
                aria-controls={filterId}
                onClick={() => setFiltersOpen(!filtersOpen)}
              >
                <SlidersHorizontal size={16} aria-hidden="true" />Filters{appliedFilterCount > 0 && <span>({appliedFilterCount})</span>}
              </button>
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

export function Messages({ data, open, apply }) {
  const [selectedId, setSelectedId] = useState(data.conversations[0]?.id);
  const thread = data.conversations.find((item) => item.id === selectedId) ?? data.conversations[0];
  const active = thread?.id ?? "";

  return (
    <>
      <header className="cl-page-title">
        <div><h1>Messages</h1><p>Direct messages grouped by WASLA contact. Every message requires a subject.</p></div>
        {data.recipients.length > 0 && (
          <Button onClick={() => open("newMessageForm")}><Plus size={18} aria-hidden="true" /> New message</Button>
        )}
      </header>
      <div className="cl-messages-layout">
        <Panel title="Direct contacts" icon={Mail}>
          {thread && (
            <select
              className="cl-thread-picker"
              aria-label="Choose conversation"
              value={active}
              onChange={(event) => setSelectedId(event.target.value)}
            >
              {data.conversations.map((item) => <option key={item.id} value={item.id}>{item.contact} · {item.title}</option>)}
            </select>
          )}
          <ul className="cl-threads">
            {data.conversations.map((item) => (
              <li key={item.id}>
                <button type="button" aria-pressed={item.id === active} onClick={() => setSelectedId(item.id)}>
                  <b>{item.contact}</b><small>{item.title} · {item.role}</small>
                </button>
              </li>
            ))}
          </ul>
          {!data.conversations.length && <p className="ad-empty">You have no direct messages yet.</p>}
        </Panel>
        {thread && <Panel title={thread.title}><Conversation thread={thread} key={thread.id} apply={apply} /></Panel>}
      </div>
    </>
  );
}

export function Account({ section, account, showHomeActivity = true, apply }) {
  const [visible, setVisible] = useState(false);
  const [passwordResult, setPasswordResult] = useState(null);

  if (section === "profile") {
    return (
      <>
        <header className="cl-page-title"><div><h1>My Profile</h1><p>Verified account and client details aligned to your WASLA record.</p></div></header>
        <div className="cl-account-grid">
          <Panel title="Client account">
            <div className="cl-panel-body">
              <div className="cl-identity">
                <span className="cl-avatar">{account.initials}</span>
                <h3>{account.name}</h3>
                <Badge>{account.accStatus ?? "Active"}</Badge>
              </div>
              <Facts
                values={{
                  "Reference": account.displayRef ?? "—",
                  "Full name": account.name,
                  Email: account.email,
                  Phone: account.phone ?? "Not provided",
                  Address: account.address,
                  "Account status": account.accStatus ?? "Active",
                  "Member since": dateOf(account.createdAt),
                }}
              />
            </div>
          </Panel>
        </div>
      </>
    );
  }

  return (
    <>
      <header className="cl-page-title"><div><h1>Settings</h1><p>Browser-local display preferences and password form check.</p></div></header>
      <div className="cl-account-grid">
        <Panel title="Browser-local preferences">
          <form
            className="cl-form cl-panel-body"
            onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              apply(
                { action: "localPreferences", values: { home: fields.get("home") === "on" } },
                "Browser display preference updated (stored in this browser session only).",
              );
            }}
          >
            <label className="cl-check">
              <input type="checkbox" name="home" defaultChecked={showHomeActivity} /> Show derived activity summary on overview
            </label>
            <button className="ad-primary cl-fit" type="submit">Apply display preference</button>
          </form>
        </Panel>
        <Panel title="Change password">
          <form
            className="cl-form cl-panel-body"
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const fields = new FormData(form);
              if (fields.get("new") !== fields.get("confirm")) {
                setPasswordResult({ error: true, text: "The new passwords do not match." });
                return;
              }
              setPasswordResult({ text: "Password change requires Backend authentication integration (Pending Backend)." });
              form.reset();
              setVisible(false);
            }}
          >
            <label>Current password<input type="password" name="current" autoComplete="current-password" required /></label>
            <label htmlFor="client-new-password">New password</label>
            <div className="cl-password">
              <input id="client-new-password" type={visible ? "text" : "password"} name="new" required autoComplete="new-password" />
              <PasswordToggle visible={visible} onToggle={() => setVisible(!visible)} />
            </div>
            <label>Confirm new password<input type="password" name="confirm" required autoComplete="new-password" /></label>
            {passwordResult && (
              <p role={passwordResult.error ? "alert" : "status"} className={passwordResult.error ? "cl-error" : "cl-feedback"}>{passwordResult.text}</p>
            )}
            <button className="ad-secondary cl-fit" type="submit">Check password form</button>
          </form>
        </Panel>
      </div>
    </>
  );
}
