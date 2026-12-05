// This file renders the schema-aligned Worker overview, single assigned task, messages and account screens.
import { useState } from "react";
import { Link } from "react-router";
import { ArrowRight, CalendarClock, CheckCircle2, ChevronRight, ListChecks, Mail, Plus } from "lucide-react";
import Conversation, { ContactThreads } from "../../components/Conversation";
import siteImage from "../../assets/construction-sunset.webp";
import { AnimatedNumber, Badge, DataTable, DueDate, Facts, OpenLink, Panel, Select } from "../../components/DashboardUI";
import { daysBetweenIsoDates, formatDate, formatDueDate, localIsoDate } from "../../utils/dateFormat";
import { workerPolicy } from "./workerState";

const dateOf = (value) => formatDate(value);

/** Days until the task is due, or how many days late it is, as a number the tile can count. */
function deadlineKpi(task) {
  if (!task?.deadlineDate || task.taskStatus === "Completed") return ["Days to deadline", "—", CalendarClock, "tasks"];
  const days = daysBetweenIsoDates(localIsoDate(), task.deadlineDate);
  return days < 0
    ? ["Days overdue", -days, CalendarClock, "tasks", "late"]
    : ["Days to deadline", days, CalendarClock, "tasks"];
}

export function Overview({ account, data, open, pathFor, showHomeActivity }) {
  const task = data.assignedTask;
  const project = data.projectContext;
  const operational = workerPolicy.isTaskOperational(task, project, account);

  const kpis = [
    ["Assigned task", task ? task.displayRef : "Unassigned", ListChecks, "tasks"],
    ["Task status", task ? task.taskStatus : "Available", CheckCircle2, "tasks"],
    deadlineKpi(task),
    ["Supervisor threads", data.conversations.length, Mail, "messages"],
  ];

  return (
    <>
      <section className="ws-portal-briefing wk-briefing">
        <img className="ws-briefing-bg" src={siteImage} width="1280" height="853" alt="" fetchPriority="high" />
        <div className="wk-briefing-copy">
          <span>{account.displayRef} · Field execution</span>
          <h1>Welcome, {account.name}</h1>
          <p>
            Your task, where it is and when it’s due. Message your supervisor if anything blocks the work.
          </p>
          {task && !operational && (
            <p className="wk-briefing-note">
              Assigned task {task.displayRef} is read-only while its project is {project?.status ?? "inactive"} or the task is Completed.
            </p>
          )}
          <div className="ws-portal-actions-row">
            {data.recipients.length > 0 && (
              <button type="button" className="ad-primary" onClick={() => open("newMessageForm", undefined, true)}>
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
            <button type="button" className="ws-brief-priority" onClick={() => open("tasks", task.id)}>
              <ListChecks size={20} aria-hidden="true" />
              <span>
                <small>
                  {task.displayRef} · {task.isOverdue ? "Overdue" : `Deadline ${operational ? formatDueDate(task.deadlineDate) : dateOf(task.deadlineDate)}`}
                </small>
                <strong>{task.name}</strong>
                <small>{task.projectName} · Supervisor: {task.supervisorName}</small>
              </span>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          ) : (
            <div className="ws-brief-priority">
              <CheckCircle2 size={20} aria-hidden="true" />
              <span>No task currently assigned. Your account is marked Available for placement.</span>
            </div>
          )}
        </div>
      </section>

      <div className="ws-portal-kpis" aria-label="Worker assignment summary">
        {kpis.map(([label, value, Icon, target, tone]) => (
          <Link key={label} to={pathFor(target)} data-tone={tone}>
            <span className="ws-portal-kpi-icon"><Icon size={20} aria-hidden="true" /></span>
            <strong data-text={typeof value === "number" ? undefined : ""}>{typeof value === "number" ? <AnimatedNumber value={value} /> : value}</strong>
            <span>{label}</span>
          </Link>
        ))}
      </div>

      <div className="wk-overview-grid">
        <Panel
          title="Your task"
          className="wk-attention"
          extra={<Link className="wk-text-link" to={pathFor("tasks")}>Open task <ArrowRight size={15} aria-hidden="true" /></Link>}
        >
          {task ? (
            <div className="ws-portal-panel-body">
              <Facts
                values={{
                  Task: `${task.displayRef} · ${task.name}`,
                  Status: <Badge>{task.taskStatus}</Badge>,
                  Project: `${task.projectRef} · ${task.projectName}`,
                  Location: task.projectLocation,
                  "Project status": <Badge>{task.projectStatus}</Badge>,
                  "Task supervisor": task.supervisorName,
                  "Main engineer": task.mainEngineerName,
                  "Assigned on": dateOf(task.assignmentDate),
                  "Deadline date": <DueDate value={task.deadlineDate} done={task.taskStatus === "Completed"} />,
                }}
              />
              {data.recipients.length > 0 && <OpenLink onClick={() => open("newMessageForm", undefined, true)}>Message supervisor about {task.displayRef}</OpenLink>}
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
          <Panel title="Recent activity" className="wk-notifications">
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
            {!data.activityItems.length && <p className="ad-empty">No recent activity right now.</p>}
          </Panel>
        )}
      </div>
    </>
  );
}

export function Tasks({ account, data, open }) {
  const task = data.assignedTask;
  const project = data.projectContext;
  const operational = workerPolicy.isTaskOperational(task, project, account);

  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>My Assigned Task</h1>
          <p>The task you’re working on now. Your supervisor marks it complete once it’s checked.</p>
        </div>
        {data.recipients.length > 0 && (
          <button type="button" className="ad-primary" onClick={() => open("newMessageForm", undefined, true)}>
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
                {operational ? <DueDate value={task.deadlineDate} /> : dateOf(task.deadlineDate)}
                {operational && task.isOverdue && <span className="wk-overdue-tag">Overdue</span>}
              </>,
              <Badge>{task.taskStatus}</Badge>,
              <OpenLink onClick={() => open("tasks", task.id)}>View task details</OpenLink>,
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
          <p>Standalone daily work logs and site obstacle forms are not available in this portal.</p>
        </div>
      </header>
      <Panel title="Section unavailable">
        <div className="ws-portal-panel-body">
          <p className="wk-readonly-note">
            Tell your supervisor or the project’s main engineer about progress or anything blocking the work, in Messages.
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
          <p>Your conversations with your supervisor and the project’s main engineer. Add a short subject to each message.</p>
        </div>
        {data.recipients.length > 0 && (
          <button type="button" className="ad-primary" onClick={() => open("newMessageForm", undefined, true)}>
            <Plus size={18} aria-hidden="true" /> Message supervisor
          </button>
        )}
      </header>
      <div className="ws-messenger-layout">
        <ContactThreads
          title="Supervisor contacts"
          conversations={data.conversations}
          activeId={active}
          onSelect={setSelectedId}
          emptyText={data.recipients.length ? "Start a conversation with your supervisor using the button above." : "Messaging is available once a task is assigned."}
        />
        <section className="ad-panel ws-chat-panel" aria-label={thread ? `${thread.contact} · ${thread.title}` : "Conversation"}>
          {thread ? (
            <Conversation thread={thread} key={thread.id} apply={apply} />
          ) : (
            <div className="ws-chat-placeholder" role="status">
              <Mail size={26} aria-hidden="true" />
              <strong>No conversation selected</strong>
              <p>Message your assigned task supervisor or main engineer to start a thread.</p>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
