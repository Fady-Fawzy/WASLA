// This boundary component renders honest access, status, backend-pending and schema notices.
import { Link } from "react-router";
import { AlertCircle, Clock3, Info, Lock, ServerOff } from "lucide-react";
import "../../styles/dashboardTokens.css";
import "../../styles/dashboardPrimitives.css";
import "./WorkspaceGate.css";

const GATE_COPY = {
  loading: {
    icon: Clock3,
    badge: "Checking access",
    title: "Verifying WASLA account session",
    description: "Waiting for session and role verification before loading operational records.",
  },
  "sign-in-required": {
    icon: Lock,
    badge: "Authentication required",
    title: "Sign in with an Active WASLA account",
    description: "Production workspaces do not fall back to demo records. Sign in with your verified email and password.",
  },
  "pending-account": {
    icon: Clock3,
    badge: "Pending activation",
    title: "Your account is awaiting Administrator activation",
    description: "Accounts in Pending status cannot access operational dashboards until an Administrator sets the account to Active.",
  },
  "inactive-account": {
    icon: Lock,
    badge: "Account inactive",
    title: "This account is deactivated",
    description: "Inactive accounts cannot authenticate or perform dashboard actions. Historical project records remain preserved.",
  },
  "role-restricted": {
    icon: Lock,
    badge: "Access restricted",
    title: "This dashboard belongs to another WASLA role",
    description: "Your authenticated account subtype does not have access to this workspace.",
  },
  "pending-backend": {
    icon: ServerOff,
    badge: "Pending Backend",
    title: "Backend API endpoint not yet available",
    description: "The ASP.NET Core Backend team has not published this endpoint yet. No changes were saved.",
  },
  "unsupported-feature": {
    icon: Info,
    badge: "Schema boundary",
    title: "Feature not supported by current database schema",
    description: "This capability is omitted in production alignment because no table or column backs it in the approved 29-table SQL schema.",
  },
};

export default function WorkspaceGate({
  kind = "sign-in-required",
  title,
  description,
  detail,
  primaryTo = "/",
  primaryLabel = "Return to sign in",
  secondaryAction,
}) {
  const config = GATE_COPY[kind] ?? GATE_COPY["sign-in-required"];
  const Icon = config.icon ?? AlertCircle;

  return (
    <main className="ws-app ws-gate">
      <section className="ad-panel ws-gate-card" aria-live="polite">
        <div className="ws-gate-meta">
          <Icon size={20} aria-hidden="true" />
          <span className="ad-badge">{config.badge}</span>
        </div>
        <h1>{title ?? config.title}</h1>
        <p>{description ?? config.description}</p>
        {detail && <p role="status" className="ws-gate-detail">{detail}</p>}
        <div className="ws-gate-actions">
          {primaryTo && <Link className="ad-primary" to={primaryTo}>{primaryLabel}</Link>}
          {secondaryAction}
        </div>
      </section>
    </main>
  );
}
