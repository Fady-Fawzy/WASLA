// Forms for the admin actions that create or change records: scheduling a site inspection
// (ADM-006), assigning the engineer to a Client's inspection booking, issuing a company material request (ADM-012), issuing or editing a quotation (ADM-004),
// assigning a worker to a task (ENG-005), creating and updating projects (ADM-005, ENG-001), new
// material transfers (ADM-010), recording supplier payments (ADM-014), adding administrator accounts (ADM-018) and sending a complaint to the Super Admin (COMM-004). They all submit through the page's `command`, which
// resolves once the server has saved the record and rejects with the reason it didn't.
import { useState } from "react";
import { Lock, Plus, X } from "lucide-react";
import { Dialog, Select, dismissDialog, reportBlankFields } from "../../components/DashboardUI";
import { StaffPicker, adminEngineer, adminWorker } from "../../components/StaffPicker";
import { day } from "./demoData";
import { isAwardedOffer } from "../../services/schema/offerStatus";
import { validateWarehouseInput } from "../../services/schema/waslaSchema";
import { formatDateTime, localIsoDate } from "../../utils/dateFormat";
import {
  TRANSFER_ENDS,
  inspectionConfirmationFrom,
  inspectionInputFrom,
  materialRequestInputFrom,
  paymentInputFrom,
  projectInputFrom,
  projectPatchFrom,
  quotationInputFrom,
  transferInputFrom,
  workerAssignmentInputFrom,
} from "./apiWorkspace";

/** Shared submit handling: one request at a time, an inline error, and close on success. */
function useSubmit(close) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(save) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await save();
      // The form's own dialog is the top one: it leaves the same way its X would.
      dismissDialog(null, close);
    } catch (problem) {
      setError(problem?.message || "The server could not save this.");
      setBusy(false);
    }
  }
  return { busy, error, run };
}

/** Inspections that still hold a work request: one is booked or under way, so it cannot get another. */
const UNFINISHED_INSPECTION = new Set(["Requested", "Scheduled", "In progress"]);

/**
 * ADM-006: an inspection is for exactly one of two things. Either an existing project, or one work
 * request that has no project yet (Approved, with no project made from its quotation and no booked
 * inspection). The admin picks which first, and only that field is shown and sent.
 */
export function ScheduleInspectionDialog({ db, command, close }) {
  const { busy, error, run } = useSubmit(close);
  const [subject, setSubject] = useState("project");
  const [formError, setFormError] = useState("");
  const projects = db.projects.filter((p) => p.numericId != null);
  const engineers = (db.users ?? []).filter((u) => u.role === "Engineer" && u.accStatus === "Active");
  const booked = new Set((db.inspections ?? []).filter((si) => UNFINISHED_INSPECTION.has(si.status)).flatMap((si) => si.workRequests ?? []));
  const openRequests = (db.workRequests ?? []).filter((wr) => wr.status === "Approved" && !wr.project && !booked.has(wr.ref));
  const forRequest = subject === "workRequest";
  const missing = forRequest
    ? !openRequests.length ? "an Approved work request with no project or booked inspection" : ""
    : !projects.length ? "a project" : "";
  const blocked = missing || (!engineers.length ? "an Active engineer" : "");

  function handleSubmit(event) {
    event.preventDefault();
    setFormError("");
    let input;
    try {
      input = inspectionInputFrom(Object.fromEntries(new FormData(event.currentTarget)));
    } catch (problem) {
      setFormError(problem.message);
      return;
    }
    run(() => command({ action: "scheduleInspection", input }));
  }

  return (
    <Dialog drawer title="Schedule site inspection" close={close}>
      <form className="ad-detail-body ad-form" onSubmit={handleSubmit}>
        <div className="wasla-tabs" role="group" aria-label="Inspection for">
          <button type="button" aria-pressed={!forRequest} onClick={() => setSubject("project")}>Existing project</button>
          <button type="button" aria-pressed={forRequest} onClick={() => setSubject("workRequest")}>Work request, no project yet</button>
        </div>
        <input type="hidden" name="subject" value={subject} />
        {blocked && <p className="ad-empty">Scheduling needs {blocked} first.</p>}
        {forRequest ? (
          <label key="workRequest">
            Work request
            <Select
              name="workRequestId"
              label="Work request"
              required
              options={openRequests.map((wr) => ({ value: wr.id, label: `${wr.ref} · ${wr.title} · ${wr.client}` }))}
            />
          </label>
        ) : (
          <label key="project">
            Project
            <Select
              name="projectId"
              label="Project"
              required
              options={projects.map((p) => ({ value: p.numericId, label: `${p.id} · ${p.name}` }))}
            />
          </label>
        )}
        <StaffPicker kind="engineer" name="condEngineerId" label="Conducting engineer" required people={engineers.map(adminEngineer)} />
        <div className="ad-form-grid">
          <label>
            Inspection date and time
            <input name="when" type="datetime-local" required defaultValue={`${day(1)}T09:00`} />
          </label>
          <label>
            Assignment date
            <input name="assignmentDate" type="date" required defaultValue={day()} />
          </label>
        </div>
        <label>
          Estimated cost (EGP)
          <input name="estimatedCost" type="number" required min="0" step="0.01" inputMode="decimal" />
        </label>
        <label>
          Description
          <textarea name="description" rows={3} required maxLength={2000} />
        </label>
        <label>
          Notes (optional)
          <textarea name="notes" rows={2} maxLength={2000} />
        </label>
        {(formError || error) && <p className="cl-error" role="alert">{formError || error}</p>}
        <div className="ad-actions">
          <button type="button" className="ad-secondary" onClick={(event) => dismissDialog(event, close)}>Cancel</button>
          <button type="submit" className="wasla-primary" disabled={busy || Boolean(blocked)}>
            {busy ? "Scheduling…" : "Schedule inspection"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/**
 * Confirms a Client's Requested booking: the admin picks an Active engineer, the assignment date
 * (today by default, in the admin's own time zone) and the estimated cost, and the inspection becomes
 * Scheduled. A booking is for a work request, so it takes no project. The server checks the engineer and the booking's status again.
 */
export function AssignInspectionEngineerDialog({ db, inspection, command, close }) {
  const { busy, error, run } = useSubmit(close);
  const [formError, setFormError] = useState("");
  const engineers = (db.users ?? []).filter((u) => u.role === "Engineer" && u.accStatus === "Active");
  const requests = inspection.linkedRequests ?? [];

  function handleSubmit(event) {
    event.preventDefault();
    setFormError("");
    let input;
    try {
      input = inspectionConfirmationFrom(Object.fromEntries(new FormData(event.currentTarget)));
    } catch (problem) {
      setFormError(problem.message);
      return;
    }
    run(() => command({ action: "confirmInspection", siId: inspection.numericId, input }));
  }

  return (
    <Dialog drawer title={`Assign engineer · ${inspection.id}`} close={close}>
      <form className="ad-detail-body ad-form" onSubmit={handleSubmit}>
        <dl className="ad-facts">
          <div>
            <dt>Work request</dt>
            <dd>{requests.length ? requests.map((wr) => (wr.title ? `${wr.ref} · ${wr.title}` : wr.ref)).join(", ") : "—"}</dd>
          </div>
          <div>
            <dt>Client</dt>
            <dd>{[...new Set(requests.map((wr) => wr.client).filter(Boolean))].join(", ") || "—"}</dd>
          </div>
          <div>
            <dt>Preferred date</dt>
            <dd>{formatDateTime(inspection.dateTime ?? inspection.date)}</dd>
          </div>
          <div className="ad-fact-text">
            <dt>What to inspect</dt>
            <dd>{inspection.description || "—"}</dd>
          </div>
        </dl>
        {!engineers.length && <p className="ad-empty">Assigning needs an Active engineer first.</p>}
        <StaffPicker kind="engineer" name="condEngineerId" label="Conducting engineer" required people={engineers.map(adminEngineer)} />
        <div className="ad-form-grid">
          <label>
            Assignment date
            <input name="assignmentDate" type="date" required defaultValue={localIsoDate()} />
          </label>
          <label>
            Estimated cost (EGP)
            <input name="estimatedCost" type="number" required min="0" step="0.01" inputMode="decimal" />
          </label>
        </div>
        {(formError || error) && <p className="cl-error" role="alert">{formError || error}</p>}
        <div className="ad-actions">
          <button type="button" className="ad-secondary" onClick={(event) => dismissDialog(event, close)}>Cancel</button>
          <button type="submit" className="wasla-primary" disabled={busy || !engineers.length}>
            {busy ? "Assigning…" : "Assign and schedule"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

let lineKey = 0;
const newLine = (code = "") => ({ key: ++lineKey, code, price: "" });

export function IssueMaterialRequestDialog({ db, command, close }) {
  const { busy, error, run } = useSubmit(close);
  const warehouses = db.warehouses ?? [];
  const materials = db.materials ?? [];
  const [lines, setLines] = useState(() => [newLine(materials[0]?.code)]);
  const [issueDate, setIssueDate] = useState(day());
  const missing = !warehouses.length ? "a warehouse" : !materials.length ? "materials in the catalog" : "";
  // Each material can be requested once, so a line only offers codes the other lines haven't taken.
  const optionsFor = (line) =>
    materials
      .filter((m) => m.code === line.code || !lines.some((other) => other.code === m.code))
      .map((m) => ({ value: m.code, label: `${m.code} · ${m.name}` }));
  const unusedCode = materials.find((m) => !lines.some((line) => line.code === m.code))?.code;

  function update(key, change) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...change } : line)));
  }

  function handleSubmit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    run(() => command({ action: "issueMaterialRequest", input: materialRequestInputFrom(values, lines) }));
  }

  return (
    <Dialog drawer title="Issue material request" close={close}>
      <form className="ad-detail-body ad-form" onSubmit={handleSubmit}>
        {missing && <p className="ad-empty">Issuing a request needs {missing} first.</p>}
        <label>
          Warehouse
          <Select
            name="warehouseId"
            label="Warehouse"
            required
            options={warehouses.map((w) => ({ value: w.id, label: w.displayRef ? `${w.displayRef} · ${w.name}` : w.name }))}
          />
        </label>
        <div className="ad-form-grid">
          <label>
            Issue date
            <input name="issueDate" type="date" required value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
          </label>
          <label>
            Closing date (optional)
            <input name="closingDate" type="date" min={issueDate || undefined} />
          </label>
        </div>
        <fieldset data-summary-skip>
          <legend>Materials and target unit prices</legend>
          {lines.map((line, index) => (
            <div key={line.key} className="ad-form-grid">
              <label>
                Material {index + 1}
                <Select
                  label={`Material ${index + 1}`}
                  required
                  value={line.code}
                  onChange={(code) => update(line.key, { code })}
                  options={optionsFor(line)}
                />
              </label>
              <label>
                Target unit price (EGP)
                <span className="ad-form-line">
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={line.price}
                    onChange={(e) => update(line.key, { price: e.target.value })}
                  />
                  {lines.length > 1 && (
                    <button
                      type="button"
                      className="wasla-link"
                      aria-label={`Remove material ${index + 1}`}
                      onClick={() => setLines((current) => current.filter((l) => l.key !== line.key))}
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  )}
                </span>
              </label>
            </div>
          ))}
          {unusedCode && (
            <button type="button" className="wasla-link" onClick={() => setLines((current) => [...current, newLine(unusedCode)])}>
              <Plus size={16} aria-hidden="true" /> Add material
            </button>
          )}
        </fieldset>
        {error && <p className="cl-error" role="alert">{error}</p>}
        <div className="ad-actions">
          <button type="button" className="ad-secondary" onClick={(event) => dismissDialog(event, close)}>Cancel</button>
          <button type="submit" className="wasla-primary" disabled={busy || Boolean(missing)}>
            {busy ? "Issuing…" : "Issue request"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/**
 * Issues a quotation for an Approved work request, or edits a Pending one (`quotation` given).
 * Requests that already have an Accepted quotation are left out; the server refuses them too.
 */
export function QuotationDialog({ db, command, close, quotation = null }) {
  const { busy, error, run } = useSubmit(close);
  const accepted = new Set(db.quotations.filter((q) => q.status === "Accepted").map((q) => q.requestId));
  const requests = (db.workRequests ?? []).filter((wr) => wr.status === "Approved" && !accepted.has(wr.ref));
  const missing = !quotation && !requests.length ? "an Approved work request without an accepted quotation" : "";

  function handleSubmit(event) {
    event.preventDefault();
    const input = quotationInputFrom(Object.fromEntries(new FormData(event.currentTarget)));
    run(() =>
      quotation
        ? command({ action: "updateQuotation", cqId: quotation.numericId, input })
        : command({ action: "createQuotation", input }),
    );
  }

  return (
    <Dialog drawer title={quotation ? `Edit quotation · ${quotation.id}` : "Issue quotation"} close={close}>
      <form className="ad-detail-body ad-form" onSubmit={handleSubmit}>
        {missing && <p className="ad-empty">Issuing a quotation needs {missing} first.</p>}
        {quotation ? (
          <p>
            {quotation.requestId} · {quotation.name} <small>{quotation.client}</small>
          </p>
        ) : (
          <label>
            Work request
            <Select
              name="workRequestId"
              label="Work request"
              required
              options={requests.map((wr) => ({ value: wr.id, label: `${wr.ref} · ${wr.title}${wr.client ? ` · ${wr.client}` : ""}` }))}
            />
          </label>
        )}
        <div className="ad-form-grid">
          <label>
            Issue date
            <input name="issueDate" type="date" required defaultValue={quotation?.issueDate ?? day()} />
          </label>
          <label>
            Valid until
            <input name="validUntilDate" type="date" required defaultValue={quotation?.end ?? day(30)} />
          </label>
        </div>
        <label>
          Proposed total (EGP)
          <input
            name="proposedTotalAmount"
            type="number"
            required
            min="0"
            step="0.01"
            inputMode="decimal"
            defaultValue={quotation?.budget ?? ""}
          />
        </label>
        <label>
          Summary (optional)
          <textarea name="summary" rows={4} maxLength={10000} defaultValue={quotation?.summary ?? ""} />
        </label>
        {error && <p className="cl-error" role="alert">{error}</p>}
        <div className="ad-actions">
          <button type="button" className="ad-secondary" onClick={(event) => dismissDialog(event, close)}>Cancel</button>
          <button type="submit" className="wasla-primary" disabled={busy || Boolean(missing)}>
            {busy ? "Saving…" : quotation ? "Save changes" : "Issue quotation"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/**
 * Assigns an Active worker to one open task on an In-progress project, or releases them from the
 * task they hold. The server enforces the same rules and answers with the reason if one fails.
 */
export function AssignWorkerDialog({ db, command, close }) {
  const { busy, error, run } = useSubmit(close);
  const workers = (db.users ?? []).filter((u) => u.role === "Worker" && u.accStatus === "Active").map(adminWorker);
  const activeProjects = new Set(db.projects.filter((p) => p.status === "In progress").map((p) => p.id));
  const tasks = (db.tasks ?? []).filter((t) => t.numericId != null && !t.done && activeProjects.has(t.project));
  const [taskChoice, setTaskChoice] = useState(tasks[0] ? String(tasks[0].numericId) : "release");
  // Assigning lists only available workers; releasing lists only workers who hold a task.
  const releasing = taskChoice === "release";
  const listed = workers.filter((w) => w.status === (releasing ? "Assigned" : "Available"));
  const missing = !workers.length
    ? "an Active worker"
    : !listed.length
      ? releasing ? "a worker who is on a task" : "an available worker (every Active worker is on a task or unavailable)"
      : "";

  function handleSubmit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    run(() => command({ action: "assignWorker", workerUserId: Number(values.workerUserId), input: workerAssignmentInputFrom(values) }));
  }

  return (
    <Dialog drawer title="Assign worker" close={close}>
      <form className="ad-detail-body ad-form" onSubmit={handleSubmit}>
        {missing && <p className="ad-empty">Assigning needs {missing} first.</p>}
        <label>
          Task
          <Select
            name="taskId"
            label="Task"
            required
            value={taskChoice}
            onChange={setTaskChoice}
            options={[
              ...tasks.map((t) => ({ value: String(t.numericId), label: `${t.id} · ${t.name} · ${t.project}` })),
              { value: "release", label: "Release a worker from their task" },
            ]}
          />
        </label>
        {/* Keyed so the filters and choice start fresh when the list switches between the two. */}
        <StaffPicker
          key={releasing ? "release" : "assign"}
          kind="worker"
          name="workerUserId"
          label={releasing ? "Worker to release" : "Available worker"}
          required
          people={listed}
        />
        {!releasing && (
          <label>
            Assignment date
            <input name="assignmentDate" type="date" required defaultValue={day()} />
          </label>
        )}
        {error && <p className="cl-error" role="alert">{error}</p>}
        <div className="ad-actions">
          <button type="button" className="ad-secondary" onClick={(event) => dismissDialog(event, close)}>Cancel</button>
          <button type="submit" className="wasla-primary" disabled={busy || Boolean(missing)}>
            {busy ? "Saving…" : "Save assignment"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/**
 * ADM-018: the Super Admin adds a General or Material admin. It starts Active, with the initial
 * password set here, which the Super Admin passes on. Engineers and workers apply through sign-up.
 */
const NEW_ADMIN_TYPES = [
  { value: "General Admin", label: "General Admin · everything except material handling" },
  { value: "Material Admin", label: "Material Admin · materials, procurement and supplier payments" },
];

export function AdminAccountDialog({ command, close }) {
  const { busy, error, run } = useSubmit(close);
  const [title, setTitle] = useState(NEW_ADMIN_TYPES[0].value);

  function handleSubmit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    run(() => command({ action: "createStaff", input: { ...values, title, role: "Administrator" } }));
  }

  return (
    <Dialog drawer title="Add administrator" close={close}>
      <form className="ad-detail-body ad-form" onSubmit={handleSubmit}>
        <p className="wasla-note">
          The account is Active right away; give the new administrator their initial password. Engineers and workers apply
          through sign-up and are activated from Job Applications.
        </p>
        <label>
          Admin type
          <Select label="Admin type" value={title} onChange={setTitle} options={NEW_ADMIN_TYPES} />
        </label>
        <div className="ad-form-grid">
          <label>
            Full name
            <input name="name" required maxLength={150} autoComplete="off" />
          </label>
          <label>
            Phone (optional)
            <input name="phone" type="tel" maxLength={20} autoComplete="off" />
          </label>
        </div>
        <div className="ad-form-grid">
          <label>
            Email address
            <input name="email" type="email" required maxLength={254} autoComplete="off" />
          </label>
          <label>
            Initial password
            <input name="password" type="password" required minLength={10} maxLength={128} autoComplete="new-password" />
          </label>
        </div>
        <label>
          Monthly salary (EGP)
          <input name="salary" type="number" required min="0" step="0.01" inputMode="decimal" />
        </label>
        {error && <p className="cl-error" role="alert">{error}</p>}
        <div className="ad-actions">
          <button type="button" className="ad-secondary" onClick={(event) => dismissDialog(event, close)}>Cancel</button>
          <button type="submit" className="wasla-primary" disabled={busy}>
            {busy ? "Saving…" : "Add administrator"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** ADM-019: the Super Admin adds a warehouse. It starts empty; stock arrives through transfers. */
export function AddWarehouseDialog({ command, close }) {
  const { busy, error, run } = useSubmit(close);
  const [formError, setFormError] = useState("");

  function handleSubmit(event) {
    event.preventDefault();
    setFormError("");
    let input;
    try {
      input = validateWarehouseInput(Object.fromEntries(new FormData(event.currentTarget)));
    } catch (problem) {
      setFormError(problem.message);
      return;
    }
    run(() => command({ action: "createWarehouse", input }));
  }

  return (
    <Dialog drawer title="Add warehouse" close={close}>
      <form className="ad-detail-body ad-form" onSubmit={handleSubmit}>
        <p className="wasla-note">The warehouse starts with no stock. Material reaches it through transfers.</p>
        <label>
          Warehouse name
          <input name="name" required maxLength={150} autoComplete="off" />
        </label>
        <label>
          Address
          <input name="address" required maxLength={500} autoComplete="off" />
        </label>
        <div className="ad-form-grid">
          <label>
            Storage capacity
            <input name="capacity" type="number" required min="0.001" step="0.001" inputMode="decimal" />
          </label>
          <label>
            Phone (optional)
            <input name="phone" type="tel" maxLength={20} autoComplete="off" />
          </label>
        </div>
        {(formError || error) && <p className="cl-error" role="alert">{formError || error}</p>}
        <div className="ad-actions">
          <button type="button" className="ad-secondary" onClick={(event) => dismissDialog(event, close)}>Cancel</button>
          <button type="submit" className="wasla-primary" disabled={busy}>
            {busy ? "Saving…" : "Add warehouse"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

const activeEngineers = (db) => (db.users ?? []).filter((u) => u.role === "Engineer" && u.accStatus === "Active");

/**
 * A value filled in from another record that can't be edited in this form. `display` is what the
 * person reads (e.g. a formatted amount); `value` is what the form submits under `name`.
 */
function LockedField({ label, source, name, value, display = value }) {
  return (
    // A div, not a label, so clicking the caption doesn't focus the field; tabIndex -1 keeps it out of
    // the Tab order. Screen readers still read it through aria-label.
    <div className="ad-locked">
      <span className="ad-locked-head" aria-hidden="true">
        {label}
        <span className="ad-locked-tag"><Lock size={11} strokeWidth={2.25} />{source}</span>
      </span>
      <input readOnly tabIndex={-1} value={display || "—"} aria-label={`${label}, ${source.toLowerCase()}, can't be changed here`} />
      <input type="hidden" name={name} value={value} />
    </div>
  );
}

/**
 * Starts a project from an Accepted quotation that has none yet. It starts In progress at 0%,
 * led by an Active engineer; `quotation` preselects the quotation (from its drawer or row).
 */
export function CreateProjectDialog({ db, command, close, quotation = null }) {
  const { busy, error, run } = useSubmit(close);
  const open = db.quotations.filter((q) => q.status === "Accepted" && !q.project && q.numericId != null);
  const [chosen, setChosen] = useState(String((quotation ?? open[0])?.numericId ?? ""));
  const q = open.find((row) => String(row.numericId) === chosen);
  const [startDate, setStartDate] = useState(day());
  const missing = !open.length ? "an Accepted quotation without a project" : !activeEngineers(db).length ? "an Active engineer" : "";

  function handleSubmit(event) {
    event.preventDefault();
    const input = projectInputFrom(Object.fromEntries(new FormData(event.currentTarget)));
    run(() => command({ action: "createProject", input }));
  }

  return (
    <Dialog drawer title="Create project" close={close}>
      {/* Keyed on the quotation so its name, site and budget refill the fields when it changes. */}
      <form key={chosen} className="ad-detail-body ad-form" onSubmit={handleSubmit}>
        {missing && <p className="ad-empty">Creating a project needs {missing} first.</p>}
        <label>
          Accepted quotation
          <Select
            name="clientQuotationId"
            label="Accepted quotation"
            required
            value={chosen}
            onChange={setChosen}
            options={open.map((row) => ({ value: String(row.numericId), label: `${row.id} · ${row.name} · ${row.client}` }))}
          />
        </label>
        <label>
          Project name
          <input name="name" required maxLength={200} defaultValue={q?.name ?? ""} />
        </label>
        {/* Location and budget come from the accepted quotation and can't be changed here. */}
        <LockedField label="Location" source="From quotation" name="location" value={q?.location === "—" ? "" : q?.location ?? ""} />
        <LockedField
          label="Approved budget (EGP)"
          source="From quotation"
          name="approvedBudget"
          value={q?.budget ?? ""}
          display={q?.budget != null && q.budget !== "" ? Number(q.budget).toLocaleString("en-US", { maximumFractionDigits: 2 }) : ""}
        />
        <div className="ad-form-grid">
          <label>
            Start date
            <input name="startDate" type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </label>
          <label>
            Target date
            <input name="targetDate" type="date" required min={startDate || undefined} defaultValue={day(90)} />
          </label>
        </div>
        <StaffPicker kind="engineer" name="leaderEngId" label="Leading engineer" required people={activeEngineers(db).map(adminEngineer)} />
        <label>
          Leader assignment date
          <input name="assignmentDate" type="date" required defaultValue={day()} />
        </label>
        {error && <p className="cl-error" role="alert">{error}</p>}
        <div className="ad-actions">
          <button type="button" className="ad-secondary" onClick={(event) => dismissDialog(event, close)}>Cancel</button>
          <button type="submit" className="wasla-primary" disabled={busy || Boolean(missing)}>
            {busy ? "Creating…" : "Create project"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export const PROJECT_STATUSES = ["In progress", "On hold", "Completed"];

/** Changes a project's leader, target date or status. Completing it sets the actual end date to today. */
export function UpdateProjectDialog({ db, command, close }) {
  const { busy, error, run } = useSubmit(close);
  const projects = db.projects.filter((p) => p.numericId != null);
  const [chosen, setChosen] = useState(String(projects[0]?.numericId ?? ""));
  const project = projects.find((p) => String(p.numericId) === chosen);
  // A completed project keeps its leader and target date editable, so it stays pickable; only its status is fixed.
  const locked = project?.status === "Completed";

  function handleSubmit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    run(() => command({ action: "updateProject", projectId: project.numericId, input: projectPatchFrom(values, project) }));
  }

  return (
    <Dialog drawer title="Update project" close={close}>
      <form key={chosen} className="ad-detail-body ad-form" onSubmit={handleSubmit}>
        {!project && <p className="ad-empty">There are no projects yet.</p>}
        <label>
          Project
          <Select
            label="Project"
            required
            value={chosen}
            onChange={setChosen}
            options={projects.map((p) => ({ value: String(p.numericId), label: `${p.id} · ${p.name} · ${p.status}` }))}
          />
        </label>
        {/* The current leader stays pinned on top (even if no longer Active), so filtering never changes
            the leader by accident and keeping them is a no-op. */}
        <StaffPicker
          kind="engineer"
          name="leaderEngId"
          label="Leading engineer"
          defaultValue={project?.leaderEngId ?? ""}
          pinned={project?.leaderEngId != null ? [{ value: project.leaderEngId, label: `${project.engineer} (current leader)` }] : []}
          people={activeEngineers(db).map(adminEngineer)}
        />
        <div className="ad-form-grid">
          <label>
            Target date
            <input name="targetDate" type="date" required min={project?.start} defaultValue={project?.end ?? ""} />
          </label>
          <label>
            Status
            {locked ? (
              <input name="status" value="Completed" readOnly aria-describedby="project-status-locked" />
            ) : (
              <Select name="status" label="Status" defaultValue={project?.status} options={PROJECT_STATUSES} />
            )}
          </label>
        </div>
        {locked ? (
          <p className="wasla-note" id="project-status-locked">Completed projects can't change status.</p>
        ) : (
          <p className="wasla-note">Completing a project records today as its actual end date. It needs no open requests, inspections, tasks, transfers or payments.</p>
        )}
        {error && <p className="cl-error" role="alert">{error}</p>}
        <div className="ad-actions">
          <button type="button" className="ad-secondary" onClick={(event) => dismissDialog(event, close)}>Cancel</button>
          <button type="submit" className="wasla-primary" disabled={busy || !project}>
            {busy ? "Saving…" : "Save changes"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

const newTransferLine = (code = "") => ({ key: ++lineKey, code, qty: "" });

/** A new material transfer between a warehouse and a project, or two projects. It starts Pending. */
export function TransferDialog({ db, command, close }) {
  const { busy, error, run } = useSubmit(close);
  const projects = db.projects.filter((p) => p.numericId != null && p.status !== "Completed");
  const warehouses = db.warehouses ?? [];
  const materials = db.materials ?? [];
  const [type, setType] = useState("Warehouse to Project");
  const [lines, setLines] = useState(() => [newTransferLine(materials[0]?.code)]);
  const ends = TRANSFER_ENDS[type];
  const projectOptions = projects.map((p) => ({ value: p.numericId, label: `${p.id} · ${p.name}` }));
  const optionsFor = (line) =>
    materials
      .filter((m) => m.code === line.code || !lines.some((other) => other.code === m.code))
      .map((m) => ({ value: m.code, label: `${m.code} · ${m.name}` }));
  const unusedCode = materials.find((m) => !lines.some((line) => line.code === m.code))?.code;
  const missing = !materials.length
    ? "materials in the catalog"
    : (ends.source || ends.destination) && !projects.length
      ? "an open project"
      : ends.source && ends.destination && projects.length < 2
        ? "two open projects"
        : ends.warehouse && !warehouses.length
          ? "a warehouse"
          : "";

  function update(key, change) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...change } : line)));
  }

  function handleSubmit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    run(() => command({ action: "createTransfer", input: transferInputFrom({ ...values, type }, lines) }));
  }

  return (
    <Dialog drawer title="New material transfer" close={close}>
      <form className="ad-detail-body ad-form" onSubmit={handleSubmit}>
        <label>
          Transfer type
          <Select label="Transfer type" required value={type} onChange={setType} options={Object.keys(TRANSFER_ENDS)} />
        </label>
        {missing && <p className="ad-empty">This transfer needs {missing} first.</p>}
        {ends.source && (
          <label>
            From project
            <Select name="sourceProjectId" label="From project" required options={projectOptions} />
          </label>
        )}
        {ends.warehouse && (
          <label>
            {ends.source ? "To warehouse" : "From warehouse"}
            <Select
              name="involvedWarehouseId"
              label="Warehouse"
              required
              options={warehouses.map((w) => ({ value: w.id, label: w.displayRef ? `${w.displayRef} · ${w.name}` : w.name }))}
            />
          </label>
        )}
        {ends.destination && (
          <label>
            To project
            <Select name="destinationProjectId" label="To project" required options={projectOptions} />
          </label>
        )}
        <fieldset data-summary-skip>
          <legend>Materials and quantities</legend>
          {lines.map((line, index) => (
            <div key={line.key} className="ad-form-grid">
              <label>
                Material {index + 1}
                <Select
                  label={`Material ${index + 1}`}
                  required
                  value={line.code}
                  onChange={(code) => update(line.key, { code })}
                  options={optionsFor(line)}
                />
              </label>
              <label>
                Quantity
                <span className="ad-form-line">
                  <input
                    type="number"
                    required
                    min="0.001"
                    step="0.001"
                    inputMode="decimal"
                    value={line.qty}
                    onChange={(e) => update(line.key, { qty: e.target.value })}
                  />
                  {lines.length > 1 && (
                    <button
                      type="button"
                      className="wasla-link"
                      aria-label={`Remove material ${index + 1}`}
                      onClick={() => setLines((current) => current.filter((l) => l.key !== line.key))}
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  )}
                </span>
              </label>
            </div>
          ))}
          {unusedCode && (
            <button type="button" className="wasla-link" onClick={() => setLines((current) => [...current, newTransferLine(unusedCode)])}>
              <Plus size={16} aria-hidden="true" /> Add material
            </button>
          )}
        </fieldset>
        <p className="wasla-note">The transfer starts Pending. Stock moves only when it is completed.</p>
        {error && <p className="cl-error" role="alert">{error}</p>}
        <div className="ad-actions">
          <button type="button" className="ad-secondary" onClick={(event) => dismissDialog(event, close)}>Cancel</button>
          <button type="submit" className="wasla-primary" disabled={busy || Boolean(missing)}>
            {busy ? "Creating…" : "Create transfer"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/**
 * Records a Pending supplier payment for an awarded supplier offer, i.e. a purchase order: Accepted,
 * Confirmed, Shipped or Delivered (linking a project is optional).
 * The supplier who made the offer verifies or rejects it. Client payments are recorded by clients.
 */
export function PaymentDialog({ db, command, close }) {
  const { busy, error, run } = useSubmit(close);
  // Offer rows are per material line; one choice per accepted offer.
  const offers = [...new Map(db.supplierOffers.filter((o) => isAwardedOffer(o.status) && o.offerId != null).map((o) => [o.offerId, o])).values()];
  const missing = !offers.length ? "an awarded supplier offer" : "";

  function handleSubmit(event) {
    event.preventDefault();
    const input = paymentInputFrom(Object.fromEntries(new FormData(event.currentTarget)));
    run(() => command({ action: "recordPayment", input }));
  }

  return (
    <Dialog drawer title="Record supplier payment" close={close}>
      <form className="ad-detail-body ad-form" onSubmit={handleSubmit}>
        <p className="wasla-note">The supplier who made the offer verifies this payment. Clients record their own payments.</p>
        {missing && <p className="ad-empty">Recording this payment needs {missing} first.</p>}
        <label>
          Supplier offer
          <Select
            name="supplierOfferId"
            label="Supplier offer"
            required
            options={offers.map((o) => ({ value: o.offerId, label: `${o.offerRef ?? o.id} · ${o.supplier} · ${o.requestId}` }))}
          />
        </label>
        <div className="ad-form-grid">
          <label>
            Transaction reference
            <input name="payRef" required maxLength={100} autoComplete="off" />
          </label>
          <label>
            Amount (EGP)
            <input name="amount" type="number" required min="0" step="0.01" inputMode="decimal" />
          </label>
        </div>
        <label>
          Payment date
          <input name="date" type="date" required max={day()} defaultValue={day()} />
        </label>
        <label>
          Validation link (optional)
          <input name="validationLink" type="url" maxLength={2048} placeholder="https://" />
        </label>
        {error && <p className="cl-error" role="alert">{error}</p>}
        <div className="ad-actions">
          <button type="button" className="ad-secondary" onClick={(event) => dismissDialog(event, close)}>Cancel</button>
          <button type="submit" className="wasla-primary" disabled={busy || Boolean(missing)}>
            {busy ? "Saving…" : "Record payment"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** COMM-004: a General or Material Admin sends a complaint to the Super Admin. */
export function ComplaintDialog({ command, close }) {
  const { busy, error, run } = useSubmit(close);

  function handleSubmit(event) {
    event.preventDefault();
    const blank = reportBlankFields(event.currentTarget);
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const subject = String(values.subject ?? "").trim();
    const body = String(values.body ?? "").trim();
    run(async () => {
      if (blank) throw new Error(blank);
      await command({ action: "fileComplaint", subject, body, previewNotice: "Complaint sent to the Super Admin." });
    });
  }

  return (
    <Dialog drawer title="Send a complaint to the Super Admin" close={close}>
      <form className="ad-detail-body ad-form" onSubmit={handleSubmit}>
        <label>
          Subject
          <input name="subject" required maxLength={255} autoComplete="off" />
        </label>
        <label>
          Complaint details
          <textarea name="body" rows={5} required maxLength={2000} />
        </label>
        {error && <p className="cl-error" role="alert">{error}</p>}
        <div className="ad-actions">
          <button type="button" className="ad-secondary" onClick={(event) => dismissDialog(event, close)}>Cancel</button>
          <button type="submit" className="wasla-primary" disabled={busy}>
            {busy ? "Sending…" : "Send complaint"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
