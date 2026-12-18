// This component enforces role and account-status guards and provides shared 403/404/status pages.
import { Link, useLocation, useNavigate } from "react-router";
import { useAuth } from "../../context/AuthContext";
import {
  buildSignInRedirectUrl,
  isValidRole,
  resolveDashboardLabel,
  resolveHomeRoute,
  resolveRouteAccess,
} from "../../routes/routeAccess";
import { Panel } from "../DashboardUI";
import WorkspaceGate from "./WorkspaceGate";

export function ProtectedRoute({ expectedRole, allowDevUnauthenticated = false, children }) {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const access = resolveRouteAccess({
    mode: auth.mode,
    status: auth.status,
    user: auth.user,
    expectedRole,
    sessionExpired: auth.sessionExpired,
    allowDevUnauthenticated,
  });

  async function handleSignOut() {
    await auth.signOut();
    navigate("/", { replace: true });
  }

  if (access === "allow") return children;
  if (access === "loading") return <WorkspaceGate kind="loading" />;

  const signInUrl = buildSignInRedirectUrl(location.pathname, location.search);
  const signOutButton = auth.user ? (
    <button type="button" className="ad-secondary" onClick={handleSignOut}>
      Sign out
    </button>
  ) : null;

  if (access === "session-unreachable") {
    return (
      <WorkspaceGate
        kind="error"
        title="We couldn’t check your session"
        description="The WASLA service didn’t respond, so your workspace stays closed for now. You may still be signed in: try again in a moment."
        detail={auth.error || undefined}
        primaryTo={null}
        secondaryAction={
          <button type="button" className="wasla-primary" onClick={() => auth.retrySession()}>
            Try again
          </button>
        }
        tertiaryAction={<Link className="ad-secondary" to={signInUrl}>Go to sign in</Link>}
      />
    );
  }

  if (access === "session-expired") {
    return (
      <WorkspaceGate
        kind="session-expired"
        primaryTo={signInUrl}
        primaryLabel="Sign in again"
        detail={auth.error || undefined}
      />
    );
  }

  if (access === "sign-in-required") {
    return (
      <WorkspaceGate
        kind="sign-in-required"
        primaryTo={signInUrl}
        primaryLabel="Sign in to continue"
        detail={auth.error || undefined}
      />
    );
  }

  if (access === "pending-account") {
    return (
      <WorkspaceGate
        kind="pending-account"
        primaryTo="/"
        primaryLabel="Return to sign in"
        secondaryAction={signOutButton}
      />
    );
  }

  if (access === "inactive-account") {
    return (
      <WorkspaceGate
        kind="inactive-account"
        primaryTo="/"
        primaryLabel="Return to sign in"
        secondaryAction={signOutButton}
      />
    );
  }

  if (access === "unknown-role") {
    return (
      <WorkspaceGate
        kind="unknown-role"
        primaryTo="/"
        primaryLabel="Return to sign in"
        secondaryAction={signOutButton}
      />
    );
  }

  // 403 Forbidden: return safely to user's authorized dashboard when known.
  const home = resolveHomeRoute(auth.user);
  const label = isValidRole(auth.user?.role)
    ? `Go to ${resolveDashboardLabel(auth.user.role)}`
    : "Return to sign in";

  return (
    <WorkspaceGate
      kind="forbidden"
      primaryTo={home}
      primaryLabel={label}
      secondaryAction={signOutButton}
    />
  );
}

export function SystemStatusPage({ kind = "not-found" }) {
  const auth = useAuth();
  const navigate = useNavigate();
  const hasActiveDashboard = Boolean(auth.user && auth.user.accStatus === "Active" && isValidRole(auth.user.role));
  const home = resolveHomeRoute(auth.user);
  const homeLabel = hasActiveDashboard ? `Go to ${resolveDashboardLabel(auth.user.role)}` : "Return to sign in";

  async function handleSignOut() {
    await auth.signOut();
    navigate("/", { replace: true });
  }

  const signOutButton = auth.user ? (
    <button type="button" className="ad-secondary" onClick={handleSignOut}>
      Sign out
    </button>
  ) : null;

  if (kind === "not-found") {
    return (
      <WorkspaceGate
        kind="not-found"
        primaryTo={home}
        primaryLabel={homeLabel}
        secondaryAction={hasActiveDashboard ? <Link className="ad-secondary" to="/">Go to sign in</Link> : null}
      />
    );
  }

  if (kind === "forbidden") {
    return (
      <WorkspaceGate
        kind="forbidden"
        primaryTo={home}
        primaryLabel={homeLabel}
        secondaryAction={signOutButton}
      />
    );
  }

  return (
    <WorkspaceGate
      kind={kind}
      primaryTo="/"
      primaryLabel="Return to sign in"
      secondaryAction={signOutButton}
    />
  );
}

export function NestedNotFoundPanel({ homeTo, homeLabel = "Return to overview" }) {
  return (
    <div className="ws-nested-not-found">
      <h1>Page not found</h1>
      <Panel title="404 · Section unavailable">
        <div className="ad-detail-body">
          <p className="ad-empty">
            The requested section could not be found in this workspace. Check the address or return to the overview.
          </p>
          <Link className="wasla-primary ws-nested-action" to={homeTo}>{homeLabel}</Link>
        </div>
      </Panel>
    </div>
  );
}
