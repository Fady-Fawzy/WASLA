// This boundary component renders consistent WASLA access, account-status, 403, 404 and service screens.
import { useEffect, useSyncExternalStore } from "react";
import { Link } from "react-router";
import { AlertCircle, Clock3, Compass, Info, Lock, ServerOff, ShieldAlert, TimerOff } from "lucide-react";
import { getTheme, subscribeTheme } from "../../utils/theme";
import logo from "../../assets/wasla-auth-logo.webp";
import logoDark from "../../assets/wasla-auth-logo-dark.webp";
import "../../styles/dashboardTokens.css";
import "../../styles/dashboardPrimitives.css";
import "./WorkspaceGate.css";

const GATE_COPY = {
  loading: {
    icon: Clock3,
    badge: "Checking access",
    title: "Verifying your WASLA session",
    description: "Please wait while we verify your account and workspace permissions.",
    pageTitle: "Checking Access",
  },
  "sign-in-required": {
    icon: Lock,
    badge: "Authentication required",
    title: "Sign in with an active WASLA account",
    description: "Sign in with your verified email and password to access this workspace.",
    pageTitle: "Sign In Required",
  },
  "session-expired": {
    icon: TimerOff,
    badge: "Session expired",
    title: "Your session has expired",
    description: "For your security, you have been signed out due to an expired or invalid session. Sign in again to continue.",
    pageTitle: "Session Expired",
  },
  "pending-account": {
    icon: Clock3,
    badge: "Pending activation",
    title: "Account pending approval",
    description: "Your account is awaiting administrator activation. Operational workspace access becomes available once your account is set to Active.",
    pageTitle: "Account Pending Approval",
  },
  "inactive-account": {
    icon: Lock,
    badge: "Account unavailable",
    title: "This account is currently unavailable",
    description: "This account cannot access WASLA workspaces because it is inactive. Contact WASLA Administration if you need assistance.",
    pageTitle: "Account Unavailable",
  },
  "role-restricted": {
    icon: ShieldAlert,
    badge: "403 · Access Forbidden",
    title: "You don’t have access to this workspace",
    description: "Your account role does not have permission to open this section. Return to your authorized dashboard or sign in with another account.",
    pageTitle: "403 Access Forbidden",
  },
  forbidden: {
    icon: ShieldAlert,
    badge: "403 · Access Forbidden",
    title: "You don’t have access to this workspace",
    description: "Your account role does not have permission to open this section. Return to your authorized dashboard or sign in with another account.",
    pageTitle: "403 Access Forbidden",
  },
  "unknown-role": {
    icon: ShieldAlert,
    badge: "Access unavailable",
    title: "Account role could not be verified",
    description: "Your account is not associated with an authorized WASLA role, so access has been blocked. Contact WASLA Administration for assistance.",
    pageTitle: "Access Unavailable",
  },
  "not-found": {
    icon: Compass,
    badge: "404 · Page Not Found",
    title: "We couldn’t find that page",
    description: "The address you entered does not match an available WASLA page. Return to your workspace or sign in.",
    pageTitle: "404 Page Not Found",
  },
  "pending-backend": {
    icon: ServerOff,
    badge: "Service unavailable",
    title: "This service is not yet available",
    description: "Unable to connect to the required WASLA service right now. No changes were saved.",
    pageTitle: "Service Unavailable",
  },
  error: {
    icon: AlertCircle,
    badge: "Connection error",
    title: "Unable to load this workspace",
    description: "We could not load your workspace data right now. Please try again in a moment.",
    pageTitle: "Unable to Load Workspace",
  },
  "unsupported-feature": {
    icon: Info,
    badge: "Unavailable",
    title: "This section is not available",
    description: "This feature is not available in the current WASLA workspace.",
    pageTitle: "Section Unavailable",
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
  tertiaryAction,
}) {
  const config = GATE_COPY[kind] ?? GATE_COPY["sign-in-required"];
  const Icon = config.icon ?? AlertCircle;
  const theme = useSyncExternalStore(subscribeTheme, getTheme, () => "light");

  useEffect(() => {
    document.title = `${config.pageTitle} · WASLA`;
    return () => {
      document.title = "WASLA";
    };
  }, [config.pageTitle]);

  return (
    <main className="ws-app ws-gate" data-kind={kind}>
      <section
        className="wasla-panel ws-gate-card"
        aria-live="polite"
        aria-busy={kind === "loading" || undefined}
        aria-labelledby="ws-gate-heading"
      >
        <div className="ws-gate-brand">
          <img src={theme === "dark" ? logoDark : logo} alt="WASLA" width="54" height="44" />
          <span>WASLA Platform</span>
        </div>
        <div className="ws-gate-meta">
          <Icon size={20} aria-hidden="true" />
          <span className={`ad-badge ${["forbidden", "role-restricted", "pending-account", "session-expired", "error"].includes(kind) ? "amber" : "gray"}`}>{config.badge}</span>
        </div>
        <h1 id="ws-gate-heading">{title ?? config.title}</h1>
        <p>{description ?? config.description}</p>
        {detail && <p role="status" className="ws-gate-detail">{detail}</p>}
        <div className="ws-gate-actions">
          {primaryTo && <Link className="wasla-primary" to={primaryTo}>{primaryLabel}</Link>}
          {secondaryAction}
          {tertiaryAction}
        </div>
      </section>
    </main>
  );
}
