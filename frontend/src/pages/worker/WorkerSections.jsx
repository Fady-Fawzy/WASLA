// This file renders the schema-aligned Worker overview, single assigned task, messages and account screens.
import { useState } from "react";
import { Link } from "react-router";
import { ArrowRight, CheckCircle2, ChevronRight, ListChecks, Mail, Plus } from "lucide-react";
import Conversation from "../../components/Conversation";
import PasswordToggle from "../../components/auth/PasswordToggle";
import { Badge, DataTable, Facts, OpenLink, Panel } from "../../components/DashboardUI";
import { dateText, money } from "../admin/operations";
import { workerPolicy } from "./workerState";

const dateOf = (value) => (value ? dateText(String(value).slice(0, 10)) : "—");

export function Overview({ account, data, open, pathFor, apply, showHomeActivity }) {
  const task = data.assignedTask;
  const project = data.projectContext;
  const operational = workerPolicy.isTaskOperational(task, project, account);
  const canStart = workerPolicy.canStartTask(task, project, account);

  const kpis = [
    ["Assigned task", task ? task.displayRef : "Unassigned", ListChecks, "tasks"],
    ["Task status", task ? task.taskStatus : "Available", CheckCircle2, "tasks"],
    ["Project status", project ? project.status : "—", ListChecks, "tasks"],
    ["Supervisor threads", data.conversations.length, Mail, "messages"],
  ];

  return (
    <>
      <section className="wk-briefing">
        <div className="wk-briefing-copy">
          <span>{account.displayRef} · Field execution</span>
          <h1>Welcome, {account.name}</h1>
          <p>
            View your assigned construction task, review project and supervisor context, and communicate directly with your Task Supervisor.
          </p>
          {task && !operational && (
            <p className="wk-briefing-note">
              Assigned task {task.displayRef} is read-only while its project is {project?.status ?? "inactive"} or the task is Completed.
            </p>
          )}
          <div className="ws-portal-actions-row">
            {canStart && (
              <button
                type="button"
                className="ad-primary"
                onClick={() => apply({ action: "startTask", id: task.id }, `Task ${task.displayRef} marked In progress.`)}
              >
                Start assigned task
              </button>
            )}
            {data.recipients.length > 0 && (
              <button type="button" className={canStart ? "ad-secondary" : "ad-primary"} onClick={() => open("newMessageForm")}>
                <Plus size={18} aria-hidden="true" /> Message supervisor
              </button>
            )}
            {task && (
              <button type="button" className="ad-secondary" onClick={() => open("tasks", task.id)}>
                View task details
              </button>
            )}
          </div>
        </div>
        <div className="wk-briefing-card">
          {task ? (
            <button type="button" className="wk-priority-task" onClick={() => open("tasks", task.id)}>
              <ListChecks size={20} aria-hidden="true" />
              <span>
                <small>
                  {task.displayRef} · {task.isOverdue ? "Overdue" : `Deadline ${dateOf(task.deadlineDate)}`}
                </small>
                <strong>{task.name}</strong>
                <small>{task.projectName} · Supervisor: {task.supervisorName}</small>
              </span>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          ) : (
            <div className="wk-priority-empty">
              <CheckCircle2 size={20} aria-hidden="true" />
              <span>No task currently assigned. Your account is marked Available for placement.</span>
            </div>
          )}
        </div>
      </section>

      <div className="ws-portal-kpis" aria-label="Worker assignment summary">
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
          title="My single active assignment"
          className="wk-attention"
          extra={<Link className="wk-text-link" to={pathFor("tasks")}>Task workspace <ArrowRight size={15} aria-hidden="true" /></Link>}
        >
          {task ? (
            <div className="ws-portal-panel-body">
              <Facts
                values={{
                  Task: `${task.displayRef} · ${task.name}`,
                  Status: task.taskStatus,
                  Project: `${task.projectRef} · ${task.projectName}`,
                  Location: task.projectLocation,
                  "Project status": task.projectStatus,
                  "Task supervisor": task.supervisorName,
                  "Main engineer": task.mainEngineerName,
                  "Assigned on": dateOf(task.assignmentDate),
                  "Deadline date": dateOf(task.deadlineDate),
                }}
              />
              {task.description && <p className="wk-task-notes">{task.description}</p>}
            </div>
          ) : (
            <div className="ws-portal-panel-body">
              <p className="ad-empty">No task is currently assigned to your worker profile.</p>
            </div>
          )}
        </Panel>

        <Panel
          title="Engineering contacts"
          className="wk-updates-panel"
          extra={<Link className="wk-text-link" to={pathFor("messages")}>Open messages <ArrowRight size={15} aria-hidden="true" /></Link>}
        >
          {data.recipients.length > 0 ? (
            <ul className="ws-portal-activity ws-portal-panel-list">
              {data.recipients.map((person) => (
                <li key={person.userId}>
                  <div>
                    <OpenLink onClick={() => open("newMessageForm", person.userId)}>{person.name}</OpenLink>
                    <small>{person.specialization ?? person.role}</small>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="ws-portal-panel-body">
              <p className="ad-empty">Supervisor messaging unlocks once you are assigned to a project task.</p>
            </div>
          )}
        </Panel>

        {showHomeActivity && (
          <Panel title="Derived activity" className="wk-notifications">
            <ul className="ws-portal-activity ws-portal-panel-list">
              {data.activityItems.map((item) => (
                <li key={item.id}>
                  <div>
                    <OpenLink onClick={() => open(item.kind, item.recordId)}>{item.title}</OpenLink>
                    <small>{dateOf(item.date)}</small>
                  </div>
                </li>
              ))}
            </ul>
            {!data.activityItems.length && <p className="ad-empty">No derived activity items right now.</p>}
          </Panel>
        )}
      </div>
    </>
  );
}

export function Tasks({ account, data, open, apply }) {
  const task = data.assignedTask;
  const project = data.projectContext;
  const operational = workerPolicy.isTaskOperational(task, project, account);
  const canStart = workerPolicy.canStartTask(task, project, account);

  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>My Assigned Task</h1>
          <p>Each worker holds at most one active task assignment at a time. Official task status is finalized by your Task Supervisor.</p>
        </div>
        {data.recipients.length > 0 && (
          <button type="button" className="ad-primary" onClick={() => open("newMessageForm")}>
            <Plus size={18} aria-hidden="true" /> Message supervisor
          </button>
        )}
      </header>
      <Panel title="Current assignment" icon={ListChecks}>
        {task ? (
          <DataTable
            headers={["Task", "Project & Site", "Supervisor", "Assigned on", "Deadline", "Status", "Action"]}
            rowKeys={[task.id]}
            rows={[[
              <>
                <OpenLink onClick={() => open("tasks", task.id)}>{task.name}</OpenLink>
                <small>{task.displayRef}</small>
              </>,
              <>
                {task.projectName}
                <small>{task.projectRef} · {task.projectLocation} · {task.projectStatus}</small>
              </>,
              task.supervisorName,
              dateOf(task.assignmentDate),
              <>
                {dateOf(task.deadlineDate)}
                {operational && task.isOverdue && <span className="wk-overdue-tag">Overdue</span>}
              </>,
              <Badge>{task.taskStatus}</Badge>,
              canStart ? (
                <OpenLink onClick={() => apply({ action: "startTask", id: task.id }, `Task ${task.displayRef} started.`)}>Start task</OpenLink>
              ) : (
                <OpenLink onClick={() => open("tasks", task.id)}>Inspect</OpenLink>
              ),
            ]]}
          />
        ) : (
          <div className="ws-portal-panel-body">
            <p className="ad-empty">No task is currently assigned. You will see details here when a Main Engineer assigns you to a site task.</p>
          </div>
        )}
      </Panel>
    </>
  );
}

export function UnsupportedUpdatesNotice({ pathFor }) {
  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>Daily updates unavailable</h1>
          <p>Standalone daily work logs, site obstacles, and completion request queues are not part of the approved SQL schema.</p>
        </div>
      </header>
      <Panel title="Schema boundary notice">
        <div className="ws-portal-panel-body">
          <p className="wk-readonly-note">
            Progress notes and site blockers should be communicated directly to your assigned Task Supervisor or Main Engineer using Messages.
          </p>
          <div className="ws-portal-actions-row">
            <Link className="ad-primary" to={pathFor("messages")}>Open supervisor messages</Link>
            <Link className="ad-secondary" to={pathFor("tasks")}>View my assigned task</Link>
          </div>
        </div>
      </Panel>
    </>
  );
}

export function Messages({ data, apply, open }) {
  const [selectedId, setSelectedId] = useState(data.conversations[0]?.id);
  const active = data.conversations.some((c) => c.id === selectedId) ? selectedId : data.conversations[0]?.id;
  const thread = data.conversations.find((item) => item.id === active);

  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>Messages</h1>
          <p>Direct messages with your assigned Task Supervisor and Project Main Engineer. Every message requires a subject.</p>
        </div>
        {data.recipients.length > 0 && (
          <button type="button" className="ad-primary" onClick={() => open("newMessageForm")}>
            <Plus size={18} aria-hidden="true" /> Message supervisor
          </button>
        )}
      </header>
      <div className="ws-portal-messages">
        <Panel title="Supervisor contacts" icon={Mail}>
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
          {!data.conversations.length && (
            <p className="ad-empty">
              {data.recipients.length ? "Start a conversation with your supervisor using the button above." : "Messaging is available once a task is assigned."}
            </p>
          )}
        </Panel>
        {thread && (
          <Panel title={`${thread.contact} · ${thread.title}`}>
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
    return (
      <>
        <header className="ws-portal-title">
          <div>
            <h1>My Profile</h1>
            <p>Verified worker account and field assignment status.</p>
          </div>
        </header>
        <div className="ws-portal-account">
          <Panel title="Worker account record">
            <div className="ws-portal-panel-body">
              <div className="wk-identity">
                <span className="ws-portal-avatar">{account.initials}</span>
                <h3>{account.name}</h3>
                <Badge>{account.availability ? "Available" : "Assigned"}</Badge>
              </div>
              <Facts
                values={{
                  Reference: account.displayRef ?? "—",
                  "Full name": account.name,
                  Email: account.email,
                  Phone: account.phone ?? "Not provided",
                  Skills: account.skills ?? "Not specified",
                  "Monthly salary": money(account.salary),
                  "Assignment eligibility": account.availability ? "Available" : "Assigned to active task",
                  "Current task": data.assignedTask ? `${data.assignedTask.displayRef} · ${data.assignedTask.name}` : "None",
                  "Assigned on": dateOf(account.assignmentDate),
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
              <input type="checkbox" name="home" defaultChecked={showHomeActivity} /> Show derived activity on overview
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
