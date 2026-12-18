// This file renders schema-aligned Engineer detail drawers and submission forms.
import { useEffect, useId, useRef, useState } from "react";
import Conversation from "../../components/Conversation";
import { Badge, DataTable, DetailText, Dialog, DrawerSummary, DueDate, Facts, OpenLink, Progress, ReviewSummary, Select, TabButton, dismissDialog, readFormSummary, reportBlankFields, useReviewStepFocus } from "../../components/DashboardUI";
import { FIELD_LIMITS } from "../../services/schema/waslaSchema";
import { formatDate } from "../../utils/dateFormat";
import { day } from "../admin/demoData";
import { money } from "../admin/operations";
import { engineerPolicy, pmrPriorities, taskStatuses } from "./engineerState";
import { requestLineStatus } from "./requestLineStatus";
import { deriveDisplayRef } from "../../services/api/mappers.js";
import { StaffPicker } from "../../components/StaffPicker";

// The engineer portal's engineer and worker records, in the staff picker's shapes.
const portalEngineer = (e) => ({ id: e.userId, name: e.name, specialization: e.specialization, years: e.yearsOfExp });
const portalWorker = (w) => ({
  id: w.userId,
  name: w.name,
  skills: w.skills,
  status: w.taskId != null ? "Assigned" : w.availability ? "Available" : "Unavailable",
});

const dateOf = (value) => formatDate(value);
const materialMeta = (materials, code) => (materials ?? []).find((m) => m.code === code);

const formConfigs = {
  taskForm: { title: "Create site task", action: "createTask", submit: "Review task", confirm: "Confirm new site task", success: "Site task created." },
  consumptionForm: { title: "Log material consumption", action: "logConsumption", submit: "Record consumption", success: "Material consumption logged." },
  materialRequestForm: { title: "Submit project material request", action: "submitMaterialRequest", submit: "Review request", confirm: "Submit material request for admin review?", success: "Project material request submitted." },
  inspectionReportForm: { title: "Complete site inspection", action: "completeInspection", submit: "Review inspection update", confirm: "Mark inspection Completed?", success: "Inspection recorded as Completed." },
  projectCompletionForm: { title: "Update official completion %", action: "updateProjectCompletion", submit: "Save completion %", success: "Official completion updated." },
  newMessageForm: { title: "Send direct message", action: "message", submit: "Send message", success: "Direct message sent." },
  workerRequestForm: { title: "Request more workers", action: "requestWorkers", submit: "Review request", confirm: "Send this worker request to administration?", success: "Worker request sent to administration." },
  complaintForm: { title: "Send a complaint to the Super Admin", action: "complaint", submit: "Send complaint", success: "Complaint sent to the Super Admin." },
};

function RecordForm({ kind, prefill, record, data, apply, close }) {
  const [pending, setPending] = useState(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const config = formConfigs[kind];
  // Moving between the form and its review step hides the control that had focus; take focus along.
  const formRef = useRef(null);
  const reviewRef = useRef(null);
  useReviewStepFocus(Boolean(pending), formRef, reviewRef);
  const activeProjects = data.assignedProjects.filter(engineerPolicy.isProjectActive);
  const activeProjectIds = new Set(activeProjects.map((p) => p.id));
  const activeStocks = data.stocks.filter((s) => activeProjectIds.has(s.projectId) && s.remainingQuantity > 0);
  const availableWorkers = (data.workers ?? []).filter((w) => w.accStatus === "Active" && w.availability && w.taskId == null);
  const matchedStock =
    activeStocks.find((s) => `${s.projectId}:${s.materialCode}` === prefill?.stockKey) ??
    activeStocks.find((s) => prefill?.stockKey && `${s.projectId}:` === prefill.stockKey) ??
    activeStocks[0];
  const defaultStockKey = matchedStock ? `${matchedStock.projectId}:${matchedStock.materialCode}` : "";

  const materials = data.materials ?? [];
  const [selectedProject, setSelectedProject] = useState(Number(prefill?.projectId ?? activeProjects[0]?.id ?? 0));
  const [pmrLines, setPmrLines] = useState([{ materialCode: materials[0]?.code ?? "", quantity: "1" }]);
  const linesRef = useRef(null);
  const refocusLines = useRef(false);
  useEffect(() => {
    if (!refocusLines.current) return;
    refocusLines.current = false;
    const list = linesRef.current;
    (list?.querySelector(":scope > .ws-portal-fit") ?? list?.querySelector(".en-pmr-remove, .ws-select-trigger"))?.focus();
  }, [pmrLines.length]);
  const [completionInput, setCompletionInput] = useState(() => String(record?.completionPercent ?? 0));
  const [summary, setSummary] = useState([]);
  // The deadline can't come before the start, and consumption can't exceed what is left on site.
  const [startDate, setStartDate] = useState(day());
  const [stockKey, setStockKey] = useState(defaultStockKey);
  const chosenStock = activeStocks.find((s) => `${s.projectId}:${s.materialCode}` === stockKey);
  const projectName = (id) => data.assignedProjects.find((p) => p.id === id)?.name ?? deriveDisplayRef("PR", id);
  const parsedCompletion = Number(completionInput);
  const completionPct = completionInput.trim() !== "" && Number.isFinite(parsedCompletion)
    ? Math.max(0, Math.min(100, parsedCompletion))
    : 0;

  async function submit(command) {
    if (submitting) return;
    setSubmitting(true);
    try {
      await apply(command, config.success);
      close();
    } catch (problem) {
      setPending(null);
      setError(problem?.message || "Unable to complete action.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    setError("");
    const blank = reportBlankFields(event.currentTarget);
    if (blank) {
      setError(blank);
      return;
    }
    const fields = new FormData(event.currentTarget);
    const values = Object.fromEntries(fields);

    let extra = {};
    if (kind === "consumptionForm" && values.stockKey) {
      const [pid, code] = values.stockKey.split(":");
      const currentStock = activeStocks.find((s) => String(s.projectId) === pid && s.materialCode === code);
      values.projectId = Number(pid);
      values.materialCode = code;
      delete values.stockKey;
      extra = { currentStock };
    }

    if (kind === "materialRequestForm") {
      values.projectId = Number(values.projectId);
      values.items = pmrLines.map((line) => ({
        materialCode: line.materialCode,
        quantity: Number(line.quantity),
      }));
    }

    const command = { action: config.action, id: record?.id, values, ...extra };
    const details = readFormSummary(event.currentTarget);
    if (kind === "materialRequestForm") {
      details.push([
        "Materials",
        pmrLines
          .map((line) => {
            const mat = materialMeta(materials, line.materialCode);
            return `${mat?.name ?? line.materialCode}: ${line.quantity} ${mat?.unitOfMeasure ?? ""}`.trim();
          })
          .join("\n"),
      ]);
    }
    setSummary(details);
    if (config.confirm) setPending(command);
    else submit(command);
  }

  return (
    <Dialog
      compact={Boolean(pending)}
      title={pending ? config.confirm : config.title}
      close={pending ? () => { if (!submitting) setPending(null); } : close}
    >
      <form ref={formRef} className="ad-detail-body ws-portal-form" onSubmit={handleSubmit} hidden={Boolean(pending)}>
        {kind === "taskForm" && (
          <>
            <label>
              Active project (Main engineer only)
              <Select
                name="projectId"
                label="Active project (Main engineer only)"
                required
                value={selectedProject}
                onChange={(val) => setSelectedProject(Number(val))}
                options={activeProjects.map((p) => ({ value: p.id, label: `${p.displayRef} · ${p.name}` }))}
              />
            </label>
            <label>Task title<input name="name" required maxLength={FIELD_LIMITS.PTname} /></label>
            <div className="ws-portal-form-grid en-staff-grid">
              <StaffPicker
                kind="engineer"
                name="supervisorEngId"
                label="Task supervisor"
                required
                defaultValue={data.engineer.userId}
                people={(data.engineers ?? []).map(portalEngineer)}
              />
              <StaffPicker
                kind="worker"
                name="workerUserId"
                label="Initial worker (optional · available only)"
                defaultValue=""
                pinned={[{ value: "", label: "Leave unassigned" }]}
                people={availableWorkers.map(portalWorker)}
              />
            </div>
            <div className="ws-portal-form-grid">
              <label>Start date<input name="startDate" type="date" required defaultValue={day()} onChange={(e) => setStartDate(e.target.value)} /></label>
              <label>Deadline date<input name="deadlineDate" type="date" required defaultValue={day(4)} min={startDate || undefined} /></label>
            </div>
            <label>Task description (optional)<textarea name="description" rows={2} maxLength={600} /></label>
          </>
        )}

        {kind === "consumptionForm" && (
          <>
            <p className="en-form-note">Only active Main Engineer project stock with remaining balance can be consumed.</p>
            <label>
              Project & material
              <Select
                name="stockKey"
                label="Project & material"
                required
                value={stockKey}
                onChange={setStockKey}
                placeholder="No active project stock"
                options={activeStocks.map((s) => ({
                  value: `${s.projectId}:${s.materialCode}`,
                  label: `${projectName(s.projectId)} · ${s.materialName} (Remaining: ${s.remainingQuantity} ${s.unit})`,
                }))}
              />
            </label>
            <label>
              Quantity consumed{chosenStock?.unit ? ` (${chosenStock.unit})` : ""}
              <input name="delta" type="number" inputMode="decimal" min="0.001" step="0.001" max={chosenStock?.remainingQuantity} required />
              {chosenStock && <small className="ws-field-hint">Up to {chosenStock.remainingQuantity} {chosenStock.unit} remaining on site.</small>}
            </label>
          </>
        )}

        {kind === "materialRequestForm" && (
          <>
            <label>
              Active project (Main engineer only)
              <Select
                name="projectId"
                label="Active project (Main engineer only)"
                required
                value={selectedProject}
                onChange={(val) => setSelectedProject(Number(val))}
                options={activeProjects.map((p) => ({ value: p.id, label: `${p.displayRef} · ${p.name}` }))}
              />
            </label>
            <div className="ws-portal-form-grid">
              <label>
                Priority
                <Select
                  name="priority"
                  label="Priority"
                  required
                  defaultValue="Normal"
                  options={pmrPriorities}
                />
              </label>
              <label>Needed by date<input name="neededByDate" type="date" required defaultValue={day(5)} min={day()} /></label>
            </div>
            <div ref={linesRef} className="en-pmr-lines" data-summary-skip>
              <div className="en-pmr-lines-head">
                <small>Material lines</small>
                <small>{pmrLines.length} {pmrLines.length === 1 ? "item" : "items"}</small>
              </div>
              {pmrLines.map((line, idx) => {
                const selectedMat = materialMeta(materials, line.materialCode);
                return (
                  <div key={idx} className="en-pmr-line">
                    <div className="en-pmr-line-top">
                      <strong>Line {idx + 1}</strong>
                      {pmrLines.length > 1 && (
                        <button
                          type="button"
                          className="ad-secondary en-pmr-remove"
                          aria-label={"Remove line " + (idx + 1)}
                          onClick={() => {
                            // The button goes away with its line; focus moves on once the list has re-rendered.
                            refocusLines.current = true;
                            setPmrLines((rows) => rows.filter((_, i) => i !== idx));
                          }}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <div className="en-pmr-line-grid">
                      <label>
                        Material
                        <Select
                          label={`Material line ${idx + 1}`}
                          value={line.materialCode}
                          onChange={(val) => setPmrLines((rows) => rows.map((r, i) => (i === idx ? { ...r, materialCode: val } : r)))}
                          // A material already on another line isn't offered again.
                          options={materials
                            .filter((m) => m.code === line.materialCode || !pmrLines.some((other) => other.materialCode === m.code))
                            .map((m) => ({
                              value: m.code,
                              label: `${m.name} (${m.code}) · ${m.unitOfMeasure}`,
                            }))}
                        />
                      </label>
                      <label>
                        Quantity{selectedMat?.unitOfMeasure ? ` (${selectedMat.unitOfMeasure})` : ""}
                        <input
                          aria-label={`Quantity line ${idx + 1}${selectedMat?.unitOfMeasure ? ` (${selectedMat.unitOfMeasure})` : ""}`}
                          type="number"
                          inputMode="decimal"
                          min="0.001"
                          step="0.001"
                          required
                          value={line.quantity}
                          onChange={(e) => setPmrLines((rows) => rows.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r)))}
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
              {pmrLines.length < materials.length && (
                <button
                  type="button"
                  className="ad-secondary ws-portal-fit"
                  onClick={() => {
                    const unused = materials.find((m) => !pmrLines.some((l) => l.materialCode === m.code));
                    if (unused) setPmrLines((rows) => [...rows, { materialCode: unused.code, quantity: "1" }]);
                  }}
                >
                  Add material line
                </button>
              )}
            </div>
            <label>Notes (optional)<textarea name="notes" rows={2} maxLength={600} /></label>
          </>
        )}

        {kind === "inspectionReportForm" && record && (
          <>
            <Facts values={{ Inspection: record.displayRef, Project: record.projectName ?? (record.projectId == null ? "No project yet" : deriveDisplayRef("PR", record.projectId)), Location: record.location, Scheduled: dateOf(record.date) }} />
            <label>Inspection notes<textarea name="notes" rows={4} maxLength={1200} defaultValue={record.notes ?? ""} /></label>
          </>
        )}

        {kind === "projectCompletionForm" && record && (
          <>
            <Facts values={{ Project: record.displayRef, Name: record.name, Status: record.status }} />
            <div className="en-completion-slider-box">
              <Progress value={completionPct} label={`${record.name} live preview`} instant />
              <input
                type="range"
                className="en-completion-range"
                aria-label="Adjust completion percentage"
                min="0"
                max="100"
                step="0.5"
                value={completionPct}
                onChange={(e) => setCompletionInput(e.target.value)}
              />
              <div className="en-completion-steps" aria-label="Quick completion adjustments">
                {[5, 10].map((step) => (
                  <button
                    key={step}
                    type="button"
                    className="en-completion-step"
                    onClick={() => setCompletionInput(String(Math.min(100, Number((completionPct + step).toFixed(2)))))}
                  >
                    +{step}%
                  </button>
                ))}
                <button
                  type="button"
                  className="en-completion-step"
                  onClick={() => setCompletionInput("100")}
                >
                  100%
                </button>
              </div>
            </div>
            <label>
              Completion percentage (0–100)
              <input
                name="completionPercent"
                type="number"
                inputMode="decimal"
                min="0"
                max="100"
                step="0.01"
                required
                value={completionInput}
                onChange={(e) => setCompletionInput(e.target.value)}
                onBlur={() => {
                  if (completionInput.trim() !== "" && Number.isFinite(Number(completionInput))) {
                    setCompletionInput(String(Math.max(0, Math.min(100, Number(completionInput)))));
                  }
                }}
              />
            </label>
          </>
        )}

        {kind === "workerRequestForm" && record && (
          <>
            <Facts values={{ Task: record.displayRef, Name: record.name, Project: deriveDisplayRef("PR", record.projectId), "Crew now": record.assignedWorkers?.length ? record.assignedWorkers.map((w) => w.name).join(", ") : "Unassigned" }} />
            <p className="en-form-note">Administration reviews the request and assigns available workers; you are told by message.</p>
            <label>Workers needed<input name="count" type="number" inputMode="numeric" min="1" max="50" step="1" required defaultValue="1" /></label>
            <label>Skills needed (optional)<input name="skills" maxLength={1000} /></label>
            <label>Notes (optional)<textarea name="notes" rows={3} maxLength={2000} /></label>
          </>
        )}

        {kind === "complaintForm" && (
          <>
            <label>Subject<input name="subject" required maxLength={FIELD_LIMITS.COMsubject} /></label>
            <label>Complaint details<textarea name="body" rows={4} required maxLength={2000} /></label>
          </>
        )}

        {kind === "newMessageForm" && (
          <>
            <label>
              Recipient
              <Select
                name="recipientId"
                label="Recipient"
                required
                defaultValue={data.recipients[0]?.userId ?? ""}
                options={data.recipients.map((person) => ({
                  value: person.userId,
                  label: `${person.name} · ${person.role}`,
                }))}
              />
            </label>
            <label>Subject<input name="subject" required maxLength={FIELD_LIMITS.Msubject} /></label>
            <label>Message<textarea name="text" rows={4} required maxLength={2000} /></label>
          </>
        )}

        {kind === "consumptionForm" && activeStocks.length === 0 && <p role="status">No active project stock with remaining balance.</p>}
        {kind === "materialRequestForm" && materials.length === 0 && <p role="status">No materials are available in the catalog yet.</p>}
        {error && <p className="cl-error" role="alert">{error}</p>}
        <div className="ws-portal-actions-row">
          <button type="button" className="ad-secondary" disabled={submitting} onClick={(event) => dismissDialog(event, close)}>Cancel</button>
          <button type="submit" className="wasla-primary" disabled={submitting || (kind === "consumptionForm" && activeStocks.length === 0) || (kind === "materialRequestForm" && materials.length === 0)}>
            {submitting ? "Saving…" : config.submit}
          </button>
        </div>
      </form>
      {pending && (
        <div className="ad-detail-body">
          <p ref={reviewRef} tabIndex={-1} className="ws-review-intro">Check these details before saving. Choose Go back to change anything.</p>
          <ReviewSummary items={summary} />
          <div className="ws-portal-actions-row">
            <button type="button" className="ad-secondary" disabled={submitting} onClick={() => setPending(null)}>Go back</button>
            <button type="button" className="wasla-primary" disabled={submitting} onClick={() => submit(pending)}>
              {submitting ? "Saving…" : "Confirm"}
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

function ProjectDetail({ project, account, data, open }) {
  const tabGroupId = useId();
  const [tab, setTab] = useState("Overview");
  const tabs = ["Overview", "Tasks & crew", "Site stock", "Inspections"];
  const canManage = engineerPolicy.canManageProject(project, account.userId);
  const projectTasks = data.tasks.filter((t) => t.projectId === project.id);
  const projectStocks = data.stocks.filter((s) => s.projectId === project.id);
  const projectInspections = data.inspections.filter((i) => i.projectId === project.id);

  return (
    <>
      {!canManage && (
        <p className="en-readonly-note">
          Read-only · {project.status === "On hold" ? "This project is On hold until reactivated by an administrator." : "Completed projects cannot be modified."}
        </p>
      )}
      <div className="wasla-tabs en-tabs" role="group" aria-label="Project sections">
        {tabs.map((label) => (
          <TabButton
            key={label}
            active={tab === label}
            layoutId={`eng-project-detail-${tabGroupId}`}
            variant="pill"
            onClick={() => setTab(label)}
          >
            {label}
          </TabButton>
        ))}
      </div>

      {tab === "Overview" && (
        <>
          <div className="en-progress-pair">
            <small>Official completion</small>
            <Progress value={project.completionPercent} />
          </div>
          <Facts
            values={{
              Project: project.displayRef,
              Client: project.clientName ?? "—",
              Location: project.location,
              "Approved budget": money(project.approvedBudget),
              Status: project.status,
              "Start date": dateOf(project.startDate),
              "Target date": dateOf(project.targetDate),
              "Leader assigned": dateOf(project.assignmentDate),
              ...(project.actualEndDate ? { "Actual end date": dateOf(project.actualEndDate) } : {}),
            }}
          />
          {canManage && (
            <button type="button" className="wasla-primary ws-portal-fit" onClick={() => open("projectCompletionForm", project.id)}>
              Update completion %
            </button>
          )}
        </>
      )}

      {tab === "Tasks & crew" && (
        <>
          {canManage && (
            <button type="button" className="wasla-primary ws-portal-fit" onClick={() => open("taskForm", project.id)}>
              Create task
            </button>
          )}
          <DataTable
            headers={["Task", "Assigned crew", "Deadline", "Status"]}
            rowKeys={projectTasks.map((t) => t.id)}
            rows={projectTasks.map((t) => [
              <OpenLink onClick={() => open("tasks", t.id)}>{t.name}</OpenLink>,
              t.assignedWorkers?.length ? t.assignedWorkers.map((w) => w.name).join(", ") : "Unassigned",
              dateOf(t.deadlineDate),
              <Badge>{t.status}</Badge>,
            ])}
            empty="No tasks recorded for this project."
          />
        </>
      )}

      {tab === "Site stock" && (
        <>
          {canManage && (
            <div className="ws-portal-actions-row">
              <button type="button" className="ad-secondary" onClick={() => open("consumptionForm", `${project.id}:`)}>Log consumption</button>
              <button type="button" className="wasla-primary" onClick={() => open("materialRequestForm", project.id)}>Request materials</button>
            </div>
          )}
          <DataTable
            headers={["Material / Code", "Unit", "Allocated", "Consumed", "Remaining"]}
            rowKeys={projectStocks.map((s) => `${s.projectId}:${s.materialCode}`)}
            rows={projectStocks.map((s) => {
              const mat = materialMeta(data.materials, s.materialCode);
              return [
                <>{s.materialName ?? mat?.name ?? s.materialCode}<small>{s.materialCode}</small></>,
                s.unit || mat?.unitOfMeasure,
                s.allocatedQuantity,
                s.consumedQuantity,
                s.remainingQuantity,
              ];
            })}
            empty="No site stock allocated."
          />
        </>
      )}

      {tab === "Inspections" && (
        <DataTable
          headers={["Inspection", "Date", "Estimated cost", "Status"]}
          rowKeys={projectInspections.map((i) => i.id)}
          rows={projectInspections.map((i) => [
            <OpenLink onClick={() => open("inspections", i.id)}>{i.description}</OpenLink>,
            dateOf(i.date),
            money(i.estimatedCost),
            <Badge>{i.status}</Badge>,
          ])}
          empty="No site inspections linked to this project."
        />
      )}
    </>
  );
}

function TaskDetail({ task, account, data, apply, open, setFeedback, setError }) {
  const [busyAction, setBusyAction] = useState("");
  const fullProject = data.assignedProjects.find((p) => p.id === task.projectId);
  const contextProject = fullProject ?? data.taskContextProjects[task.projectId];
  const isMain = engineerPolicy.isMainEngineer(fullProject, account.userId);
  const canUpdate = engineerPolicy.canUpdateTask(task, contextProject, account.userId);
  const canReassign = engineerPolicy.canReassignWorker(fullProject, account.userId);
  const availableWorkers = (data.workers ?? []).filter((w) => w.accStatus === "Active" && w.availability && w.taskId == null);
  const canRequestWorkers = canUpdate && task.status !== "Completed";

  return (
    <>
      <Facts
        values={{
          Task: task.displayRef,
          Project: `${contextProject?.name ?? deriveDisplayRef("PR", task.projectId)} (${deriveDisplayRef("PR", task.projectId)})`,
          "Project status": contextProject?.status ?? "—",
          "Your scope": task.scopeRole,
          "Start date": dateOf(task.startDate),
          "Deadline date": <DueDate value={task.deadlineDate} done={task.status === "Completed"} />,
          "Assigned crew": task.assignedWorkers?.length ? task.assignedWorkers.map((w) => w.name).join(", ") : "Unassigned",
        }}
      />
      {!isMain && canUpdate && (
        <p className="en-readonly-note">
          Task supervisor scope: you may update task status and description. Worker assignments and project stock belong to the Main Engineer.
        </p>
      )}
      {!canUpdate ? (
        <>
          <DetailText title="Task description">{task.description || "No task description provided."}</DetailText>
          <p className="en-readonly-note">
            Read-only · Tasks on {contextProject?.status ?? "inactive"} projects cannot be modified.
          </p>
        </>
      ) : (
        <>
          <form
            className="ws-portal-form"
            onSubmit={async (event) => {
              event.preventDefault();
              if (busyAction) return;
              const fields = new FormData(event.currentTarget);
              setBusyAction("save");
              try {
                await apply({ action: "updateTask", id: task.id, values: Object.fromEntries(fields) }, "Task updated.");
                setFeedback("Task updated.");
                setError("");
              } catch (problem) {
                setError(problem?.message || "Unable to update task.");
                setFeedback("");
              } finally {
                setBusyAction("");
              }
            }}
          >
            <label>
              Task status
              <Select
                key={task.id + ":" + task.status}
                name="taskStatus"
                label="Task status"
                defaultValue={task.status}
                options={taskStatuses}
              />
            </label>
            <label>
              Description
              <textarea name="description" rows={3} maxLength={600} defaultValue={task.description ?? ""} />
            </label>
            <button type="submit" className="wasla-primary ws-portal-fit" disabled={Boolean(busyAction)}>
              {busyAction === "save" ? "Saving…" : "Save task update"}
            </button>
          </form>

          {canRequestWorkers && (
            <div className="ws-portal-actions-row">
              <button type="button" className="ad-secondary" onClick={() => open("workerRequestForm", task.id)}>
                Request more workers
              </button>
            </div>
          )}

          {canReassign && (
            <div className="en-worker-assign">
              <h3>Single-task worker assignment</h3>
              {(task.assignedWorkers ?? []).map((w) => (
                <div key={w.userId} className="ws-portal-actions-row en-worker-row">
                  <span>{w.name}</span>
                  <button
                    type="button"
                    className="ad-secondary"
                    disabled={Boolean(busyAction)}
                    onClick={async () => {
                      if (busyAction) return;
                      setBusyAction(`release-${w.userId}`);
                      try {
                        await apply({ action: "assignWorkerTask", values: { workerUserId: w.userId, taskId: null } }, `${w.name} released.`);
                        setFeedback(`${w.name} is now Available for assignment.`);
                        setError("");
                      } catch (problem) {
                        setError(problem?.message || "Unable to release worker.");
                      } finally {
                        setBusyAction("");
                      }
                    }}
                  >
                    {busyAction === `release-${w.userId}` ? "Releasing…" : "Release worker"}
                  </button>
                </div>
              ))}
              {availableWorkers.length > 0 && (
                <form
                  className="ws-portal-form en-worker-assign-form"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    if (busyAction) return;
                    const workerUserId = Number(new FormData(event.currentTarget).get("workerUserId"));
                    setBusyAction("assign");
                    try {
                      await apply({ action: "assignWorkerTask", values: { workerUserId, taskId: task.id } }, "Worker assigned to task.");
                      setFeedback("Worker assigned to task.");
                      setError("");
                    } catch (problem) {
                      setError(problem?.message || "Unable to assign worker.");
                    } finally {
                      setBusyAction("");
                    }
                  }}
                >
                  <StaffPicker kind="worker" name="workerUserId" label="Available worker" required people={availableWorkers.map(portalWorker)} />
                  <button type="submit" className="wasla-primary" disabled={Boolean(busyAction)}>
                    {busyAction === "assign" ? "Assigning…" : "Assign worker"}
                  </button>
                </form>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}

export default function EngineerDetails({ overlay, data, account, apply, open, close }) {
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const { kind, id } = overlay;

  if (formConfigs[kind]) {
    let record = null;
    let prefill = {};
    if (kind === "inspectionReportForm") {
      record = data.inspections.find((i) => i.id === Number(id));
      if (!record) {
        return (
          <Dialog drawer title="Inspection unavailable" close={close}>
            <div className="ad-detail-body"><p className="ad-empty">This inspection is unavailable in your scope.</p></div>
          </Dialog>
        );
      }
    } else if (kind === "workerRequestForm") {
      record = data.tasks.find((t) => t.id === Number(id));
      if (!record) {
        return (
          <Dialog drawer title="Task unavailable" close={close}>
            <div className="ad-detail-body"><p className="ad-empty">This task is unavailable in your scope.</p></div>
          </Dialog>
        );
      }
    } else if (kind === "projectCompletionForm") {
      record = data.assignedProjects.find((p) => p.id === Number(id));
      if (!record) {
        return (
          <Dialog drawer title="Project unavailable" close={close}>
            <div className="ad-detail-body"><p className="ad-empty">This project is unavailable in your scope.</p></div>
          </Dialog>
        );
      }
    } else if (kind === "consumptionForm" && typeof id === "string" && id.includes(":")) {
      prefill = { stockKey: id };
    } else if (id) {
      prefill = { projectId: id };
    }
    return <RecordForm kind={kind} prefill={prefill} record={record} data={data} apply={apply} close={close} />;
  }

  const lookup = {
    projects: data.assignedProjects,
    tasks: data.tasks,
    inspections: data.inspections,
    materialRequests: data.materialRequests,
    conversations: data.conversations,
    complaints: data.complaints ?? [],
  };
  const record = lookup[kind]?.find((item) => item.id === id);

  const recordTitle = record ? (record.title ?? record.name ?? record.subject ?? record.description ?? record.displayRef) : "Record unavailable";
  const recordMeta = record
    ? kind === "projects"
      ? `${record.displayRef} · ${record.location}`
      : kind === "tasks"
        ? `${record.displayRef} · Due ${dateOf(record.deadlineDate)}`
        : kind === "inspections"
          ? `${record.displayRef} · ${record.location}`
          : kind === "materialRequests"
            ? `${record.displayRef} · Needed ${dateOf(record.neededByDate)}`
            : kind === "complaints"
              ? `${record.displayRef} · ${dateOf(record.sentDate)}`
              : record.displayRef
    : null;

  return (
    <Dialog drawer title={recordTitle} close={close}>
      <div className="ad-detail-body">
        {!record ? (
          <p className="ad-empty">This record is unavailable in your assigned Engineer scope.</p>
        ) : (
          <>
            {kind !== "conversations" && (
              <DrawerSummary
                status={record.status}
                extraBadges={record.priority === "High" && <Badge>{record.priority}</Badge>}
                title={recordTitle}
                meta={recordMeta}
              />
            )}
            {feedback && <p className="cl-feedback" role="status">{feedback}</p>}
            {error && <p className="cl-error" role="alert">{error}</p>}

            {kind === "projects" && <ProjectDetail project={record} account={account} data={data} open={open} />}
            {kind === "tasks" && <TaskDetail task={record} account={account} data={data} apply={apply} open={open} setFeedback={setFeedback} setError={setError} />}
            {kind === "conversations" && <Conversation thread={record} apply={apply} />}
            {kind === "complaints" && <DetailText title="Complaint details">{record.body}</DetailText>}

            {kind === "inspections" && (
              <>
                <Facts
                  values={{
                    Reference: record.displayRef,
                    Project: record.projectName ?? (record.projectId == null ? "No project yet" : deriveDisplayRef("PR", record.projectId)),
                    Location: record.location,
                    "Inspecting engineer": record.conductorName ?? record.condEngineerName ?? "—",
                    "Scheduled date": dateOf(record.date),
                    "Assigned on": dateOf(record.assignmentDate),
                    "Estimated cost": money(record.estimatedCost),
                  }}
                />
                <DetailText title="Description">{record.description}</DetailText>
                {data.assignedProjects.some(project => project.id === record.projectId) &&
                  <OpenLink onClick={() => open("projects", record.projectId)}>Open project and site details</OpenLink>}
                {record.notes && <DetailText title="Technical notes">{record.notes}</DetailText>}
                {/* The inspecting engineer often does not lead the project, so look it up among every project they can see. */}
                {engineerPolicy.canCompleteInspection(record, account.userId, data.assignedProjects.find((p) => p.id === record.projectId) ?? data.taskContextProjects?.[record.projectId]) && (
                  <div className="ws-portal-actions-row">
                    <button type="button" className="wasla-primary" onClick={() => open("inspectionReportForm", record.id)}>
                      Complete inspection
                    </button>
                  </div>
                )}
                {/* A project leader sees inspections on their project, but only the inspecting engineer completes one. */}
                {record.condEngineerId !== account.userId && ["Scheduled", "In progress"].includes(record.status) && (
                  <p className="wasla-note">
                    Only {record.conductorName ?? record.condEngineerName ?? "the inspecting engineer"}, the inspecting engineer, can complete this inspection.
                  </p>
                )}
              </>
            )}

            {kind === "materialRequests" && (
              <>
                <Facts
                  textKeys={["Notes"]}
                  values={{
                    Request: record.displayRef,
                    Project: deriveDisplayRef("PR", record.projectId),
                    Priority: record.priority,
                    Submitted: dateOf(record.date),
                    "Needed by": dateOf(record.neededByDate),
                    Notes: record.notes ?? "—",
                  }}
                />
                <DataTable
                  headers={["Material", "Code", "Quantity", "Covered", "Delivered", "Status"]}
                  rowKeys={record.items.map((l) => l.materialCode)}
                  rows={record.items.map((l) => {
                    const unit = materialMeta(data.materials, l.materialCode)?.unitOfMeasure ?? "";
                    return [
                      materialMeta(data.materials, l.materialCode)?.name ?? l.materialCode,
                      l.materialCode,
                      `${l.quantity} ${unit}`,
                      `${l.coveredQuantity ?? 0} ${unit}`,
                      `${l.deliveredQuantity ?? 0} ${unit}`,
                      <>
                        <Badge>{requestLineStatus(l, record.status)}</Badge>
                        {l.shortageQuantity > 0 && record.status !== "Rejected" && <small>Short by {l.shortageQuantity} {unit}</small>}
                      </>,
                    ];
                  })}
                />
                <p className="wasla-note">
                  The administration lines up stock for each material. A line reads In transit once its stock is on the way and Delivered once it reaches your site.
                </p>
              </>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
