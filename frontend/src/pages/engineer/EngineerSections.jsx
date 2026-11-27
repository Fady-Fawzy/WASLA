// This file renders schema-aligned Engineer overview, projects, inspections, tasks, stock and account modules.
import { useId, useState } from "react";
import { Link } from "react-router";
import {
  ArrowRight, Boxes, Building2, CalendarDays, ChevronDown, ChevronRight,
  FileText, ListChecks, Mail, Plus, Search, SlidersHorizontal,
} from "lucide-react";
import Conversation from "../../components/Conversation";
import PasswordToggle from "../../components/auth/PasswordToggle";
import { Badge, DataTable, Facts, OpenLink, Panel, Progress, Select } from "../../components/DashboardUI";
import { dateText, money } from "../admin/operations";
import { materialsCatalog } from "./demoData";
import { engineerPolicy } from "./engineerState";

const dateOf = (value) => (value ? dateText(String(value).slice(0, 10)) : "—");
const projectLabel = (projects, contextMap, id) =>
  projects.find((p) => p.id === id)?.name ?? contextMap?.[id]?.name ?? `PR-${id}`;
const materialMeta = (code) => materialsCatalog.find((m) => m.code === code);

function ProjectCard({ project, open }) {
  const readOnly = !engineerPolicy.isProjectActive(project);

  return (
    <article className="en-project">
      <header>
        <span>{project.displayRef} · Main engineer</span>
        <Badge>{project.status}</Badge>
      </header>
      <h3>{project.name}</h3>
      <small>{project.location}{project.clientName ? ` · ${project.clientName}` : ""}</small>
      <div className="en-project-progress">
        <span>Official completion</span>
        <Progress value={project.completionPercent} />
      </div>
      {readOnly && (
        <p className="en-readonly-note">
          Read-only · {project.status === "On hold" ? "On hold until reactivated by admin" : "Project completed"}
        </p>
      )}
      <dl>
        <div><dt>Started</dt><dd>{dateOf(project.startDate)}</dd></div>
        <div><dt>Target completion</dt><dd>{dateOf(project.targetDate)}</dd></div>
      </dl>
      <OpenLink onClick={() => open("projects", project.id)}>View project workspace</OpenLink>
    </article>
  );
}

export function Overview({ account, data, open, pathFor, showHomeActivity = true }) {
  const [showAll, setShowAll] = useState(false);
  const activeProjects = data.assignedProjects.filter(engineerPolicy.isProjectActive);
  const hasActiveProject = activeProjects.length > 0;
  const upcomingInspections = data.inspections
    .filter((item) => item.status !== "Completed")
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const openTasks = data.tasks.filter((item) => item.status !== "Completed");
  const overdueTasks = data.tasks.filter((item) => item.isOverdue);
  const pendingRequests = data.materialRequests.filter((item) => item.status === "Pending");
  const nextInspection = upcomingInspections[0];

  const kpis = [
    ["Assigned active projects", activeProjects.length, Building2, "projects"],
    ["Upcoming inspections", upcomingInspections.length, CalendarDays, "inspections"],
    [`Open tasks (${overdueTasks.length} overdue)`, openTasks.length, ListChecks, "tasks"],
    ["Pending material requests", pendingRequests.length, Boxes, "materials"],
  ];

  const actions = [
    ...overdueTasks.map((item) => ["tasks", item, "Overdue supervised task", `PR-${item.projectId} · Due ${dateOf(item.deadlineDate)}`, ListChecks]),
    ...upcomingInspections.map((item) => ["inspections", item, "Scheduled site inspection", `${item.location} · ${dateOf(item.date)}`, CalendarDays]),
    ...pendingRequests.map((item) => ["materialRequests", { ...item, title: item.displayRef }, "Material request pending review", `PR-${item.projectId} · Needed ${dateOf(item.neededByDate)}`, Boxes]),
  ];
  const shownActions = showAll ? actions : actions.slice(0, 3);

  return (
    <>
      <section className="en-briefing">
        <div className="en-briefing-copy">
          <span>{account.specialization} engineer · Field portal</span>
          <h1>Welcome, {account.name}</h1>
          <p>
            Manage active site tasks, single-task Worker assignments, project-linked inspections, site consumption, and material requests.
          </p>
          <div className="ws-portal-actions-row">
            <button type="button" className="ad-primary" disabled={!hasActiveProject} onClick={() => open("taskForm")}>
              <Plus size={18} aria-hidden="true" /> Create Site Task
            </button>
            <button type="button" className="ad-secondary" disabled={!hasActiveProject} onClick={() => open("materialRequestForm")}>
              Request Materials
            </button>
          </div>
        </div>
        <div className="en-briefing-card">
          {nextInspection ? (
            <button type="button" className="en-next-inspection" onClick={() => open("inspections", nextInspection.id)}>
              <CalendarDays size={20} aria-hidden="true" />
              <span>
                <small>Next site inspection · {dateOf(nextInspection.date)}</small>
                <strong>{nextInspection.displayRef} · {nextInspection.location}</strong>
              </span>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          ) : (
            <div className="en-next-inspection-empty">
              <CalendarDays size={20} aria-hidden="true" />
              <span>No pending site inspections assigned.</span>
            </div>
          )}
        </div>
      </section>

      <div className="ws-portal-kpis" aria-label="Engineer key metrics">
        {kpis.map(([label, value, Icon, target]) => (
          <Link key={label} to={pathFor(target)}>
            <span className="ws-portal-kpi-icon"><Icon size={20} aria-hidden="true" /></span>
            <strong>{value}</strong>
            <span>{label}</span>
          </Link>
        ))}
      </div>

      <div className="en-overview-grid">
        <Panel
          title="Priority field actions"
          className="en-pending"
          extra={<span className="en-action-count">{actions.length}</span>}
        >
          <ul className="en-action-list" id="engineer-priority-actions">
            {shownActions.map(([kind, item, label, subtitle, Icon]) => (
              <li key={kind + "-" + item.id}>
                <button type="button" onClick={() => open(kind, item.id)}>
                  <span className="en-action-icon"><Icon size={18} aria-hidden="true" /></span>
                  <span><small>{label}</small><strong>{item.title ?? item.name ?? item.description}</strong><small>{subtitle}</small></span>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          {actions.length > 3 && (
            <button
              className="en-expand-actions"
              type="button"
              aria-expanded={showAll}
              aria-controls="engineer-priority-actions"
              onClick={() => setShowAll(!showAll)}
            >
              {showAll ? "Show fewer actions" : `Show all ${actions.length} actions`}
              <ChevronDown size={16} aria-hidden="true" />
            </button>
          )}
          {actions.length === 0 && <p className="ad-empty">No urgent field actions right now.</p>}
        </Panel>

        <Panel
          title="My assigned projects"
          className="en-active"
          extra={<Link className="en-text-link" to={pathFor("projects")}>All assigned projects <ArrowRight size={15} aria-hidden="true" /></Link>}
        >
          <div className="en-project-grid">
            {data.assignedProjects.map((project) => (
              <ProjectCard key={project.id} project={project} open={open} />
            ))}
          </div>
          {data.assignedProjects.length === 0 && <p className="ad-empty">No projects are assigned to you as Main Engineer.</p>}
        </Panel>

        {showHomeActivity && (
          <Panel title="Derived field activity" className="en-recent">
            <ul className="ws-portal-activity ws-portal-panel-list">
              {data.activityItems.slice(0, 6).map((item) => (
                <li key={item.id}>
                  <div>
                    <OpenLink onClick={() => open(item.kind, item.recordId)}>{item.title}</OpenLink>
                    <small>{dateOf(item.date)}</small>
                  </div>
                </li>
              ))}
            </ul>
            {data.activityItems.length === 0 && <p className="ad-empty">Field activity will appear here when tasks or inspections require attention.</p>}
          </Panel>
        )}
      </div>
    </>
  );
}

export function Projects({ data, open }) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState("All");
  const term = query.trim().toLowerCase();
  const rows = data.assignedProjects.filter((project) => {
    const matchesTab =
      tab === "All" ||
      (tab === "Active" && engineerPolicy.isProjectActive(project)) ||
      (tab === "On hold" && project.status === "On hold") ||
      (tab === "Completed" && project.status === "Completed");
    const matchesSearch = !term || [project.displayRef, project.name, project.location, project.clientName].join(" ").toLowerCase().includes(term);
    return matchesTab && matchesSearch;
  });

  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>Assigned Projects</h1>
          <p>Projects where you are Leader_eng_id (Main Engineer). On-hold and completed projects stay visible but read-only.</p>
        </div>
      </header>
      <Panel title={`${tab} projects`} extra={<span className="ws-portal-record-total">{rows.length} of {data.assignedProjects.length}</span>}>
        <div className="ws-portal-filters">
          <label className="ws-portal-search-field">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              aria-label="Search assigned projects"
              placeholder="Search projects…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <div className="ad-tabs en-tabs" role="group" aria-label="Project status tabs">
            {["All", "Active", "On hold", "Completed"].map((label) => (
              <button key={label} type="button" aria-pressed={tab === label} onClick={() => setTab(label)}>{label}</button>
            ))}
          </div>
        </div>
        {rows.length ? (
          <div className="en-project-grid">
            {rows.map((project) => (
              <ProjectCard key={project.id} project={project} open={open} />
            ))}
          </div>
        ) : (
          <p className="ad-empty">No assigned projects match this filter.</p>
        )}
      </Panel>
    </>
  );
}

export function Inspections({ data, open }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("All statuses");
  const [sort, setSort] = useState("Newest first");
  const term = query.trim().toLowerCase();
  const rows = data.inspections
    .filter((item) =>
      (status === "All statuses" || item.status === status) &&
      (!term || [item.displayRef, item.description, item.projectName, item.location].join(" ").toLowerCase().includes(term)),
    )
    .sort((a, b) =>
      sort === "Reference"
        ? a.displayRef.localeCompare(b.displayRef)
        : (sort === "Oldest first" ? 1 : -1) * String(a.date).localeCompare(String(b.date)),
    );

  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>Site Inspections</h1>
          <p>Project-linked inspections. Update notes and estimated cost on active projects.</p>
        </div>
      </header>
      <Panel title="Assigned inspections" icon={CalendarDays} extra={<span className="ws-portal-record-total">{rows.length} of {data.inspections.length}</span>}>
        <div className="ws-portal-filters">
          <label className="ws-portal-search-field">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              aria-label="Search inspections"
              placeholder="Search inspections…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <Select label="Filter by status" value={status} onChange={setStatus} options={["All statuses", "Scheduled", "Completed"]} />
          <Select label="Sort by date" value={sort} onChange={setSort} options={["Newest first", "Oldest first", "Reference"]} />
        </div>
        <DataTable
          headers={["Inspection", "Project", "Location", "Scheduled date", "Estimated cost", "Status"]}
          rowKeys={rows.map((item) => item.id)}
          rows={rows.map((item) => [
            <><OpenLink onClick={() => open("inspections", item.id)}>{item.description}</OpenLink><small>{item.displayRef}</small></>,
            `${item.projectName ?? `PR-${item.projectId}`}`,
            item.location ?? "—",
            dateOf(item.date),
            money(item.estimatedCost),
            <Badge>{item.status}</Badge>,
          ])}
          empty="No assigned inspections match your filter."
        />
      </Panel>
    </>
  );
}

export function TasksAndCrew({ data, open }) {
  const [tab, setTab] = useState("Tasks");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterId = useId();
  const [query, setQuery] = useState("");
  const [projectFilter, setProjectFilter] = useState("All projects");
  const [statusFilter, setStatusFilter] = useState("All statuses");

  const hasActiveMainProject = data.assignedProjects.some(engineerPolicy.isProjectActive);
  const projectRefs = [...new Set(data.tasks.map((t) => `PR-${t.projectId}`))];
  const term = query.trim().toLowerCase();

  const filteredTasks = data.tasks.filter((task) => {
    const pRef = `PR-${task.projectId}`;
    const pName = projectLabel(data.assignedProjects, data.taskContextProjects, task.projectId);
    const workerNames = (task.assignedWorkers ?? []).map((w) => w.name).join(" ");
    const matchesQuery = !term || [task.displayRef, task.name, pRef, pName, workerNames, task.scopeRole].join(" ").toLowerCase().includes(term);
    const matchesProject = projectFilter === "All projects" || pRef === projectFilter;
    const matchesStatus = statusFilter === "All statuses" || (statusFilter === "Overdue" ? task.isOverdue : task.status === statusFilter);
    return matchesQuery && matchesProject && matchesStatus;
  });

  const appliedFilterCount = Number(projectFilter !== "All projects") + Number(statusFilter !== "All statuses");

  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>Tasks & Crew</h1>
          <p>Supervise tasks and single-task worker assignments. Task supervisors only see their supervised tasks.</p>
        </div>
        {hasActiveMainProject && (
          <button type="button" className="ad-primary" onClick={() => open("taskForm")}>
            <Plus size={18} aria-hidden="true" /> Create task
          </button>
        )}
      </header>

      <Panel
        title={tab === "Tasks" ? "Site tasks" : "Active crew directory"}
        icon={ListChecks}
        extra={
          <div className="ad-tabs en-tabs" role="group" aria-label="Tasks and crew views">
            {["Tasks", "Site Crew"].map((label) => (
              <button key={label} type="button" aria-pressed={tab === label} onClick={() => setTab(label)}>{label}</button>
            ))}
          </div>
        }
      >
        {tab === "Tasks" ? (
          <>
            <div className="ws-portal-filters">
              <label className="ws-portal-search-field">
                <Search size={17} aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Search tasks"
                  placeholder="Search tasks…"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              <button
                type="button"
                className="ad-secondary ws-portal-filter-toggle"
                aria-expanded={filtersOpen}
                aria-controls={filterId}
                onClick={() => setFiltersOpen(!filtersOpen)}
              >
                <SlidersHorizontal size={16} aria-hidden="true" /> Filters{appliedFilterCount > 0 && <span>({appliedFilterCount})</span>}
              </button>
              <div className="ws-portal-filter-options" id={filterId} data-open={filtersOpen}>
                <Select label="Filter by project" value={projectFilter} onChange={setProjectFilter} options={["All projects", ...projectRefs]} />
                <Select label="Filter by status" value={statusFilter} onChange={setStatusFilter} options={["All statuses", "Pending", "In progress", "Completed", "Overdue"]} />
              </div>
            </div>
            <DataTable
              headers={["Task", "Project", "Your scope", "Assigned crew", "Deadline", "Status"]}
              rowKeys={filteredTasks.map((task) => task.id)}
              rows={filteredTasks.map((task) => [
                <><OpenLink onClick={() => open("tasks", task.id)}>{task.name}</OpenLink><small>{task.displayRef}</small></>,
                <>{projectLabel(data.assignedProjects, data.taskContextProjects, task.projectId)}<small>PR-{task.projectId}</small></>,
                <Badge>{task.scopeRole}</Badge>,
                task.assignedWorkers?.length ? task.assignedWorkers.map((w) => w.name).join(", ") : "Unassigned",
                <>{dateOf(task.deadlineDate)}{task.isOverdue && <span className="en-overdue-tag">Overdue</span>}</>,
                <Badge>{task.status}</Badge>,
              ])}
              empty="No tasks match your filters."
            />
          </>
        ) : (
          <DataTable
            headers={["Worker", "Skills", "Availability", "Current Task", "Assigned on"]}
            rowKeys={data.crew.map((member) => member.userId)}
            rows={data.crew.map((member) => [
              member.name,
              member.skills ?? "—",
              <Badge>{member.availability ? "Available" : "Assigned"}</Badge>,
              member.taskId ? `PT-${member.taskId}` : "Unassigned",
              dateOf(member.assignmentDate),
            ])}
            empty="No Active crew members visible in your current scope."
          />
        )}
      </Panel>
    </>
  );
}

export function Materials({ data, open }) {
  const [tab, setTab] = useState("Site stock");
  const [projectFilter, setProjectFilter] = useState("All projects");
  const hasActiveProject = data.assignedProjects.some(engineerPolicy.isProjectActive);
  const projectMap = Object.fromEntries(data.assignedProjects.map((p) => [p.id, p]));
  const projectRefs = data.assignedProjects.map((p) => `PR-${p.id}`);

  const matchesProject = (id) => projectFilter === "All projects" || `PR-${id}` === projectFilter;
  const stocks = data.stocks.filter((s) => matchesProject(s.projectId));
  const requests = data.materialRequests.filter((r) => matchesProject(r.projectId));
  const transfers = data.incomingTransfers.filter((t) => matchesProject(t.destinationProjectId) || matchesProject(t.sourceProjectId));

  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>Materials & Stock</h1>
          <p>Scoped to projects where you are Main Engineer. Track allocated vs. consumed site stock and multi-line material requests.</p>
        </div>
        {hasActiveProject && (
          <div className="ws-portal-actions-row">
            <button type="button" className="ad-secondary" onClick={() => open("consumptionForm")}>Log consumption</button>
            <button type="button" className="ad-primary" onClick={() => open("materialRequestForm")}>
              <Plus size={18} aria-hidden="true" /> Submit material request
            </button>
          </div>
        )}
      </header>

      <Panel
        title="Site materials workspace"
        icon={Boxes}
        extra={
          <Select label="Filter by assigned project" value={projectFilter} onChange={setProjectFilter} options={["All projects", ...projectRefs]} />
        }
      >
        <div className="ad-tabs en-tabs" role="group" aria-label="Material views">
          {["Site stock", "Material requests", "Site transfers"].map((label) => (
            <button key={label} type="button" aria-pressed={tab === label} onClick={() => setTab(label)}>{label}</button>
          ))}
        </div>

        {tab === "Site stock" && (
          <DataTable
            headers={["Project", "Material / Code", "Unit", "Allocated", "Consumed", "Remaining", "Action"]}
            rowKeys={stocks.map((s) => `${s.projectId}:${s.materialCode}`)}
            rows={stocks.map((stock) => {
              const project = projectMap[stock.projectId];
              const active = engineerPolicy.isProjectActive(project);
              const mat = materialMeta(stock.materialCode);
              return [
                <>{project?.name ?? `PR-${stock.projectId}`}<small>PR-{stock.projectId} · {project?.status}</small></>,
                `${stock.materialName ?? mat?.name ?? stock.materialCode} / ${stock.materialCode}`,
                stock.unit || mat?.unitOfMeasure || "",
                stock.allocatedQuantity,
                stock.consumedQuantity,
                stock.remainingQuantity,
                active && stock.remainingQuantity > 0 ? (
                  <OpenLink onClick={() => open("consumptionForm", `${stock.projectId}:${stock.materialCode}`)}>Log consumption</OpenLink>
                ) : (
                  <span className="en-muted-cell">{active ? "Depleted" : "Read-only"}</span>
                ),
              ];
            })}
            empty="No material stock is allocated to your Main Engineer projects."
          />
        )}

        {tab === "Material requests" && (
          <DataTable
            headers={["Request", "Project", "Priority", "Materials", "Requested", "Needed by", "Status"]}
            rowKeys={requests.map((r) => r.id)}
            rows={requests.map((req) => [
              <OpenLink onClick={() => open("materialRequests", req.id)}>{req.displayRef}</OpenLink>,
              projectMap[req.projectId]?.name ?? `PR-${req.projectId}`,
              <Badge>{req.priority}</Badge>,
              req.items.map((line) => `${line.materialCode} (${line.quantity} ${materialMeta(line.materialCode)?.unitOfMeasure ?? ""})`).join(", "),
              dateOf(req.date),
              dateOf(req.neededByDate),
              <Badge>{req.status}</Badge>,
            ])}
            empty="No material requests found for your assigned projects."
          />
        )}

        {tab === "Site transfers" && (
          <DataTable
            headers={["Transfer", "Type", "Route", "Materials", "Date", "Status"]}
            rowKeys={transfers.map((t) => t.id)}
            rows={transfers.map((item) => [
              <OpenLink onClick={() => open("transfers", item.id)}>{item.displayRef}</OpenLink>,
              item.type,
              `${item.sourceProjectId ? `PR-${item.sourceProjectId}` : `WAR-${item.involvedWarehouseId}`} → ${item.destinationProjectId ? `PR-${item.destinationProjectId}` : `WAR-${item.involvedWarehouseId}`}`,
              item.items.map((l) => `${l.materialCode} (${l.quantity})`).join(", "),
              dateOf(item.date),
              <Badge>{item.status}</Badge>,
            ])}
            empty="No site transfers found for your projects."
          />
        )}
      </Panel>
    </>
  );
}

export function Reports({ data, open }) {
  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>Project Progress</h1>
          <p>Official completion percentage for your active assigned projects.</p>
        </div>
      </header>
      <Panel title="Official project completion" icon={FileText}>
        <DataTable
          headers={["Project", "Status", "Official completion", "Target date", "Action"]}
          rowKeys={data.assignedProjects.map((p) => p.id)}
          rows={data.assignedProjects.map((p) => [
            <><OpenLink onClick={() => open("projects", p.id)}>{p.name}</OpenLink><small>{p.displayRef}</small></>,
            <Badge>{p.status}</Badge>,
            <Progress value={p.completionPercent} />,
            dateOf(p.targetDate),
            engineerPolicy.isProjectActive(p)
              ? <OpenLink onClick={() => open("projectCompletionForm", p.id)}>Update completion %</OpenLink>
              : <span className="en-muted-cell">Read-only</span>,
          ])}
          empty="No assigned projects found."
        />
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
      <header className="ws-portal-title">
        <div>
          <h1>Messages</h1>
          <p>Direct messages grouped by WASLA contact. Every message requires a subject.</p>
        </div>
        {data.recipients.length > 0 && (
          <button type="button" className="ad-primary" onClick={() => open("newMessageForm")}>
            <Plus size={18} aria-hidden="true" /> New message
          </button>
        )}
      </header>
      <div className="ws-portal-messages">
        <Panel title="Direct contacts" icon={Mail}>
          {thread && (
            <select
              className="ws-portal-thread-picker"
              aria-label="Choose conversation"
              value={active}
              onChange={(event) => setSelectedId(event.target.value)}
            >
              {data.conversations.map((item) => (
                <option key={item.id} value={item.id}>{item.contact} · {item.title}</option>
              ))}
            </select>
          )}
          <ul className="ws-portal-threads">
            {data.conversations.map((item) => (
              <li key={item.id}>
                <button type="button" aria-pressed={item.id === active} onClick={() => setSelectedId(item.id)}>
                  <b>{item.contact}</b>
                  <small>{item.title} · {item.role}</small>
                </button>
              </li>
            ))}
          </ul>
          {!data.conversations.length && <p className="ad-empty">No direct messages yet.</p>}
        </Panel>
        {thread && (
          <Panel title={thread.title}>
            <Conversation thread={thread} key={thread.id} apply={apply} />
          </Panel>
        )}
      </div>
    </>
  );
}

export function Account({ section, account, data, showHomeActivity = true, apply }) {
  const [visible, setVisible] = useState(false);
  const [passwordResult, setPasswordResult] = useState(null);

  if (section === "profile") {
    const projectSummary = data.assignedProjects.map((p) => `${p.displayRef} (${p.status})`).join(", ") || "None";
    return (
      <>
        <header className="ws-portal-title">
          <div>
            <h1>My Profile</h1>
            <p>Verified engineer account and specialization profile details.</p>
          </div>
        </header>
        <div className="ws-portal-account">
          <Panel title="Engineer account record">
            <div className="ws-portal-panel-body">
              <div className="en-identity">
                <span className="ws-portal-avatar">{account.initials}</span>
                <h3>{account.name}</h3>
                <Badge>{account.accStatus ?? "Active"}</Badge>
              </div>
              <Facts
                values={{
                  "Reference": account.displayRef ?? "—",
                  "Full name": account.name,
                  Email: account.email,
                  Phone: account.phone ?? "Not provided",
                  Specialization: account.specialization,
                  Experience: `${account.yearsOfExp} years`,
                  Salary: money(account.salary),
                  "Main engineer projects": projectSummary,
                  "Account status": account.accStatus ?? "Active",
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
      <header className="ws-portal-title">
        <div>
          <h1>Settings</h1>
          <p>Browser-local workspace display preferences and password form check.</p>
        </div>
      </header>
      <div className="ws-portal-account">
        <Panel title="Browser-local preferences">
          <form
            className="ws-portal-form ws-portal-panel-body"
            onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              apply(
                { action: "localPreferences", values: { home: fields.get("home") === "on" } },
                "Browser display preference updated (stored in this session only).",
              );
            }}
          >
            <label className="ws-portal-check">
              <input type="checkbox" name="home" defaultChecked={showHomeActivity} /> Show derived field activity on overview
            </label>
            <button className="ad-primary ws-portal-fit" type="submit">Apply preference</button>
          </form>
        </Panel>
        <Panel title="Change password">
          <form
            className="ws-portal-form ws-portal-panel-body"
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
            <label htmlFor="engineer-new-password">New password</label>
            <div className="ws-portal-password">
              <input id="engineer-new-password" type={visible ? "text" : "password"} name="new" required autoComplete="new-password" />
              <PasswordToggle visible={visible} onToggle={() => setVisible(!visible)} />
            </div>
            <label>Confirm new password<input type="password" name="confirm" required autoComplete="new-password" /></label>
            {passwordResult && (
              <p role={passwordResult.error ? "alert" : "status"} className={passwordResult.error ? "cl-error" : "cl-feedback"}>
                {passwordResult.text}
              </p>
            )}
            <button className="ad-secondary ws-portal-fit" type="submit">Check password form</button>
          </form>
        </Panel>
      </div>
    </>
  );
}
