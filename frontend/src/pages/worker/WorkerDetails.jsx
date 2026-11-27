// This file renders Worker task details, local attachment previews and submission dialogs.
import { useEffect, useState } from "react";
import Conversation from "../../components/Conversation";
import { Badge, DataTable, Dialog, Facts, OpenLink } from "../../components/DashboardUI";
import { day } from "../admin/demoData";
import { dateText } from "../admin/operations";
import { obstacleCategories, obstacleSeverities } from "./demoData";
import { workerPolicy } from "./workerState";

const dateOf = (value) => (value ? dateText(value) : "—");

function LocalAttachment({ file }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!(file instanceof Blob)) return;
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  if (!file) return <p className="wk-muted-note">No local attachment selected.</p>;
  if (typeof file === "string") return <p>{file} · Demo sample</p>;
  return (
    <div className="wk-local-preview">
      {url && file.type?.startsWith("image/") && <img src={url} alt={`Local preview of ${file.name}`} />}
      <p>{file.name} · Local preview only (not uploaded or permanently stored).</p>
    </div>
  );
}

function Confirmation({ title, close, submit, children }) {
  return (
    <Dialog title={title} close={close}>
      <div className="ad-detail-body">
        <p>{children}</p>
        <div className="ws-portal-actions-row">
          <button type="button" className="ad-secondary" onClick={close}>Go back</button>
          <button type="button" className="ad-primary" onClick={submit}>Confirm</button>
        </div>
      </div>
    </Dialog>
  );
}

const formConfigs = {
  completionRequestForm: {
    title: "Submit task for inspection",
    action: "submitCompletionRequest",
    submit: "Review submission",
    confirm: "Submit completion for supervisor inspection?",
    success: "Completion request submitted for supervisor review. Official task status remains In progress.",
  },
  workUpdateForm: {
    title: "Submit daily work update",
    action: "submitWorkUpdate",
    submit: "Review work update",
    confirm: "Save daily work update in demo?",
    success: "Daily work update recorded in the local demo.",
  },
  obstacleForm: {
    title: "Report site obstacle",
    action: "reportObstacle",
    submit: "Review obstacle report",
    confirm: "Submit obstacle report to supervisor?",
    success: "Site obstacle reported in the local demo.",
  },
};

function RecordForm({ kind, taskId, account, data, apply, close }) {
  const [pending, setPending] = useState(null);
  const [error, setError] = useState("");
  const [previewFile, setPreviewFile] = useState(null);
  const config = formConfigs[kind];
  const operationalTasks = data.tasks.filter((task) =>
    workerPolicy.isTaskOperational(task, data.projectContexts[task.project], account.name),
  );
  const targetTask = taskId ? data.tasks.find((t) => t.id === taskId) : null;

  function submit(command) {
    try {
      apply(command, config.success);
      close();
    } catch (problem) {
      setPending(null);
      setError(problem.message);
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    setError("");
    const fields = new FormData(event.currentTarget);
    const values = Object.fromEntries(fields);
    if (values.attachment && !values.attachment.name) delete values.attachment;
    const command = { action: config.action, id: targetTask?.id, values };
    setPending(command);
  }

  if (kind === "completionRequestForm" && (!targetTask || !workerPolicy.canSubmitCompletion(targetTask, data.projectContexts[targetTask.project], account.name, data.completionRequests))) {
    return (
      <Dialog drawer title={config.title} close={close}>
        <div className="ad-detail-body"><p className="ad-empty">This task is not currently eligible for inspection submission.</p></div>
      </Dialog>
    );
  }

  if ((kind === "workUpdateForm" || kind === "obstacleForm") && !operationalTasks.length) {
    return (
      <Dialog drawer title={config.title} close={close}>
        <div className="ad-detail-body"><p className="ad-empty">No operational tasks on in-progress projects are available.</p></div>
      </Dialog>
    );
  }

  return (
    <Dialog title={config.title} close={close}>
      <form className="ad-detail-body ws-portal-form" onSubmit={handleSubmit}>
        {kind === "completionRequestForm" && targetTask && (
          <>
            <p className="wk-form-note">
              Submitting for inspection creates a separate Pending review request for your Task Supervisor ({targetTask.supervisor}) or Main Engineer. Official task status stays In progress until approved.
            </p>
            <Facts
              values={{
                Task: `${targetTask.id} · ${targetTask.name}`,
                Project: `${data.projectContexts[targetTask.project]?.name ?? targetTask.project} (${targetTask.project})`,
                Supervisor: targetTask.supervisor,
                "Current status": targetTask.status,
              }}
            />
            <label>
              Completion inspection summary
              <textarea name="summary" rows={4} required maxLength={1200} placeholder="Summarize finished work ready for supervisor inspection…" />
            </label>
          </>
        )}

        {kind === "workUpdateForm" && (
          <>
            <p className="wk-form-note">Local demo only: work updates and image previews are kept in memory for this session.</p>
            <label>
              Assigned active task
              <select name="taskId" required defaultValue={targetTask?.id ?? operationalTasks[0]?.id ?? ""}>
                {operationalTasks.map((t) => (
                  <option key={t.id} value={t.id}>{t.id} · {t.name} ({t.project})</option>
                ))}
              </select>
            </label>
            <label>Work date<input name="date" type="date" required defaultValue={day()} /></label>
            <label>Work completed today<textarea name="summary" rows={3} required maxLength={1200} /></label>
            <label>Task progress note (optional)<input name="progressNote" maxLength={600} placeholder="e.g. Completed east grid tying" /></label>
            <label>
              Photo preview (optional, local only)
              <input name="attachment" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" onChange={(e) => setPreviewFile(e.target.files?.[0] ?? null)} />
            </label>
            {previewFile && <LocalAttachment file={previewFile} />}
          </>
        )}

        {kind === "obstacleForm" && (
          <>
            <p className="wk-form-note">Demo only: obstacles are recorded locally. Supervisor notification requires backend integration. Project stock is unchanged.</p>
            <label>
              Assigned active task
              <select name="taskId" required defaultValue={targetTask?.id ?? operationalTasks[0]?.id ?? ""}>
                {operationalTasks.map((t) => (
                  <option key={t.id} value={t.id}>{t.id} · {t.name} ({t.project})</option>
                ))}
              </select>
            </label>
            <div className="ws-portal-form-grid">
              <label>
                Category
                <select name="category" required defaultValue={obstacleCategories[0]}>
                  {obstacleCategories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label>
                Severity
                <select name="severity" required defaultValue="Normal">
                  {obstacleSeverities.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
            </div>
            <label>Date observed<input name="date" type="date" required defaultValue={day()} /></label>
            <label>Obstacle description<textarea name="description" rows={3} required maxLength={1200} /></label>
            <label>
              Site photo preview (optional, local only)
              <input name="attachment" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" onChange={(e) => setPreviewFile(e.target.files?.[0] ?? null)} />
            </label>
            {previewFile && <LocalAttachment file={previewFile} />}
          </>
        )}

        {error && <p className="cl-error" role="alert">{error}</p>}
        <div className="ws-portal-actions-row">
          <button type="submit" className="ad-primary">{config.submit}</button>
        </div>
      </form>
      {pending && (
        <Confirmation title={config.confirm} close={() => setPending(null)} submit={() => submit(pending)}>
          {kind === "completionRequestForm"
            ? "Demo only: review this request in Engineer Tasks & Crew during this session. Official status changes only after approval; no notification is sent to a real supervisor."
            : "This record will be added to your isolated Worker demo session."}
        </Confirmation>
      )}
    </Dialog>
  );
}

function TaskDetail({ task, account, data, apply, open, setFeedback, setError }) {
  const ctx = data.projectContexts[task.project];
  const operational = workerPolicy.isTaskOperational(task, ctx, account.name);
  const canStart = workerPolicy.canStartTask(task, ctx, account.name);
  const canSubmit = workerPolicy.canSubmitCompletion(task, ctx, account.name, data.completionRequests);
  const taskRequests = data.completionRequests.filter((r) => r.taskId === task.id);
  const latestRequest = taskRequests[0];
  const taskUpdates = data.workUpdates.filter((u) => u.taskId === task.id);
  const taskObstacles = data.obstacles.filter((o) => o.taskId === task.id);

  return (
    <>
      <Facts
        values={{
          Task: task.id,
          Project: `${ctx?.name ?? task.project} (${task.project})`,
          "Site location": ctx?.location ?? "—",
          "Project status": ctx?.status ?? "—",
          "Main engineer": ctx?.mainEngineer ?? "—",
          "Assigned supervisor": task.supervisor,
          Priority: task.priority,
          Assigned: dateOf(task.assigned),
          "Due date": dateOf(task.due),
        }}
      />

      <h3>Task notes</h3>
      <p className="wk-task-notes">{task.notes || "No task notes recorded yet."}</p>

      {latestRequest && (
        <div className={latestRequest.status === "Rejected" ? "wk-rejected-note" : "wk-review-pill"}>
          <strong>Completion review: {latestRequest.status}</strong>
          <p>{latestRequest.summary}</p>
          {latestRequest.status === "Pending review" && (
            <small>
              Official task status remains In progress until approved by your Task Supervisor ({task.supervisor}) or Main Engineer.
            </small>
          )}
          {latestRequest.status === "Rejected" && latestRequest.rejectionReason && (
            <small>Supervisor feedback: {latestRequest.rejectionReason}</small>
          )}
        </div>
      )}

      {!operational ? (
        <p className="wk-readonly-note">
          Read-only · {ctx?.status === "On hold" ? "This project is On hold until reactivated by an administrator." : "Completed tasks cannot be modified."}
        </p>
      ) : (
        <div className="ws-portal-actions-row">
          {canStart && (
            <button
              type="button"
              className="ad-primary"
              onClick={() => {
                try {
                  apply({ action: "startTask", id: task.id }, "Task marked In progress.");
                  setFeedback("Task started.");
                  setError("");
                } catch (problem) {
                  setError(problem.message);
                }
              }}
            >
              Start work
            </button>
          )}
          {canSubmit && (
            <button type="button" className="ad-primary" onClick={() => open("completionRequestForm", task.id)}>
              Submit for Inspection
            </button>
          )}
          <button type="button" className="ad-secondary" onClick={() => open("workUpdateForm", task.id)}>
            Submit work update
          </button>
          <button type="button" className="ad-secondary" onClick={() => open("obstacleForm", task.id)}>
            Report obstacle
          </button>
        </div>
      )}

      <h3>Daily work updates ({taskUpdates.length})</h3>
      <DataTable
        headers={["Summary", "Date", "Progress note"]}
        rowKeys={taskUpdates.map(item => item.id)}
        rows={taskUpdates.map((u) => [
          <OpenLink onClick={() => open("workUpdates", u.id)}>{u.summary}</OpenLink>,
          dateOf(u.date),
          u.progressNote || "—",
        ])}
        empty="No work updates logged for this task yet."
      />

      <h3>Reported obstacles ({taskObstacles.length})</h3>
      <DataTable
        headers={["Obstacle", "Category", "Severity", "Status"]}
        rowKeys={taskObstacles.map(item => item.id)}
        rows={taskObstacles.map((o) => [
          <OpenLink onClick={() => open("obstacles", o.id)}>{o.description}</OpenLink>,
          o.category,
          <Badge>{o.severity}</Badge>,
          <Badge>{o.status}</Badge>,
        ])}
        empty="No obstacles reported for this task yet."
      />
    </>
  );
}

export default function WorkerDetails({ overlay, data, account, apply, open, close }) {
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const { kind, id } = overlay;

  if (formConfigs[kind]) {
    return <RecordForm kind={kind} taskId={id} account={account} data={data} apply={apply} close={close} />;
  }

  const lookup = {
    tasks: data.tasks,
    workUpdates: data.workUpdates,
    obstacles: data.obstacles,
    completionRequests: data.completionRequests,
    conversations: data.conversations,
  };
  const record = lookup[kind]?.find((item) => item.id === id);

  return (
    <Dialog drawer title={record?.title ?? record?.name ?? record?.id ?? "Record unavailable"} close={close}>
      <div className="ad-detail-body">
        {!record ? (
          <p className="ad-empty">This record is unavailable in your assigned Worker scope.</p>
        ) : (
          <>
            {record.status && <Badge>{record.status}</Badge>}
            {feedback && <p className="cl-feedback" role="status">{feedback}</p>}
            {error && <p className="cl-error" role="alert">{error}</p>}

            {kind === "tasks" && (
              <TaskDetail task={record} account={account} data={data} apply={apply} open={open} setFeedback={setFeedback} setError={setError} />
            )}
            {kind === "conversations" && <Conversation thread={record} apply={apply} />}

            {kind === "workUpdates" && (
              <>
                <Facts
                  values={{
                    Update: record.id,
                    Task: record.taskId,
                    Project: record.projectId,
                    Date: dateOf(record.date),
                    "Progress note": record.progressNote || "—",
                    Storage: "Local demo session only",
                  }}
                />
                <h3>Work summary</h3>
                <p>{record.summary}</p>
                {record.attachment && <><h3>Attachment preview</h3><LocalAttachment file={record.attachment} /></>}
              </>
            )}

            {kind === "obstacles" && (
              <>
                <Facts
                  values={{
                    Obstacle: record.id,
                    Task: record.taskId,
                    Project: record.projectId,
                    Supervisor: record.supervisor,
                    Category: record.category,
                    Severity: record.severity,
                    Date: dateOf(record.date),
                  }}
                />
                <h3>Description</h3>
                <p>{record.description}</p>
                {record.attachment && <><h3>Attachment preview</h3><LocalAttachment file={record.attachment} /></>}
              </>
            )}

            {kind === "completionRequests" && (
              <Facts
                values={{
                  Request: record.id,
                  Task: record.taskId,
                  Project: record.projectId,
                  "Submitted on": dateOf(record.submittedDate),
                  "Assigned supervisor": record.supervisor,
                  "Review status": record.status,
                  Summary: record.summary,
                  ...(record.rejectionReason ? { "Rejection reason": record.rejectionReason } : {}),
                  ...(record.reviewedBy ? { "Reviewed by": record.reviewedBy, "Decision timestamp": record.reviewedDate } : {}),
                }}
              />
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
