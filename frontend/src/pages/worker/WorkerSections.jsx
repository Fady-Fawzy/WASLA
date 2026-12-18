// This file renders the schema-aligned Worker overview, single assigned task, messages and account screens.
import { useState } from "react";
import { Link } from "react-router";
import { ArrowRight, CalendarClock, CheckCircle2, ChevronRight, ClipboardCheck, ListChecks, Mail, MessageSquareWarning, Plus } from "lucide-react";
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
              <button type="button" className="wasla-primary" onClick={() => open("newMessageForm", undefined, true)}>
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
          title="Your contacts"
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
              <p className="ad-empty">No contacts are available for your account yet.</p>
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
          <button type="button" className="wasla-primary" onClick={() => open("newMessageForm", undefined, true)}>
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

const REPORT_KINDS = [
  { value: "completed", label: "My work on this task is finished" },
  { value: "problem", label: "There is a problem blocking the work" },
];

/** Reports sent so far, read back from the sent messages (a report is stored as a message to the supervisor and main engineer). */
function sentReports(conversations) {
  return conversations
    .flatMap((thread) => thread.messages
      .filter((message) => !message.receive && /^Task (report|problem)/.test(message.subject ?? ""))
      .map((message) => ({ ...message, to: thread.contact })))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

export function Updates({ account, data, apply }) {
  const task = data.assignedTask;
  const operational = workerPolicy.isTaskOperational(task, data.projectContext, account);
  const [kind, setKind] = useState("completed");
  const [details, setDetails] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const reports = sentReports(data.conversations);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    setError("");
    if (!details.trim()) {
      setError("Describe what you are reporting.");
      return;
    }
    setSubmitting(true);
    try {
      await apply({ action: "reportTask", values: { taskId: task.id, kind, details: details.trim() } }, "Report sent to your supervisor and main engineer.");
      setDetails("");
    } catch (problem) {
      setError(problem?.message || "Unable to send the report.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>Report progress</h1>
          <p>Tell your supervisor and the project’s main engineer when your work is done or something is blocking it.</p>
        </div>
      </header>
      <Panel title="New report" icon={ClipboardCheck}>
        {!task ? (
          <div className="ws-portal-panel-body"><p className="ad-empty">You have no assigned task to report on.</p></div>
        ) : !operational ? (
          <div className="ws-portal-panel-body">
            <p className="wk-readonly-note">Read-only · {task.displayRef} is Completed or its project is not In progress, so it cannot take new reports.</p>
          </div>
        ) : (
          <form className="ws-portal-panel-body ws-portal-form" onSubmit={handleSubmit}>
            <Facts values={{ Task: `${task.displayRef} · ${task.name}`, Project: `${task.projectRef} · ${task.projectName}`, "Sent to": [task.supervisorName, task.mainEngineerName].filter((n, i, all) => n && n !== "—" && all.indexOf(n) === i).join(" and ") || "—" }} />
            <label>
              What are you reporting?
              <Select name="kind" label="What are you reporting?" required value={kind} onChange={setKind} options={REPORT_KINDS} />
            </label>
            <label>
              Details
              <textarea name="details" rows={4} required maxLength={2000} value={details} onChange={(event) => setDetails(event.target.value)} />
            </label>
            {error && <p className="cl-error" role="alert">{error}</p>}
            <button type="submit" className="wasla-primary ws-portal-fit" disabled={submitting}>
              {submitting ? "Sending…" : "Send report"}
            </button>
          </form>
        )}
      </Panel>
      <Panel title="Reports you have sent" icon={Mail}>
        <DataTable
          headers={["Report", "Sent to", "Sent", "Details"]}
          rowKeys={reports.map((report) => report.id)}
          rows={reports.map((report) => [report.subject, report.to, dateOf(report.date), report.text])}
          empty="You have not sent any reports yet."
        />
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
          <p>Your conversations with administration, your supervisor, the project’s main engineer and your crew. Add a short subject to each message.</p>
        </div>
        <div className="ws-portal-actions-row">
          <button type="button" className="ad-secondary" onClick={() => open("complaintForm")}>
            <MessageSquareWarning size={18} aria-hidden="true" /> Send a complaint
          </button>
          {data.recipients.length > 0 && (
            <button type="button" className="wasla-primary" onClick={() => open("newMessageForm", undefined, true)}>
              <Plus size={18} aria-hidden="true" /> New message
            </button>
          )}
        </div>
      </header>
      <div className="ws-messenger-layout">
        <ContactThreads
          title="Contacts"
          conversations={data.conversations}
          activeId={active}
          onSelect={setSelectedId}
          emptyText={data.recipients.length ? "Start a conversation using the button above." : "No contacts are available yet."}
        />
        <section className="wasla-panel ws-chat-panel" aria-label={thread ? `${thread.contact} · ${thread.title}` : "Conversation"}>
          {thread ? (
            <Conversation thread={thread} key={thread.id} apply={apply} />
          ) : (
            <div className="ws-chat-placeholder" role="status">
              <Mail size={26} aria-hidden="true" />
              <strong>No conversation selected</strong>
              <p>Message administration, your supervisor or your main engineer to start a thread.</p>
            </div>
          )}
        </section>
      </div>
      <Panel title="Your complaints to the Super Admin" icon={MessageSquareWarning}>
        <DataTable
          headers={["Complaint", "Subject", "Submitted", "Status"]}
          rowKeys={(data.complaints ?? []).map((c) => c.id)}
          rows={(data.complaints ?? []).map((c) => [
            <OpenLink onClick={() => open("complaints", c.id)}>{c.displayRef}</OpenLink>,
            c.subject,
            dateOf(c.sentDate),
            <Badge>{c.status}</Badge>,
          ])}
          empty="You have not sent any complaints."
        />
      </Panel>
    </>
  );
}
