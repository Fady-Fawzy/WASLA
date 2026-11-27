// Minimal Engineer review extension. This operates on the shared Worker demo session only.
import { useState } from "react";
import { Link } from "react-router";
import { Badge, DataTable, Panel } from "../../components/DashboardUI";
import { useWorkerDemoSession } from "../worker/WorkerDemoSession";
import { workerCompletionReviews } from "../worker/workerState";

export default function WorkerCompletionReviews({ engineerId }) {
  const { state, execute } = useWorkerDemoSession();
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  if (!state) return null;
  const requests = workerCompletionReviews(state, engineerId);
  function decide(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    try {
      execute(engineerId, { action: fields.get("decision"), id: selected, values: { reason: fields.get("reason") } }, true);
      setSelected(null);
      setError("");
      setNotice("Demo review saved. The Worker task and completion request were updated together.");
    } catch (problem) { setError(problem.message); }
  }
  return <Panel title="Worker completion reviews · Demo only">
    <p>Local session only. Task Supervisors and project Main Engineers can decide requests in their scope. Refresh resets this demo; no backend notification or database storage.</p>
    <Link to="/worker/tasks">Open Worker demo tasks</Link>
    {notice && <p role="status">{notice}</p>}
    <DataTable headers={["Request / task", "Worker", "Summary", "Review", "Official task", "Decision"]}
      rowKeys={requests.map(request => request.id)}
      rows={requests.map(request => [
        <>{request.id}<small>{request.taskId} · {request.projectId}</small></>, request.worker, request.summary,
        <><Badge>{request.status}</Badge>{request.rejectionReason && <small>{request.rejectionReason}</small>}
          {request.reviewedBy && <small>{request.reviewedBy} · {request.reviewedDate}</small>}</>,
        <Badge>{state.tasks.find(task => task.id === request.taskId)?.status}</Badge>,
        request.status === "Pending review" ? <button type="button" className="ad-secondary" onClick={() => { setSelected(request.id); setError(""); }}>Review {request.id}</button> : "Decision recorded",
      ])} empty="No Worker completion requests in your review scope." />
    {selected && requests.some(request => request.id === selected && request.status === "Pending review") &&
      <form className="ws-portal-form" onSubmit={decide}>
        <h3>Review {selected}</h3>
        <label>Decision<select name="decision" defaultValue="approveCompletionRequest">
          <option value="approveCompletionRequest">Approve</option><option value="rejectCompletionRequest">Reject</option>
        </select></label>
        <label>Rejection reason (required when rejecting)<textarea name="reason" maxLength={1200} rows={3} /></label>
        {error && <p role="alert">{error}</p>}
        <div className="ws-portal-actions-row"><button type="submit" className="ad-primary">Confirm demo review</button>
          <button type="button" className="ad-secondary" onClick={() => setSelected(null)}>Cancel</button></div>
      </form>}
  </Panel>;
}
