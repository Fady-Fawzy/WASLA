// Forms for the admin actions that create records: scheduling a site inspection (ADM-006) and
// issuing a company material request (ADM-012). Both submit through the page's `command`, which
// resolves once the server has saved the record and rejects with the reason it didn't.
import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Dialog, Select } from "../../components/DashboardUI";
import { day } from "./demoData";
import { inspectionInputFrom, materialRequestInputFrom } from "./apiWorkspace";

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
      close();
    } catch (problem) {
      setError(problem?.message || "The server could not save this.");
      setBusy(false);
    }
  }
  return { busy, error, run };
}

export function ScheduleInspectionDialog({ db, command, close }) {
  const { busy, error, run } = useSubmit(close);
  const projects = db.projects.filter((p) => p.numericId != null);
  const engineers = (db.users ?? []).filter((u) => u.role === "Engineer" && u.accStatus === "Active");
  const missing = !projects.length ? "a project" : !engineers.length ? "an Active engineer" : "";
  const workRequests = db.workRequests ?? [];

  function handleSubmit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const input = inspectionInputFrom(Object.fromEntries(fields), fields.getAll("workRequestIds"));
    run(() => command({ action: "scheduleInspection", input }));
  }

  return (
    <Dialog drawer title="Schedule site inspection" close={close}>
      <form className="ad-detail-body ad-form" onSubmit={handleSubmit}>
        {missing && <p className="ad-empty">Scheduling needs {missing} first.</p>}
        <label>
          Project
          <Select
            name="projectId"
            label="Project"
            required
            options={projects.map((p) => ({ value: p.numericId, label: `${p.id} · ${p.name}` }))}
          />
        </label>
        <label>
          Conducting engineer
          <Select
            name="condEngineerId"
            label="Conducting engineer"
            required
            options={engineers.map((u) => ({ value: u.userId, label: u.specialty ? `${u.name} · ${u.specialty}` : u.name }))}
          />
        </label>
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
        <fieldset data-summary-skip>
          <legend>Linked work requests (optional)</legend>
          {workRequests.length ? (
            <div className="ad-form-checks">
              {workRequests.map((wr) => (
                <label key={wr.id} className="ad-form-check">
                  <input type="checkbox" name="workRequestIds" value={wr.id} />
                  <span>
                    {wr.ref} · {wr.title}
                    <small>{[wr.client, wr.status].filter(Boolean).join(" · ")}</small>
                  </span>
                </label>
              ))}
            </div>
          ) : (
            <p className="ad-empty">No work requests to link.</p>
          )}
        </fieldset>
        {error && <p className="cl-error" role="alert">{error}</p>}
        <div className="ad-actions">
          <button type="button" className="ad-secondary" onClick={close}>Cancel</button>
          <button type="submit" className="ad-primary" disabled={busy || Boolean(missing)}>
            {busy ? "Scheduling…" : "Schedule inspection"}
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
                      className="ad-link"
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
            <button type="button" className="ad-link" onClick={() => setLines((current) => [...current, newLine(unusedCode)])}>
              <Plus size={16} aria-hidden="true" /> Add material
            </button>
          )}
        </fieldset>
        {error && <p className="cl-error" role="alert">{error}</p>}
        <div className="ad-actions">
          <button type="button" className="ad-secondary" onClick={close}>Cancel</button>
          <button type="submit" className="ad-primary" disabled={busy || Boolean(missing)}>
            {busy ? "Issuing…" : "Issue request"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
