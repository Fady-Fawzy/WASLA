// This file renders Engineer detail drawers and submission forms with confirmation dialogs.
import { useEffect, useState } from "react";
import Conversation from "../../components/Conversation";
import { Badge, DataTable, Dialog, Facts, OpenLink, Progress } from "../../components/DashboardUI";
import { day, materials } from "../admin/demoData";
import { available, dateText, material } from "../admin/operations";
import { workers } from "./demoData";
import { engineerPolicy, stockAllowance, inspectionResults, taskStatuses } from "./engineerState";

const dateOf = (value) => (value ? dateText(value) : "—");

function Attachment({ file }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!(file instanceof File)) return;
    const link = URL.createObjectURL(file);
    setUrl(link);
    return () => URL.revokeObjectURL(link);
  }, [file]);

  if (typeof file === "string") return <p>{file} · Sample attachment</p>;
  return url ? <a className="en-text-link" href={url} download={file.name}>{file.name}</a> : <p>No attachment provided.</p>;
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
  taskForm: { title: "Create site task", action: "createTask", submit: "Review task", confirm: "Confirm new site task", success: "Site task created in the demo." },
  consumptionForm: { title: "Log material consumption", action: "logConsumption", submit: "Record consumption", success: "Material consumption logged in the demo." },
  materialRequestForm: { title: "Submit material request", action: "submitMaterialRequest", submit: "Review request", confirm: "Submit material request for admin review?", success: "Material request submitted for review." },
  surplusForm: { title: "Declare material surplus", action: "declareSurplus", submit: "Review surplus", confirm: "Submit surplus declaration for review?", success: "Material surplus declared for admin review." },
  progressReportForm: { title: "Submit daily progress report", action: "submitProgressReport", submit: "Review report", confirm: "Submit daily progress report?", success: "Daily progress report submitted for admin review. Official completion remains unchanged." },
  inspectionReportForm: { title: "Submit inspection report", action: "submitInspectionReport", submit: "Review inspection report", confirm: "Complete inspection with these findings?", success: "Inspection report recorded." },
  inspectionRescheduleForm: { title: "Propose inspection date adjustment", action: "requestInspectionReschedule", submit: "Submit date proposal", success: "Inspection date adjustment proposed." },
};

function RecordForm({ kind, prefill, record, data, apply, close }) {
  const [pending, setPending] = useState(null);
  const [error, setError] = useState("");
  const config = formConfigs[kind];
  const activeProjects = data.assignedProjects.filter(engineerPolicy.isProjectActive);
  const activeProjectIds = new Set(activeProjects.map((p) => p.id));
  const activeStocks = data.stocks.filter((s) => activeProjectIds.has(s.site) && stockAllowance(data, s) > 0);
  const surplusEligibleStocks = data.stocks.filter((s) => activeProjectIds.has(s.site) && stockAllowance(data, s) > 0);
  const [selectedProject, setSelectedProject] = useState(prefill?.project ?? activeProjects[0]?.id ?? "");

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
    if ((kind === "consumptionForm" || kind === "surplusForm") && values.stockKey) {
      const [project, code] = values.stockKey.split(":");
      values.project = project;
      values.code = code;
      delete values.stockKey;
    }
    if (values.attachment && !values.attachment.name) delete values.attachment;
    const command = { action: config.action, id: record?.id, values };
    if (config.confirm) setPending(command);
    else submit(command);
  }

  return (
    <Dialog title={config.title} close={close}>
      <form className="ad-detail-body ws-portal-form" onSubmit={handleSubmit}>
        {kind === "taskForm" && (
          <>
            <label>
              Active project (Main engineer only)
              <select name="project" required defaultValue={selectedProject}>
                {activeProjects.map((p) => <option key={p.id} value={p.id}>{p.id} · {p.name}</option>)}
              </select>
            </label>
            <label>Task title<input name="name" required maxLength={120} /></label>
            <div className="ws-portal-form-grid">
              <label>
                Assign worker
                <select name="worker" required defaultValue="">
                  <option value="" disabled>Choose a worker</option>
                  {workers.map((w) => <option key={w.name} value={w.name}>{w.name} · {w.specialty}</option>)}
                </select>
              </label>
              <label>Due date<input name="due" type="date" required defaultValue={day(4)} /></label>
            </div>
            <label>
              Priority
              <select name="priority" defaultValue="Normal">
                <option value="Normal">Normal</option>
                <option value="High">High</option>
              </select>
            </label>
            <label>Supervision notes (optional)<textarea name="notes" rows={2} maxLength={600} /></label>
          </>
        )}

        {kind === "consumptionForm" && (
          <>
            <p className="en-form-note">Only active Main Engineer project stock with available balance can be logged.</p>
            <label>
              Project & material
              <select name="stockKey" required defaultValue={prefill?.stockKey ?? (activeStocks[0] ? `${activeStocks[0].site}:${activeStocks[0].code}` : "")}>
                {activeStocks.map((s) => (
                  <option key={`${s.site}:${s.code}`} value={`${s.site}:${s.code}`}>
                    {s.site} · {material(s.code)?.name ?? s.code} (Consumable: {stockAllowance(data, s)} {material(s.code)?.unit ?? ""})
                  </option>
                ))}
              </select>
            </label>
            <label>Quantity consumed<input name="qty" type="number" min="1" step="1" required /></label>
          </>
        )}

        {kind === "materialRequestForm" && (
          <>
            <p className="en-form-note">Submitted requests enter Pending review for administrator approval and do not alter confirmed stock.</p>
            <label>
              Active project (Main engineer only)
              <select name="project" required defaultValue={selectedProject}>
                {activeProjects.map((p) => <option key={p.id} value={p.id}>{p.id} · {p.name}</option>)}
              </select>
            </label>
            <div className="ws-portal-form-grid">
              <label>
                Material
                <select name="code" required defaultValue={materials[0]?.code ?? ""}>
                  {materials.map((m) => <option key={m.code} value={m.code}>{m.name} ({m.code}) · {m.unit}</option>)}
                </select>
              </label>
              <label>Requested quantity<input name="qty" type="number" min="1" step="1" required /></label>
            </div>
            <label>Needed by date<input name="neededBy" type="date" required defaultValue={day(5)} /></label>
            <label>Reason / site need<textarea name="reason" rows={3} required maxLength={600} /></label>
          </>
        )}

        {kind === "surplusForm" && (
          <>
            <p className="en-form-note">Surplus declarations require administrator approval before updating confirmed surplus stock.</p>
            <label>
              Project & material
              <select name="stockKey" required defaultValue={surplusEligibleStocks[0] ? `${surplusEligibleStocks[0].site}:${surplusEligibleStocks[0].code}` : ""}>
                {surplusEligibleStocks.map((s) => (
                  <option key={`${s.site}:${s.code}`} value={`${s.site}:${s.code}`}>
                    {s.site} · {material(s.code)?.name ?? s.code} (Undeclared available: {stockAllowance(data, s)} {material(s.code)?.unit ?? ""})
                  </option>
                ))}
              </select>
            </label>
            <label>Surplus quantity<input name="qty" type="number" min="1" step="1" required /></label>
          </>
        )}

        {kind === "progressReportForm" && (
          <>
            <p className="en-form-note">
              Proposed completion is recorded for administrator review. Official approved project completion stays unchanged until approved.
            </p>
            <label>
              Active project (Main engineer only)
              <select
                name="projectId"
                required
                value={selectedProject}
                onChange={(event) => setSelectedProject(event.target.value)}
              >
                {activeProjects.map((p) => <option key={p.id} value={p.id}>{p.id} · {p.name} (Official: {p.officialCompletion}%)</option>)}
              </select>
            </label>
            <div className="ws-portal-form-grid">
              <label>Report date<input name="date" type="date" required defaultValue={day()} /></label>
              <label>Proposed completion (%)<input name="proposedCompletion" type="number" min="0" max="100" required defaultValue={activeProjects.find((p) => p.id === selectedProject)?.officialCompletion ?? 0} /></label>
            </div>
            <label>Workers on site<input name="crewCount" type="number" min="0" step="1" required defaultValue="1" /></label>
            <label>Work completed today<textarea name="summary" rows={3} required maxLength={1200} /></label>
            <label>Site blockers / safety notes (optional)<textarea name="notes" rows={2} maxLength={600} /></label>
            <label>Supporting photo / file (optional demo attachment)<input name="attachment" type="file" /></label>
          </>
        )}

        {kind === "inspectionReportForm" && record && (
          <>
            <Facts values={{ Inspection: record.id, Project: record.projectId, Location: record.location, Scheduled: dateOf(record.date) }} />
            <label>
              Inspection result
              <select name="result" required defaultValue="">
                <option value="" disabled>Select finding</option>
                {inspectionResults.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
            <label>Technical summary & site notes<textarea name="summary" rows={4} required maxLength={1200} /></label>
          </>
        )}

        {kind === "inspectionRescheduleForm" && record && (
          <>
            <p className="en-form-note">The current inspection date ({dateOf(record.date)}) remains scheduled while your proposal is reviewed.</p>
            <label>Proposed date<input name="requestedDate" type="date" required defaultValue={record.requestedDate ?? record.date} /></label>
          </>
        )}

        {kind === "consumptionForm" && activeStocks.length === 0 && <p role="status">No unprotected stock is available for ordinary consumption.</p>}
        {kind === "surplusForm" && surplusEligibleStocks.length === 0 && <p role="status">No stock is available for another surplus declaration.</p>}
        {error && <p className="cl-error" role="alert">{error}</p>}
        <div className="ws-portal-actions-row">
          <button type="submit" className="ad-primary" disabled={(kind === "consumptionForm" && activeStocks.length === 0) || (kind === "surplusForm" && surplusEligibleStocks.length === 0)}>{config.submit}</button>
        </div>
      </form>
      {pending && (
        <Confirmation title={config.confirm} close={() => setPending(null)} submit={() => submit(pending)}>
          {kind === "progressReportForm"
            ? "This records a proposed completion percentage for administrator review. Official project completion will remain unchanged."
            : "This action will be recorded in your isolated Engineer demo session."}
        </Confirmation>
      )}
    </Dialog>
  );
}

function ProjectDetail({ project, account, data, open }) {
  const [tab, setTab] = useState("Overview");
  const tabs = ["Overview", "Progress", "Tasks & Crew", "Site Stock", "Inspections", "Messages"];
  const canManage = engineerPolicy.canManageProject(project, account.name);
  const projectTasks = data.tasks.filter((t) => t.project === project.id);
  const projectStocks = data.stocks.filter((s) => s.site === project.id);
  const projectInspections = data.inspections.filter((i) => i.projectId === project.id);
  const projectReports = data.progressReports.filter((r) => r.projectId === project.id);
  const projectThreads = data.conversations.filter((c) => c.projectId === project.id);

  return (
    <>
      {!canManage && (
        <p className="en-readonly-note">
          Read-only · {project.status === "On hold" ? "This project is On hold until reactivated by an administrator." : "Completed projects cannot be modified."}
        </p>
      )}
      <div className="ad-tabs en-tabs" role="group" aria-label="Project workspace tabs">
        {tabs.map((label) => (
          <button key={label} type="button" aria-pressed={tab === label} onClick={() => setTab(label)}>{label}</button>
        ))}
      </div>

      {tab === "Overview" && (
        <Facts
          values={{
            Project: project.id,
            Client: project.client,
            Location: project.location,
            "Main engineer": project.engineer,
            Status: project.status,
            "Started on": dateOf(project.start),
            "Target completion": dateOf(project.end),
          }}
        />
      )}

      {tab === "Progress" && (
        <>
          <div className="en-progress-pair">
            <div>
              <small>Official approved completion</small>
              <Progress value={project.officialCompletion} />
            </div>
            {projectReports.find((r) => r.status === "Pending review") && (
              <p className="en-proposed-tag">
                Latest proposed completion: {projectReports.find((r) => r.status === "Pending review").proposedCompletion}% · Pending admin approval
              </p>
            )}
          </div>
          {canManage && (
            <button type="button" className="ad-primary ws-portal-fit" onClick={() => open("progressReportForm", project.id)}>
              Submit daily progress report
            </button>
          )}
          <DataTable
            headers={["Report", "Date", "Proposed", "Status"]}
            rows={projectReports.map((r) => [
              <OpenLink onClick={() => open("reports", r.id)}>{r.summary}</OpenLink>,
              dateOf(r.date),
              `${r.proposedCompletion}%`,
              <Badge>{r.status}</Badge>,
            ])}
            empty="No progress reports submitted for this project."
          />
        </>
      )}

      {tab === "Tasks & Crew" && (
        <>
          {canManage && (
            <button type="button" className="ad-primary ws-portal-fit" onClick={() => open("taskForm", project.id)}>
              Create task
            </button>
          )}
          <DataTable
            headers={["Task", "Worker", "Due", "Status"]}
            rows={projectTasks.map((t) => [
              <OpenLink onClick={() => open("tasks", t.id)}>{t.name}</OpenLink>,
              t.worker,
              dateOf(t.due),
              <Badge>{t.status}</Badge>,
            ])}
            empty="No tasks recorded for this project."
          />
        </>
      )}

      {tab === "Site Stock" && (
        <>
          {canManage && (
            <div className="ws-portal-actions-row">
              <button type="button" className="ad-secondary" onClick={() => open("consumptionForm", project.id)}>Log consumption</button>
              <button type="button" className="ad-primary" onClick={() => open("materialRequestForm", project.id)}>Request materials</button>
              <button type="button" className="ad-secondary" onClick={() => open("surplusForm", project.id)}>Declare surplus</button>
            </div>
          )}
          <DataTable
            headers={["Code", "Allocated", "Consumed", "Reserved", "Available", "Surplus"]}
            rows={projectStocks.map((s) => [s.code, s.allocated, s.consumed, s.reserved, available(s), s.surplus])}
            empty="No site stock allocated."
          />
        </>
      )}

      {tab === "Inspections" && (
        <DataTable
          headers={["Inspection", "Date", "Status"]}
          rows={projectInspections.map((i) => [
            <OpenLink onClick={() => open("inspections", i.id)}>{i.title}</OpenLink>,
            dateOf(i.date),
            <Badge>{i.status}</Badge>,
          ])}
          empty="No site inspections linked to this project."
        />
      )}

      {tab === "Messages" && (
        <DataTable
          headers={["Conversation", "Contact", "Role"]}
          rows={projectThreads.map((c) => [
            <OpenLink onClick={() => open("conversations", c.id)}>{c.title}</OpenLink>,
            c.contact,
            c.role,
          ])}
          empty="No project-linked conversations."
        />
      )}
    </>
  );
}

function TaskDetail({ task, account, data, apply, setFeedback, setError }) {
  const fullProject = data.assignedProjects.find((p) => p.id === task.project);
  const contextProject = fullProject ?? data.taskContextProjects[task.project];
  const isMain = engineerPolicy.isMainEngineer(fullProject, account.name);
  const canUpdate = engineerPolicy.canUpdateTask(task, contextProject, account.name);
  const canReassign = engineerPolicy.canReassignTask(task, fullProject, account.name);

  return (
    <>
      <Facts
        values={{
          Task: task.id,
          Project: `${contextProject?.name ?? task.project} (${task.project})`,
          "Project status": contextProject?.status ?? "—",
          ...(isMain ? {} : { "Main engineer": contextProject?.mainEngineer ?? "—" }),
          "Your scope": task.scopeRole,
          "Assigned worker": task.worker,
          "Due date": dateOf(task.due),
        }}
      />
      {!isMain && (
        <p className="en-readonly-note">
          Task supervisor scope: you can update this task’s status and notes. Project-wide stock, requests, and reporting belong to the Main Engineer.
        </p>
      )}
      {!canUpdate ? (
        <p className="en-readonly-note">
          Read-only · Tasks on {contextProject?.status ?? "inactive"} projects cannot be modified.
        </p>
      ) : (
        <form
          className="ws-portal-form"
          onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            const values = Object.fromEntries(fields);
            try {
              apply({ action: "updateTask", id: task.id, values }, "Task updated in the demo.");
              setFeedback("Task updated.");
              setError("");
            } catch (problem) {
              setError(problem.message);
              setFeedback("");
            }
          }}
        >
          <label>
            Task status
            <select name="status" defaultValue={task.status}>
              {taskStatuses.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          {canReassign && (
            <label>
              Reassign worker
              <select name="worker" defaultValue={task.worker}>
                {workers.map((w) => <option key={w.name} value={w.name}>{w.name} · {w.specialty}</option>)}
              </select>
            </label>
          )}
          <label>
            Task supervision notes
            <textarea name="notes" rows={3} maxLength={600} defaultValue={task.notes} />
          </label>
          <button type="submit" className="ad-primary ws-portal-fit">Save task update</button>
        </form>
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
    if (kind === "inspectionReportForm" || kind === "inspectionRescheduleForm") {
      record = data.inspections.find((i) => i.id === id);
      if (!record) {
        return (
          <Dialog drawer title="Inspection unavailable" close={close}>
            <div className="ad-detail-body"><p className="ad-empty">This inspection is unavailable in your scope.</p></div>
          </Dialog>
        );
      }
    } else if (kind === "consumptionForm" && id?.includes(":")) {
      prefill = { stockKey: id };
    } else if (id) {
      prefill = { project: id };
    }
    return <RecordForm kind={kind} prefill={prefill} record={record} data={data} apply={apply} close={close} />;
  }

  const lookup = {
    projects: data.assignedProjects,
    materials: data.stocks,
    tasks: data.tasks,
    inspections: data.inspections,
    materialRequests: data.materialRequests,
    surplus: data.surplusDeclarations,
    transfers: data.incomingTransfers,
    reports: data.progressReports,
    conversations: data.conversations,
  };
  const record = lookup[kind]?.find((item) => (kind === "materials" ? item.site + ":" + item.code : item.id) === id);

  return (
    <Dialog drawer title={record ? (record.title ?? record.name ?? record.id ?? record.site + " · " + record.code) : "Record unavailable"} close={close}>
      <div className="ad-detail-body">
        {!record ? (
          <p className="ad-empty">This record is unavailable in your assigned Engineer scope.</p>
        ) : (
          <>
            {record.status && <Badge>{record.status}</Badge>}
            {feedback && <p className="cl-feedback" role="status">{feedback}</p>}
            {error && <p className="cl-error" role="alert">{error}</p>}

            {kind === "materials" && <Facts values={{Project: record.site, Material: record.code, Allocated: record.allocated, Consumed: record.consumed, Reserved: record.reserved, Available: available(record), "Confirmed surplus": record.surplus, "Ordinary consumption allowance": stockAllowance(data, record)}} />}
            {kind === "projects" && <ProjectDetail project={record} account={account} data={data} open={open} />}
            {kind === "tasks" && <TaskDetail task={record} account={account} data={data} apply={apply} setFeedback={setFeedback} setError={setError} />}
            {kind === "conversations" && <Conversation thread={record} apply={apply} />}

            {kind === "inspections" && (
              <>
                <Facts
                  values={{
                    Reference: record.id,
                    Project: record.projectId,
                    Location: record.location,
                    "Scheduled date": dateOf(record.date),
                    ...(record.requestedDate ? { "Proposed adjustment": dateOf(record.requestedDate) } : {}),
                    ...(record.result ? { Result: record.result } : {}),
                  }}
                />
                {record.summary && <><h3>Technical summary</h3><p>{record.summary}</p></>}
                {engineerPolicy.canManageInspection(record, account.name, data.assignedProjects.find(p => p.id === record.projectId)) && (
                  <div className="ws-portal-actions-row">
                    <button type="button" className="ad-primary" onClick={() => open("inspectionReportForm", record.id)}>
                      Submit inspection report
                    </button>
                    <button type="button" className="ad-secondary" onClick={() => open("inspectionRescheduleForm", record.id)}>
                      Propose date change
                    </button>
                  </div>
                )}
              </>
            )}

            {kind === "materialRequests" && (
              <Facts
                values={{
                  Request: record.id,
                  Project: record.project,
                  Material: `${material(record.code)?.name ?? record.code} (${record.code})`,
                  Requested: `${record.qty} ${material(record.code)?.unit ?? ""}`,
                  Fulfilled: `${record.fulfilled} ${material(record.code)?.unit ?? ""}`,
                  "Needed by": dateOf(record.neededBy),
                  Reason: record.reason,
                  Approval: "Managed by WASLA administration",
                }}
              />
            )}

            {kind === "surplus" && (
              <Facts
                values={{
                  Reference: record.id,
                  Project: record.project,
                  Material: `${material(record.code)?.name ?? record.code} (${record.code})`,
                  "Declared quantity": `${record.qty} ${material(record.code)?.unit ?? ""}`,
                  Submitted: dateOf(record.date),
                  Approval: "Managed by WASLA administration",
                }}
              />
            )}

            {kind === "transfers" && (
              <Facts
                values={{
                  Transfer: record.id,
                  From: record.from,
                  To: record.to,
                  Material: `${material(record.code)?.name ?? record.code} (${record.code})`,
                  Quantity: `${record.qty} ${material(record.code)?.unit ?? ""}`,
                  "Linked request": record.request,
                  Status: record.status,
                }}
              />
            )}

            {kind === "reports" && (
              <>
                <Facts
                  values={{
                    Report: record.id,
                    Project: record.projectId,
                    Author: record.author,
                    Date: dateOf(record.date),
                    "Proposed completion": `${record.proposedCompletion}%`,
                    "Current official completion": `${data.assignedProjects.find((p) => p.id === record.projectId)?.officialCompletion ?? 0}%`,
                    "Official at submission": record.officialCompletionAtSubmission == null ? "Not recorded" : record.officialCompletionAtSubmission + "%",
                    "Crew on site": record.crewCount,
                    Origin: record.isDemoSample ? "Demo sample" : "Submitted in session",
                  }}
                />
                <h3>Work summary</h3>
                <p>{record.summary}</p>
                {record.notes && <><h3>Notes / blockers</h3><p>{record.notes}</p></>}
                {record.attachment && <><h3>Attachment</h3><Attachment file={record.attachment} /></>}
              </>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
