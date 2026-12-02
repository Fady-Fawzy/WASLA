// This file renders Worker task inspection details and direct supervisor message composition.
import { useState } from "react";
import Conversation from "../../components/Conversation";
import { Badge, DetailText, Dialog, DrawerSummary, Facts, Select } from "../../components/DashboardUI";
import { FIELD_LIMITS } from "../../services/schema/waslaSchema";
import { formatDate } from "../../utils/dateFormat";
import { workerPolicy } from "./workerState";

const dateOf = (value) => formatDate(value);

function NewMessageForm({ recipients, initialRecipientId, subject, apply, close }) {
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    const fields = new FormData(event.currentTarget);
    const recipientId = Number(fields.get("recipientId"));
    const subject = String(fields.get("subject") ?? "").trim();
    const text = String(fields.get("text") ?? "").trim();
    if (!recipientId || !subject || !text) {
      setError("Choose a supervisor, enter a subject, and write your message.");
      return;
    }
    setSubmitting(true);
    try {
      await apply({ action: "message", values: { recipientId, subject, text } }, "Message recorded.");
      close();
    } catch (problem) {
      setError(problem?.message || "Unable to send message.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog title="Message supervisor or main engineer" close={close}>
      <form className="ad-detail-body ws-portal-form" onSubmit={handleSubmit}>
        <label>
          Recipient
          <Select
            name="recipientId"
            label="Recipient"
            required
            defaultValue={initialRecipientId || recipients[0]?.userId || ""}
            options={recipients.map((person) => ({
              value: person.userId,
              label: `${person.name} · ${person.specialization ?? person.role}`,
            }))}
          />
        </label>
        <label>Subject<input name="subject" defaultValue={subject} required maxLength={FIELD_LIMITS.Msubject} /></label>
        <label>Message<textarea name="text" required rows={4} maxLength={2000} /></label>
        {error && <p className="cl-error" role="alert">{error}</p>}
        <button type="submit" className="ad-primary ws-portal-fit" disabled={submitting}>
          {submitting ? "Sending…" : "Send message"}
        </button>
      </form>
    </Dialog>
  );
}

export default function WorkerDetails({ overlay, data, account, apply, open, close }) {
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  const { kind, id } = overlay;

  if (kind === "newMessageForm") {
    return (
      <NewMessageForm
        recipients={data.recipients}
        initialRecipientId={id ?? (overlay.taskContext ? data.assignedTask?.supervisorEngId : undefined)}
        subject={overlay.taskContext && data.assignedTask ? (data.assignedTask.displayRef + " · " + data.assignedTask.name).slice(0, FIELD_LIMITS.Msubject) : ""}
        apply={apply}
        close={close}
      />
    );
  }

  if (kind === "tasks") {
    const task = data.assignedTask && (id == null || Number(id) === data.assignedTask.id) ? data.assignedTask : null;
    const project = data.projectContext;
    const operational = workerPolicy.isTaskOperational(task, project, account);
    const canStart = workerPolicy.canStartTask(task, project, account);

    return (
      <Dialog drawer title={task ? `${task.displayRef} · ${task.name}` : "Task unavailable"} close={close}>
        <div className="ad-detail-body">
          {!task ? (
            <p className="ad-empty">Only your single currently assigned task is accessible in this workspace.</p>
          ) : (
            <>
              <DrawerSummary
                status={task.taskStatus}
                title={task.name}
                meta={`${task.displayRef} · ${task.projectName}`}
              />
              {feedback && <p className="cl-feedback" role="status">{feedback}</p>}
              {error && <p className="cl-error" role="alert">{error}</p>}
              <Facts
                values={{
                  Task: `${task.displayRef} · ${task.name}`,
                  Project: `${task.projectRef} · ${task.projectName}`,
                  Location: task.projectLocation,
                  "Project status": <Badge>{task.projectStatus}</Badge>,
                  "Task supervisor": task.supervisorName,
                  "Main engineer": task.mainEngineerName,
                  "Assigned on": dateOf(task.assignmentDate),
                  "Start date": dateOf(task.startDate),
                  Deadline: dateOf(task.deadlineDate),
                }}
              />
              <DetailText title="Task description" className="wk-task-notes">{task.description || "No task description provided."}</DetailText>

              {!operational ? (
                <p className="wk-readonly-note">
                  Read-only · {project?.status === "On hold" ? "This project is On hold until reactivated by an administrator." : "Completed or inactive assignments cannot be modified."}
                </p>
              ) : (
                <div className="ws-portal-actions-row">
                  {canStart && (
                    <button
                      type="button"
                      className="ad-primary"
                      disabled={starting}
                      onClick={async () => {
                        if (starting) return;
                        setStarting(true);
                        try {
                          await apply({ action: "startTask", id: task.id }, `Task ${task.displayRef} marked In progress.`);
                          setFeedback("Task started.");
                          setError("");
                        } catch (problem) {
                          setError(problem?.message || "Unable to start task.");
                        } finally {
                          setStarting(false);
                        }
                      }}
                    >
                      {starting ? "Starting…" : "Start task"}
                    </button>
                  )}
                  {data.recipients.length > 0 && (
                    <button type="button" className={canStart ? "ad-secondary" : "ad-primary"} onClick={() => open("newMessageForm", undefined, true)}>
                      Message supervisor
                    </button>
                  )}
                </div>
              )}
              <p className="wk-muted-note">
                Only your assigned Task Supervisor or Main Engineer can mark this task Completed after inspection.
              </p>
            </>
          )}
        </div>
      </Dialog>
    );
  }

  if (kind === "conversations") {
    const thread = data.conversations.find((item) => item.id === id);
    return (
      <Dialog drawer title={thread?.title ?? "Conversation unavailable"} close={close}>
        <div className="ad-detail-body">
          {thread ? <Conversation thread={thread} apply={apply} /> : <p className="ad-empty">Conversation unavailable in your Worker scope.</p>}
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog drawer title="Unavailable" close={close}>
      <div className="ad-detail-body">
        <p className="ad-empty">This section is not available in your Worker workspace.</p>
      </div>
    </Dialog>
  );
}
