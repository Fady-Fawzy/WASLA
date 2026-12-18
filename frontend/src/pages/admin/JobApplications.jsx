import { useState } from "react";
import { ContactLink, DataTable, Panel, SkeletonRows } from "../../components/DashboardUI";
import { useAuth } from "../../context/AuthContext";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { deleteApplicant, listAccounts, updateAccountStatus } from "../../services/domains/accountService";
import { dateText } from "./operations";

const APPLICANT_ROLES = new Set(["Worker", "Engineer"]);

/** Job applicants are Pending Worker and Engineer accounts. Activating approves them; rejecting deletes the account. */
export default function JobApplications() {
  const { mode } = useAuth();
  const { data, loading, error, reload } = useAsyncResource(
    async (signal) => (await listAccounts({ status: "Pending", pageSize: 100, mode, signal })).items.filter((a) => APPLICANT_ROLES.has(a.role)),
    [mode],
  );
  const [salaries, setSalaries] = useState({});
  const [confirming, setConfirming] = useState(null);
  const [busy, setBusy] = useState(null);
  const [message, setMessage] = useState(null);

  async function run(userId, label, operation) {
    setBusy(userId);
    setMessage(null);
    try {
      await operation();
      setMessage({ ok: true, text: label });
      setConfirming(null);
      reload();
    } catch (failure) {
      setMessage({ ok: false, text: failure.message });
    } finally {
      setBusy(null);
    }
  }

  function activate(applicant) {
    const raw = salaries[applicant.userId] ?? "";
    if (raw === "" || !(Number(raw) >= 0)) {
      setMessage({ ok: false, text: `Enter a salary of 0 or more for ${applicant.name}.` });
      return;
    }
    run(applicant.userId, `${applicant.name} is now an Active ${applicant.role.toLowerCase()}.`, () =>
      updateAccountStatus(applicant.userId, "Active", { salary: Number(raw), mode }),
    );
  }

  function reject(applicant) {
    run(applicant.userId, `${applicant.name}'s application was rejected and the account deleted.`, () =>
      deleteApplicant(applicant.userId, { mode }),
    );
  }

  function details(applicant) {
    if (applicant.engineer) return `${applicant.engineer.specialization || "—"}, ${applicant.engineer.yearsOfExp} years`;
    return applicant.worker?.skills || "—";
  }

  function actions(applicant) {
    const disabled = busy !== null;
    if (confirming === applicant.userId) {
      return (
        <span className="ad-actions ad-applicant-actions">
          <button type="button" className="ad-danger" disabled={disabled} onClick={() => reject(applicant)}>Delete account</button>
          <button type="button" className="ad-secondary" disabled={disabled} onClick={() => setConfirming(null)}>Keep</button>
        </span>
      );
    }
    return (
      <span className="ad-actions ad-applicant-actions">
        <input
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          aria-label={`Salary for ${applicant.name}`}
          placeholder="Salary"
          value={salaries[applicant.userId] ?? ""}
          onChange={(event) => setSalaries((current) => ({ ...current, [applicant.userId]: event.target.value }))}
        />
        <button type="button" className="wasla-primary" disabled={disabled} onClick={() => activate(applicant)}>Activate</button>
        <button type="button" className="ad-secondary" disabled={disabled} onClick={() => setConfirming(applicant.userId)}>Reject</button>
      </span>
    );
  }

  return (
    <Panel title="Job applications">
      {message && <p role={message.ok ? "status" : "alert"} className={message.ok ? "wasla-note" : "ad-alert"}>{message.text}</p>}
      {loading ? <SkeletonRows label="Loading applications" />
        : error ? <div className="ad-empty"><p role="alert">{error.message}</p><button type="button" className="ad-secondary" onClick={reload}>Retry</button></div>
        : <DataTable headers={["Applicant", "Position", "Email", "Phone", "Skills / experience", "Applied", "Decision"]}
            rowKeys={data.map((a) => a.userId)}
            rows={data.map((a) => [
              a.name,
              a.role,
              <ContactLink kind="email" value={a.email} />,
              <ContactLink kind="phone" value={a.phone || "—"} />,
              details(a),
              dateText(a.createdAt),
              actions(a),
            ])}
            empty="No job applications waiting for review." />}
    </Panel>
  );
}
