// This file renders the Engineer dashboard overview, field operations modules and account screens.
import { useId, useState } from "react";
import { Link } from "react-router";
import {
  ArrowRight, Boxes, Building2, CalendarDays, ChevronDown, ChevronRight,
  FileText, ListChecks, Mail, Plus, Search, SlidersHorizontal,
} from "lucide-react";
import Conversation from "../../components/Conversation";
import PasswordToggle from "../../components/auth/PasswordToggle";
import { Badge, DataTable, Facts, OpenLink, Panel, Progress, Select } from "../../components/DashboardUI";
import { available, dateText, material, overdue } from "../admin/operations";
import { filterModuleRows } from "../../services/demoWorkspace";
import { engineerPolicy, stockAllowance, notificationTarget } from "./engineerState";

const dateOf = (value) => (value ? dateText(value) : "—");
const projectLabel = (projects, contextMap, id) =>
  projects.find((p) => p.id === id)?.name ?? contextMap?.[id]?.name ?? id;

function ProjectCard({ project, reports, open }) {
  const pendingProposal = reports.find((r) => r.projectId === project.id && r.status === "Pending review");
  const readOnly = !engineerPolicy.isProjectActive(project);

  return (
    <article className="en-project">
      <header>
        <span>{project.id} · Main engineer</span>
        <Badge>{project.status}</Badge>
      </header>
      <h3>{project.name}</h3>
      <small>{project.location} · {project.client}</small>
      <div className="en-project-progress">
        <span>Official approved completion</span>
        <Progress value={project.officialCompletion} />
      </div>
      {pendingProposal && (
        <p className="en-proposed-tag">
          Proposed: {pendingProposal.proposedCompletion}% · Pending admin approval
        </p>
      )}
      {readOnly && (
        <p className="en-readonly-note">
          Read-only · {project.status === "On hold" ? "On hold until reactivated by admin" : "Project completed"}
        </p>
      )}
      <dl>
        <div><dt>Started</dt><dd>{dateOf(project.start)}</dd></div>
        <div><dt>Target completion</dt><dd>{dateOf(project.end)}</dd></div>
      </dl>
      <OpenLink onClick={() => open("projects", project.id)}>View project workspace</OpenLink>
    </article>
  );
}

export function Overview({ account, data, open, pathFor, setRead, preferences }) {
  const [showAll, setShowAll] = useState(false);
  const activeProjects = data.assignedProjects.filter(engineerPolicy.isProjectActive);
  const hasActiveProject = activeProjects.length > 0;
  const upcomingInspections = data.inspections
    .filter((item) => item.status !== "Completed")
    .sort((a, b) => a.date.localeCompare(b.date));
  const openTasks = data.tasks.filter((item) => item.status !== "Completed");
  const overdueTasks = data.tasks.filter(overdue);
  const pendingRequests = data.materialRequests.filter((item) => item.status === "Pending review");
  const nextInspection = upcomingInspections[0];

  const kpis = [
    ["Assigned active projects", activeProjects.length, Building2, "projects"],
    ["Upcoming inspections", upcomingInspections.length, CalendarDays, "inspections"],
    [`Open tasks (${overdueTasks.length} overdue)`, openTasks.length, ListChecks, "tasks"],
    ["Pending material requests", pendingRequests.length, Boxes, "materials"],
  ];

  const actions = [
    ...overdueTasks.map((item) => ["tasks", item, "Overdue supervised task", `${item.project} · Due ${dateOf(item.due)}`, ListChecks]),
    ...upcomingInspections.map((item) => ["inspections", item, "Scheduled site inspection", `${item.location} · ${dateOf(item.date)}`, CalendarDays]),
    ...pendingRequests.map((item) => ["materialRequests", { ...item, title: `${item.id} · ${material(item.code)?.name ?? item.code}` }, "Material request pending review", `${item.project} · ${item.qty - item.fulfilled} ${material(item.code)?.unit ?? ""} remaining`, Boxes]),
  ];
  const shownActions = showAll ? actions : actions.slice(0, 3);

  return (
    <>
      <section className="en-briefing">
        <div className="en-briefing-copy">
          <span>{account.specialty} engineer · Field portal</span>
          <h1>Welcome, {account.name}</h1>
          <p>
            Manage your active site operations, supervise assigned crews, track site material stock, and submit progress reports for admin review.
          </p>
          <div className="ws-portal-actions-row">
            <button
              type="button"
              className="ad-primary"
              disabled={!hasActiveProject}
              onClick={() => open("progressReportForm")}
            >
              <Plus size={18} aria-hidden="true" /> Log Daily Update
            </button>
            <button
              type="button"
              className="ad-secondary"
              disabled={!hasActiveProject}
              onClick={() => open("materialRequestForm")}
            >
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
                <strong>{nextInspection.id} · {nextInspection.location}</strong>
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
                  <span><small>{label}</small><strong>{item.title ?? item.name}</strong><small>{subtitle}</small></span>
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
              <ProjectCard key={project.id} project={project} reports={data.progressReports} open={open} />
            ))}
          </div>
          {data.assignedProjects.length === 0 && <p className="ad-empty">No projects are assigned to you as Main Engineer.</p>}
        </Panel>

        {preferences?.home !== false && (
          <Panel title="Recent field activity" className="en-recent">
            <ul className="ws-portal-activity ws-portal-panel-list">
              {[...data.notifications].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6).map((item) => (
                <li key={item.id}>
                  <span className="ws-portal-notice-dot" data-unread={item.unread} aria-label={item.unread ? "Unread" : "Read"} />
                  <div>
                    {notificationTarget(data, item) ? <OpenLink onClick={() => setRead(item)}>{item.title}</OpenLink> : <span>{item.title}</span>}
                    <small>{dateOf(item.date)}</small>
                  </div>
                </li>
              ))}
            </ul>
            {data.notifications.length === 0 && <p className="ad-empty">New field activity will appear here.</p>}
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
    const matchesSearch = !term || [project.id, project.name, project.location, project.client].join(" ").toLowerCase().includes(term);
    return matchesTab && matchesSearch;
  });

  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>Assigned Projects</h1>
          <p>Projects where you are the assigned Main Engineer. On-hold and completed projects are read-only.</p>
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
              <ProjectCard key={project.id} project={project} reports={data.progressReports} open={open} />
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
  const rows = filterModuleRows(data.inspections, {
    query,
    status,
    sort,
    fields: ["id", "title", "projectId", "location", "result"],
  });

  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>Site Inspections</h1>
          <p>Inspect assigned site visits, propose date adjustments, and record completed technical findings.</p>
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
          headers={["Inspection", "Project", "Location", "Scheduled date", "Result", "Status"]}
          rows={rows.map((item) => [
            <><OpenLink onClick={() => open("inspections", item.id)}>{item.title}</OpenLink><small>{item.id}</small></>,
            item.projectId,
            item.location,
            dateOf(item.date),
            item.result ?? "Pending",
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
  const [workerFilter, setWorkerFilter] = useState("All crew");
  const [statusFilter, setStatusFilter] = useState("All statuses");

  const hasActiveMainProject = data.assignedProjects.some(engineerPolicy.isProjectActive);
  const projectIds = [...new Set(data.tasks.map((t) => t.project))];
  const workerNames = [...new Set(data.tasks.map((t) => t.worker))];
  const term = query.trim().toLowerCase();

  const filteredTasks = data.tasks.filter((task) => {
    const projectName = projectLabel(data.assignedProjects, data.taskContextProjects, task.project);
    const matchesQuery = !term || [task.id, task.name, task.project, projectName, task.worker, task.scopeRole].join(" ").toLowerCase().includes(term);
    const matchesProject = projectFilter === "All projects" || task.project === projectFilter;
    const matchesWorker = workerFilter === "All crew" || task.worker === workerFilter;
    const matchesStatus =
      statusFilter === "All statuses" ||
      (statusFilter === "Overdue" ? overdue(task) : task.status === statusFilter);
    return matchesQuery && matchesProject && matchesWorker && matchesStatus;
  });

  const appliedFilterCount =
    Number(projectFilter !== "All projects") + Number(workerFilter !== "All crew") + Number(statusFilter !== "All statuses");

  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>Tasks & Crew</h1>
          <p>Supervise assigned site tasks and review crew availability. Task supervisors only see their specific assigned tasks.</p>
        </div>
        {hasActiveMainProject && (
          <button type="button" className="ad-primary" onClick={() => open("taskForm")}>
            <Plus size={18} aria-hidden="true" /> Create task
          </button>
        )}
      </header>

      <Panel
        title={tab === "Tasks" ? "Site tasks" : "Assigned site crew"}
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
                <Select label="Filter by project" value={projectFilter} onChange={setProjectFilter} options={["All projects", ...projectIds]} />
                <Select label="Filter by worker" value={workerFilter} onChange={setWorkerFilter} options={["All crew", ...workerNames]} />
                <Select label="Filter by status" value={statusFilter} onChange={setStatusFilter} options={["All statuses", "Pending", "In progress", "Completed", "Overdue"]} />
              </div>
            </div>
            <DataTable
              headers={["Task", "Project", "Your scope", "Worker", "Due date", "Status"]}
              rows={filteredTasks.map((task) => [
                <><OpenLink onClick={() => open("tasks", task.id)}>{task.name}</OpenLink><small>{task.id}</small></>,
                <>{projectLabel(data.assignedProjects, data.taskContextProjects, task.project)}<small>{task.project}</small></>,
                <Badge>{task.scopeRole}</Badge>,
                task.worker,
                <>{dateOf(task.due)}{overdue(task) && <span className="en-overdue-tag">Overdue</span>}</>,
                <Badge>{task.status}</Badge>,
              ])}
              empty="No tasks match your filters."
            />
          </>
        ) : (
          <DataTable
            headers={["Worker", "Role", "Specialty", "Experience", "Availability", "Assigned tasks"]}
            rows={data.crew.map((member) => {
              const memberTasks = data.tasks.filter((t) => t.worker === member.name && t.status !== "Completed");
              const memberOverdue = memberTasks.filter(overdue).length;
              return [
                member.name,
                member.role,
                member.specialty,
                `${member.years} years`,
                <Badge>{member.available ? "Available" : "Assigned"}</Badge>,
                memberTasks.length ? `${memberTasks.length} open (${memberOverdue} overdue)` : "No open tasks",
              ];
            })}
            empty="No crew members are linked to your current tasks."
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
  const projectIds = data.assignedProjects.map((p) => p.id);

  const stocks = data.stocks.filter((s) => projectFilter === "All projects" || s.site === projectFilter);
  const requests = data.materialRequests.filter((r) => projectFilter === "All projects" || r.project === projectFilter);
  const surplus = data.surplusDeclarations.filter((s) => projectFilter === "All projects" || s.project === projectFilter);
  const transfers = data.incomingTransfers.filter((t) => projectFilter === "All projects" || t.to === projectFilter);

  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>Materials & Stock</h1>
          <p>Scoped strictly to projects where you are the Main Engineer. Requests and surplus declarations require administrator approval.</p>
        </div>
        {hasActiveProject && (
          <div className="ws-portal-actions-row">
            <button type="button" className="ad-secondary" onClick={() => open("consumptionForm")}>Log consumption</button>
            <button type="button" className="ad-primary" onClick={() => open("materialRequestForm")}>
              <Plus size={18} aria-hidden="true" /> Submit material request
            </button>
            <button type="button" className="ad-secondary" onClick={() => open("surplusForm")}>Declare surplus</button>
          </div>
        )}
      </header>

      <Panel
        title="Site materials workspace"
        icon={Boxes}
        extra={
          <Select
            label="Filter by assigned project"
            value={projectFilter}
            onChange={setProjectFilter}
            options={["All projects", ...projectIds]}
          />
        }
      >
        <div className="ad-tabs en-tabs" role="group" aria-label="Material views">
          {["Site stock", "Material requests", "Surplus & transfers"].map((label) => (
            <button key={label} type="button" aria-pressed={tab === label} onClick={() => setTab(label)}>{label}</button>
          ))}
        </div>

        {tab === "Site stock" && (
          <DataTable
            headers={["Project", "Material / Code", "Unit", "Allocated", "Consumed", "Reserved", "Available", "Surplus", "Action"]}
            rows={stocks.map((stock) => {
              const project = projectMap[stock.site];
              const mat = material(stock.code);
              const active = engineerPolicy.isProjectActive(project);
              const avail = available(stock);
              const consumable = stockAllowance(data, stock);
              return [
                <>{project?.name ?? stock.site}<small>{stock.site} · {project?.status}</small></>,
                `${mat?.name ?? stock.code} / ${stock.code}`,
                mat?.unit ?? "",
                stock.allocated,
                stock.consumed,
                stock.reserved,
                avail,
                stock.surplus,
                active && consumable > 0 ? (
                  <OpenLink onClick={() => open("consumptionForm", `${stock.site}:${stock.code}`)}>Log consumption</OpenLink>
                ) : (
                  <span className="en-muted-cell">{active ? "No stock" : "Read-only"}</span>
                ),
              ];
            })}
            empty="No material stock is allocated to your Main Engineer projects."
          />
        )}

        {tab === "Material requests" && (
          <DataTable
            headers={["Request", "Project", "Material", "Required", "Fulfilled", "Remaining", "Needed by", "Status"]}
            rows={requests.map((req) => {
              const mat = material(req.code);
              return [
                <OpenLink onClick={() => open("materialRequests", req.id)}>{req.id}</OpenLink>,
                projectMap[req.project]?.name ?? req.project,
                `${mat?.name ?? req.code} (${req.code})`,
                `${req.qty} ${mat?.unit ?? ""}`,
                `${req.fulfilled} ${mat?.unit ?? ""}`,
                `${Math.max(0, req.qty - req.fulfilled)} ${mat?.unit ?? ""}`,
                dateOf(req.neededBy),
                <Badge>{req.status}</Badge>,
              ];
            })}
            empty="No material requests found for your assigned projects."
          />
        )}

        {tab === "Surplus & transfers" && (
          <div className="ws-portal-panel-body">
            <h3>Surplus declarations</h3>
            <DataTable
              headers={["Reference", "Project", "Material", "Declared qty", "Submitted", "Status"]}
              rows={surplus.map((item) => {
                const mat = material(item.code);
                return [
                  <OpenLink onClick={() => open("surplus", item.id)}>{item.id}</OpenLink>,
                  projectMap[item.project]?.name ?? item.project,
                  `${mat?.name ?? item.code} (${item.code})`,
                  `${item.qty} ${mat?.unit ?? ""}`,
                  dateOf(item.date),
                  <Badge>{item.status}</Badge>,
                ];
              })}
              empty="No surplus declarations for your projects."
            />
            <h3>Incoming site transfers (read-only)</h3>
            <DataTable
              headers={["Transfer", "Source", "Destination", "Material", "Quantity", "Status"]}
              rows={transfers.map((item) => {
                const mat = material(item.code);
                return [
                  <OpenLink onClick={() => open("transfers", item.id)}>{item.id}</OpenLink>,
                  item.from,
                  projectMap[item.to]?.name ?? item.to,
                  item.code,
                  `${item.qty} ${mat?.unit ?? ""}`,
                  <Badge>{item.status}</Badge>,
                ];
              })}
              empty="No incoming transfers for your projects."
            />
          </div>
        )}
      </Panel>
    </>
  );
}

export function Reports({ data, open }) {
  const [query, setQuery] = useState("");
  const [projectFilter, setProjectFilter] = useState("All projects");
  const hasActiveProject = data.assignedProjects.some(engineerPolicy.isProjectActive);
  const projectMap = Object.fromEntries(data.assignedProjects.map((p) => [p.id, p]));
  const term = query.trim().toLowerCase();

  const rows = data.progressReports
    .filter((item) => {
      const matchesProject = projectFilter === "All projects" || item.projectId === projectFilter;
      const matchesSearch =
        !term || [item.id, item.projectId, projectMap[item.projectId]?.name, item.summary].join(" ").toLowerCase().includes(term);
      return matchesProject && matchesSearch;
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>Progress Reports</h1>
          <p>Submit daily progress updates with a proposed completion percentage. Official project completion stays unchanged until approved by an administrator.</p>
        </div>
        {hasActiveProject && (
          <button type="button" className="ad-primary" onClick={() => open("progressReportForm")}>
            <Plus size={18} aria-hidden="true" /> Submit daily report
          </button>
        )}
      </header>

      <Panel title="Submitted progress reports" icon={FileText} extra={<span className="ws-portal-record-total">{rows.length} of {data.progressReports.length}</span>}>
        <div className="ws-portal-filters">
          <label className="ws-portal-search-field">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              aria-label="Search progress reports"
              placeholder="Search reports…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <Select
            label="Filter by project"
            value={projectFilter}
            onChange={setProjectFilter}
            options={["All projects", ...data.assignedProjects.map((p) => p.id)]}
          />
        </div>
        <DataTable
          headers={["Report", "Project", "Date", "Official at submission", "Proposed", "Crew", "Status"]}
          rows={rows.map((item) => {
            const project = projectMap[item.projectId];
            return [
              <><OpenLink onClick={() => open("reports", item.id)}>{item.summary}</OpenLink><small>{item.id}</small></>,
              project?.name ?? item.projectId,
              dateOf(item.date),
              item.officialCompletionAtSubmission == null ? "Not recorded" : item.officialCompletionAtSubmission + "%",
              `${item.proposedCompletion}%`,
              item.crewCount,
              <Badge>{item.status}</Badge>,
            ];
          })}
          empty="No progress reports match your filter."
        />
      </Panel>
    </>
  );
}

export function Messages({ data, apply }) {
  const [active, setActive] = useState(data.conversations[0]?.id);
  const thread = data.conversations.find((item) => item.id === active);

  function selectThread(id) {
    setActive(id);
    apply({ action: "readConversation", id });
  }

  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>Messages</h1>
          <p>Coordinate with WASLA administration and your site crew.</p>
        </div>
      </header>
      <div className="ws-portal-messages">
        <Panel title="Conversations" icon={Mail}>
          {thread && (
            <select
              className="ws-portal-thread-picker"
              aria-label="Choose conversation"
              value={active}
              onChange={(event) => selectThread(event.target.value)}
            >
              {data.conversations.map((item) => (
                <option key={item.id} value={item.id}>{item.title} · {item.contact}</option>
              ))}
            </select>
          )}
          <ul className="ws-portal-threads">
            {data.conversations.map((item) => (
              <li key={item.id}>
                <button type="button" aria-pressed={item.id === active} onClick={() => selectThread(item.id)}>
                  <b>{item.title}</b>
                  <small>{item.contact} · {item.role}</small>
                </button>
              </li>
            ))}
          </ul>
          {!data.conversations.length && <p className="ad-empty">No conversations available.</p>}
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

export function Account({ section, account, data, preferences = {}, apply }) {
  const [visible, setVisible] = useState(false);
  const [passwordResult, setPasswordResult] = useState(null);

  if (section === "profile") {
    const projectSummary = data.assignedProjects.map((p) => `${p.id} (${p.status})`).join(", ") || "None";
    return (
      <>
        <header className="ws-portal-title">
          <div>
            <h1>My Profile</h1>
            <p>Directory details sourced from the WASLA staff roster.</p>
          </div>
        </header>
        <div className="ws-portal-account">
          <Panel title="Engineer directory record">
            <div className="ws-portal-panel-body">
              <div className="en-identity">
                <span className="ws-portal-avatar">{account.initials}</span>
                <h3>{account.name}</h3>
                <Badge>{account.available ? "Available" : "Assigned"}</Badge>
              </div>
              <Facts
                values={{
                  "Full name": account.name,
                  Role: account.role,
                  Specialty: account.specialty,
                  Experience: `${account.years} years`,
                  "Assigned inspection": account.inspection ?? "None",
                  "Main engineer projects": projectSummary,
                  Email: "Not recorded in demo staff directory",
                  Phone: "Not recorded in demo staff directory",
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
          <p>Manage local workspace preferences and preview the password form.</p>
        </div>
      </header>
      <div className="ws-portal-account">
        <Panel title="Workspace preferences">
          <form
            className="ws-portal-form ws-portal-panel-body"
            onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              apply(
                { action: "preferences", values: { home: fields.get("home") === "on", activity: fields.get("activity") === "on" } },
                "Demo preferences saved.",
              );
            }}
          >
            <label className="ws-portal-check">
              <input type="checkbox" name="home" defaultChecked={preferences.home ?? true} /> Show recent field activity on overview
            </label>
            <label className="ws-portal-check">
              <input type="checkbox" name="activity" defaultChecked={preferences.activity ?? true} /> Show unread notification indicator
            </label>
            <button className="ad-primary ws-portal-fit" type="submit">Save preferences</button>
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
              setPasswordResult({ text: "Form checked. Password changes require authentication integration." });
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
