// This file renders the Worker overview, assigned tasks, daily updates, messages and account screens.
import { useId, useState } from "react";
import { Link } from "react-router";
import {
  AlertTriangle, ArrowRight, CalendarClock, CheckCircle2, ChevronDown, ChevronRight,
  ClipboardCheck, ListChecks, Mail, Plus, Search, SlidersHorizontal,
} from "lucide-react";
import Conversation from "../../components/Conversation";
import PasswordToggle from "../../components/auth/PasswordToggle";
import { Badge, DataTable, Facts, OpenLink, Panel, Select } from "../../components/DashboardUI";
import { day } from "../admin/demoData";
import { dateText, overdue } from "../admin/operations";
import { workerPolicy } from "./workerState";

const dateOf = (value) => (value ? dateText(value) : "—");

export function Overview({ account, data, open, pathFor, setRead, preferences }) {
  const [showAll, setShowAll] = useState(false);
  const today = day();
  const operationalTasks = data.tasks.filter((task) =>
    workerPolicy.isTaskOperational(task, data.projectContexts[task.project], account.name),
  );
  const hasOperational = operationalTasks.length > 0;
  const dueOrOverdue = operationalTasks.filter((task) => task.due <= today);
  const upcoming = operationalTasks.filter((task) => task.due > today);
  const completed = data.tasks.filter((task) => task.status === "Completed");
  const pausedTasks = data.tasks.filter((task) => data.projectContexts[task.project]?.status === "On hold");

  const priorityTask = [...operationalTasks].sort((a, b) => a.due.localeCompare(b.due))[0];
  const kpis = [
    ["Active assigned tasks", operationalTasks.length, ListChecks, "tasks"],
    ["Due today / Overdue", dueOrOverdue.length, AlertTriangle, "tasks"],
    ["Upcoming tasks", upcoming.length, CalendarClock, "tasks"],
    ["Completed tasks", completed.length, CheckCircle2, "tasks"],
  ];

  const attentionList = [...operationalTasks].sort(
    (a, b) => Number(overdue(b)) - Number(overdue(a)) || a.due.localeCompare(b.due),
  );
  const shownAttention = showAll ? attentionList : attentionList.slice(0, 3);

  const recentFeed = [
    ...data.workUpdates.map((item) => ({ kind: "workUpdates", id: item.id, title: `${item.taskId} · ${item.summary}`, date: item.date, tag: "Work update" })),
    ...data.obstacles.map((item) => ({ kind: "obstacles", id: item.id, title: `${item.taskId} · ${item.category}`, date: item.date, tag: "Obstacle" })),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);

  return (
    <>
      <section className="wk-briefing">
        <div className="wk-briefing-copy">
          <span>{account.specialty} worker · Field execution</span>
          <h1>Welcome, {account.name}</h1>
          <p>
            Follow your assigned site tasks, submit daily work updates or obstacle reports, and send tasks for supervisor inspection.
          </p>
          {pausedTasks.length > 0 && (
            <p className="wk-briefing-note">
              {pausedTasks.length} assigned task(s) paused on On-hold projects (read-only).
            </p>
          )}
          <div className="ws-portal-actions-row">
            <button
              type="button"
              className="ad-primary"
              disabled={!hasOperational}
              onClick={() => open("workUpdateForm")}
            >
              <Plus size={18} aria-hidden="true" /> Submit Work Update
            </button>
            <button
              type="button"
              className="ad-secondary"
              disabled={!hasOperational}
              onClick={() => open("obstacleForm")}
            >
              Report Obstacle
            </button>
          </div>
        </div>
        <div className="wk-briefing-card">
          {priorityTask ? (
            <button type="button" className="wk-priority-task" onClick={() => open("tasks", priorityTask.id)}>
              <ListChecks size={20} aria-hidden="true" />
              <span>
                <small>
                  Next priority task · {overdue(priorityTask) ? "Overdue" : `Due ${dateOf(priorityTask.due)}`}
                </small>
                <strong>{priorityTask.name}</strong>
                <small>{data.projectContexts[priorityTask.project]?.name} · Supervisor: {priorityTask.supervisor}</small>
              </span>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          ) : (
            <div className="wk-priority-empty">
              <CheckCircle2 size={20} aria-hidden="true" />
              <span>No active tasks require action right now.</span>
            </div>
          )}
        </div>
      </section>

      <div className="ws-portal-kpis" aria-label="Worker task summary">
        {kpis.map(([label, value, Icon, target]) => (
          <Link key={label} to={pathFor(target)}>
            <span className="ws-portal-kpi-icon"><Icon size={20} aria-hidden="true" /></span>
            <strong>{value}</strong>
            <span>{label}</span>
          </Link>
        ))}
      </div>

      <div className="wk-overview-grid">
        <Panel
          title="Tasks needing attention"
          className="wk-attention"
          extra={<Link className="wk-text-link" to={pathFor("tasks")}>All my tasks <ArrowRight size={15} aria-hidden="true" /></Link>}
        >
          <ul className="wk-task-list" id="worker-attention-tasks">
            {shownAttention.map((task) => {
              const ctx = data.projectContexts[task.project];
              const pendingReview = data.completionRequests.some(
                (r) => r.taskId === task.id && r.status === "Pending review",
              );
              return (
                <li key={task.id}>
                  <button type="button" onClick={() => open("tasks", task.id)}>
                    <span className="wk-task-icon"><ListChecks size={18} aria-hidden="true" /></span>
                    <span>
                      <small>{ctx?.name ?? task.project} · {ctx?.location ?? ""} · Supervisor: {task.supervisor}</small>
                      <strong>{task.name}</strong>
                      <small>
                        Due {dateOf(task.due)}
                        {overdue(task) ? " · Overdue" : ""}
                        {pendingReview ? " · Inspection requested (Pending review)" : ""}
                      </small>
                    </span>
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
          {attentionList.length > 3 && (
            <button
              className="wk-expand-btn"
              type="button"
              aria-expanded={showAll}
              aria-controls="worker-attention-tasks"
              onClick={() => setShowAll(!showAll)}
            >
              {showAll ? "Show fewer tasks" : `Show all ${attentionList.length} tasks`}
              <ChevronDown size={16} aria-hidden="true" />
            </button>
          )}
          {attentionList.length === 0 && <p className="ad-empty">No active tasks on in-progress projects.</p>}
        </Panel>

        <Panel
          title="Recent work updates & obstacles"
          className="wk-updates-panel"
          extra={<Link className="wk-text-link" to={pathFor("updates")}>Open log <ArrowRight size={15} aria-hidden="true" /></Link>}
        >
          {recentFeed.length > 0 ? (
            <ul className="ws-portal-activity ws-portal-panel-list">
              {recentFeed.map((entry) => (
                <li key={entry.kind + "-" + entry.id}>
                  <div>
                    <OpenLink onClick={() => open(entry.kind, entry.id)}>{entry.title}</OpenLink>
                    <small>{entry.tag} · {dateOf(entry.date)}</small>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="ad-empty">No work updates or obstacles submitted in this demo session yet.</p>
          )}
        </Panel>

        {preferences?.home !== false && (
          <Panel title="Notifications" className="wk-notifications">
            <ul className="ws-portal-activity ws-portal-panel-list">
              {[...data.notifications].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6).map((item) => (
                <li key={item.id}>
                  <span className="ws-portal-notice-dot" data-unread={item.unread} aria-label={item.unread ? "Unread" : "Read"} />
                  <div>
                    <OpenLink onClick={() => setRead(item)}>{item.title}</OpenLink>
                    <small>{dateOf(item.date)}</small>
                  </div>
                </li>
              ))}
            </ul>
            {data.notifications.length === 0 && <p className="ad-empty">New task updates will appear here.</p>}
          </Panel>
        )}
      </div>
    </>
  );
}

export function Tasks({ account, data, open }) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterId = useId();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [priorityFilter, setPriorityFilter] = useState("All priorities");
  const term = query.trim().toLowerCase();

  const rows = data.tasks.filter((task) => {
    const ctx = data.projectContexts[task.project];
    const matchesSearch =
      !term ||
      [task.id, task.name, task.project, ctx?.name, ctx?.location, task.supervisor].join(" ").toLowerCase().includes(term);
    const matchesPriority = priorityFilter === "All priorities" || task.priority === priorityFilter;
    const matchesStatus =
      statusFilter === "All" ||
      (statusFilter === "Active" && workerPolicy.isTaskOperational(task, ctx, account.name)) ||
      (statusFilter === "On hold" && ctx?.status === "On hold") ||
      (statusFilter === "Completed" && (task.status === "Completed" || ctx?.status === "Completed")) ||
      (statusFilter === "Overdue" && workerPolicy.isTaskOperational(task, ctx, account.name) && overdue(task));
    return matchesSearch && matchesPriority && matchesStatus;
  });

  const appliedFilterCount = Number(statusFilter !== "All") + Number(priorityFilter !== "All priorities");

  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>My Assigned Tasks</h1>
          <p>Only tasks assigned to you are shown. Tasks on On-hold or Completed projects are read-only.</p>
        </div>
      </header>
      <Panel title="Assigned task list" icon={ListChecks} extra={<span className="ws-portal-record-total">{rows.length} of {data.tasks.length}</span>}>
        <div className="ws-portal-filters">
          <label className="ws-portal-search-field">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              aria-label="Search assigned tasks"
              placeholder="Search tasks, projects, supervisors…"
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
            <Select label="Filter by status" value={statusFilter} onChange={setStatusFilter} options={["All", "Active", "On hold", "Completed", "Overdue"]} />
            <Select label="Filter by priority" value={priorityFilter} onChange={setPriorityFilter} options={["All priorities", "High", "Normal"]} />
          </div>
        </div>
        <DataTable
          headers={["Task", "Project & Site", "Supervisor", "Priority", "Due date", "Inspection review", "Status"]}
          rowKeys={rows.map(task => task.id)}
          rows={rows.map((task) => {
            const ctx = data.projectContexts[task.project];
            const operational = workerPolicy.isTaskOperational(task, ctx, account.name);
            const latestReview = data.completionRequests.find((r) => r.taskId === task.id);
            return [
              <>
                <OpenLink onClick={() => open("tasks", task.id)}>{task.name}</OpenLink>
                <small>{task.id}</small>
              </>,
              <>
                {ctx?.name ?? task.project}
                <small>{task.project} · {ctx?.location ?? ""} · {ctx?.status}</small>
              </>,
              task.supervisor,
              <Badge>{task.priority}</Badge>,
              <>
                {dateOf(task.due)}
                {operational && overdue(task) && <span className="wk-overdue-tag">Overdue</span>}
              </>,
              latestReview ? <Badge>{latestReview.status}</Badge> : "—",
              <>
                <Badge>{task.status}</Badge>
                {!operational && (
                  <small className="wk-muted-note">
                    {ctx?.status === "On hold" ? "On hold · Read-only" : "Read-only"}
                  </small>
                )}
              </>,
            ];
          })}
          empty="No assigned tasks match your filters."
        />
      </Panel>
    </>
  );
}

export function UpdatesAndObstacles({ account, data, open }) {
  const [tab, setTab] = useState("Daily Work Updates");
  const [query, setQuery] = useState("");
  const [taskFilter, setTaskFilter] = useState("All tasks");
  const operationalTasks = data.tasks.filter((task) =>
    workerPolicy.isTaskOperational(task, data.projectContexts[task.project], account.name),
  );
  const hasOperational = operationalTasks.length > 0;
  const taskMap = Object.fromEntries(data.tasks.map((t) => [t.id, t]));
  const term = query.trim().toLowerCase();

  const updates = data.workUpdates
    .filter((item) => {
      const task = taskMap[item.taskId];
      const matchesTask = taskFilter === "All tasks" || item.taskId === taskFilter;
      const matchesSearch =
        !term || [item.id, item.taskId, task?.name, item.summary, item.progressNote].join(" ").toLowerCase().includes(term);
      return matchesTask && matchesSearch;
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  const obstacles = data.obstacles
    .filter((item) => {
      const task = taskMap[item.taskId];
      const matchesTask = taskFilter === "All tasks" || item.taskId === taskFilter;
      const matchesSearch =
        !term || [item.id, item.taskId, task?.name, item.category, item.description].join(" ").toLowerCase().includes(term);
      return matchesTask && matchesSearch;
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>Daily Work Updates</h1>
          <p>Submit task progress notes and report site obstacles separately. Submissions are held in your local demo session only.</p>
        </div>
        {hasOperational && (
          <div className="ws-portal-actions-row">
            <button type="button" className="ad-primary" onClick={() => open("workUpdateForm")}>
              <Plus size={18} aria-hidden="true" /> Submit work update
            </button>
            <button type="button" className="ad-secondary" onClick={() => open("obstacleForm")}>
              Report obstacle
            </button>
          </div>
        )}
      </header>

      <Panel
        title={tab}
        icon={ClipboardCheck}
        extra={
          <div className="ad-tabs wk-tabs" role="group" aria-label="Update record type">
            {["Daily Work Updates", "Reported Obstacles"].map((label) => (
              <button key={label} type="button" aria-pressed={tab === label} onClick={() => setTab(label)}>{label}</button>
            ))}
          </div>
        }
      >
        <p className="wk-local-notice">
          Local demo mode: daily updates, obstacles, and selected photo previews stay in memory for this session and are not uploaded to a server.
        </p>
        <div className="ws-portal-filters">
          <label className="ws-portal-search-field">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              aria-label="Search work updates and obstacles"
              placeholder="Search by task or description…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <Select
            label="Filter by task"
            value={taskFilter}
            onChange={setTaskFilter}
            options={["All tasks", ...data.tasks.map((t) => t.id)]}
          />
        </div>

        {tab === "Daily Work Updates" ? (
          <DataTable
            headers={["Update", "Task", "Project", "Date", "Progress note", "Attachment"]}
            rowKeys={updates.map(item => item.id)}
            rows={updates.map((item) => [
              <>
                <OpenLink onClick={() => open("workUpdates", item.id)}>{item.summary}</OpenLink>
                <small>{item.id}</small>
              </>,
              taskMap[item.taskId]?.name ?? item.taskId,
              item.projectId,
              dateOf(item.date),
              item.progressNote || "—",
              item.attachment?.name ?? (typeof item.attachment === "string" ? item.attachment : "None"),
            ])}
            empty="No daily work updates recorded in this demo session yet."
          />
        ) : (
          <DataTable
            headers={["Obstacle", "Task", "Category", "Severity", "Date", "Status"]}
            rowKeys={obstacles.map(item => item.id)}
            rows={obstacles.map((item) => [
              <>
                <OpenLink onClick={() => open("obstacles", item.id)}>{item.description}</OpenLink>
                <small>{item.id}</small>
              </>,
              taskMap[item.taskId]?.name ?? item.taskId,
              item.category,
              <Badge>{item.severity}</Badge>,
              dateOf(item.date),
              <Badge>{item.status}</Badge>,
            ])}
            empty="No site obstacles reported in this demo session yet."
          />
        )}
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
          <p>Communicate directly with the engineers and supervisors assigned to your tasks.</p>
        </div>
      </header>
      <div className="ws-portal-messages">
        <Panel title="Supervisor conversations" icon={Mail}>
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
          {!data.conversations.length && <p className="ad-empty">No supervisor conversations available.</p>}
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
    const activeCount = data.tasks.filter((task) =>
      workerPolicy.isTaskOperational(task, data.projectContexts[task.project], account.name),
    ).length;
    return (
      <>
        <header className="ws-portal-title">
          <div>
            <h1>My Profile</h1>
            <p>Directory details sourced from the WASLA staff roster.</p>
          </div>
        </header>
        <div className="ws-portal-account">
          <Panel title="Worker directory record">
            <div className="ws-portal-panel-body">
              <div className="wk-identity">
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
                  "Assignment availability": `${account.available ? "Available" : "Assigned"} (assignment eligibility only — active tasks stay operational)`,
                  "Assigned tasks": `${data.tasks.length} total (${activeCount} active on in-progress sites)`,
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
              <input type="checkbox" name="home" defaultChecked={preferences.home ?? true} /> Show notifications panel on overview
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
            <label htmlFor="worker-new-password">New password</label>
            <div className="ws-portal-password">
              <input id="worker-new-password" type={visible ? "text" : "password"} name="new" required autoComplete="new-password" />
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
