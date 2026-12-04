import { ContactLink, DataTable, Panel, SkeletonRows } from "../../components/DashboardUI";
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
      {loading ? <SkeletonRows label="Loading applications" />
        : error ? <div className="ad-empty"><p role="alert">{error.message}</p><button type="button" className="ad-secondary" onClick={reload}>Retry</button></div>
        : <DataTable headers={["Applicant", "Position", "Email", "Phone", "Skills", "Years of experience"]}
            rowKeys={data.map((item) => item.id)}
            rows={data.map((item) => [item.name, item.position, <ContactLink kind="email" value={item.email} />, <ContactLink kind="phone" value={item.phone || "—"} />, item.skills || "—", item.experience ?? "—"])}
            empty="No job applications received yet." />}
    </Panel>
  );
}
