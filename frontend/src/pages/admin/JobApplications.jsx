import { DataTable, Panel } from "../../components/DashboardUI";
import { useAuth } from "../../context/AuthContext";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { listJobApplications } from "../../services/domains/jobApplicationService";

export default function JobApplications() {
  const { mode } = useAuth();
  const { data, loading, error, reload } = useAsyncResource(
    (signal) => listJobApplications({ mode, signal }), [mode],
  );
  return (
    <Panel title="Job applications">
      {loading ? <p className="ad-empty" role="status">Loading applications…</p>
        : error ? <div className="ad-empty"><p role="alert">{error.message}</p><button type="button" className="ad-secondary" onClick={reload}>Retry</button></div>
        : <DataTable headers={["Applicant", "Position", "Email", "Phone", "Skills", "Years of experience"]}
            rowKeys={data.map((item) => item.id)}
            rows={data.map((item) => [item.name, item.position, item.email, item.phone || "—", item.skills || "—", item.experience ?? "—"])}
            empty="No job applications received yet." />}
    </Panel>
  );
}
