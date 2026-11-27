// This page connects schema-aligned Worker routes, auth/API gating, navigation and state.
import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import {
  Activity, ChevronDown, ChevronRight, ChevronsLeft, LayoutDashboard, ListChecks,
  Mail, Menu, Search, Settings, UserRound, X,
} from "lucide-react";
import logo from "../../assets/wasla-auth-logo.webp";
import PhoneNavigation from "../../components/PhoneNavigation";
import WorkspaceGate from "../../components/common/WorkspaceGate";
import { Dialog, OpenLink, Panel } from "../../components/DashboardUI";
import { useAuth } from "../../context/AuthContext";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { dateText } from "../admin/operations";
import { ENABLE_DEMO_WORKER_SWITCHER } from "../../services/demoConfig";
import { messageService, taskService } from "../../services/domains/index";
import { createDemoWorkspace, executeDemoCommand, viewWorkerWorkspace } from "../../services/demoWorkspace";
import { workerAccounts } from "./demoData";
import { Account, Messages, Overview, Tasks, UnsupportedUpdatesNotice } from "./WorkerSections";
import WorkerDetails from "./WorkerDetails";
import "../../styles/dashboardTokens.css";
import "../../styles/dashboardPrimitives.css";
import "../../styles/portalShell.css";
import "./worker.css";

const navigation = [
  ["Main", [["overview", "Overview", "", LayoutDashboard]]],
  ["My Work", [["tasks", "My Assigned Task", "/tasks", ListChecks]]],
  ["Communication", [["messages", "Messages", "/messages", Mail]]],
  ["Account", [
    ["profile", "My Profile", "/profile", UserRound],
    ["settings", "Settings", "/settings", Settings],
  ]],
];

const destinations = navigation.flatMap(([, items]) => items);
const pathFor = (section) => "/worker" + (destinations.find(([id]) => id === section)?.[2] ?? "");

function Navigation({ close, collapsed, toggle }) {
  return (
    <div className="ws-portal-nav-wrap">
      <div className="ws-portal-brand">
        <Link to="/worker" onClick={close} aria-label="WASLA worker overview">
          <img src={logo} alt="" width={66} height={48} />
          <span>Worker Portal</span>
        </Link>
        {close && <button type="button" className="ad-icon" onClick={close} aria-label="Close navigation"><X size={20} /></button>}
      </div>
      <nav aria-label="Worker navigation">
        {navigation.map(([group, links]) => (
          <div key={group} className="ws-portal-nav-group">
            <span>{group}</span>
            {links.map(([section, label, , Icon]) => (
              <NavLink key={section} to={pathFor(section)} end onClick={close} title={collapsed ? label : undefined}>
                <Icon size={18} aria-hidden="true" /><span>{label}</span>
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      {toggle && (
        <button
          type="button"
          className="ws-portal-collapse"
          onClick={toggle}
          aria-expanded={!collapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          <ChevronsLeft size={18} aria-hidden="true" /><span>Collapse sidebar</span>
        </button>
      )}
    </div>
  );
}

function WorkspaceSearch({ data, open, close }) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const rows = [
    ...(data.assignedTask ? [{ kind: "tasks", record: data.assignedTask, label: `${data.assignedTask.name} · ${data.assignedTask.displayRef}` }] : []),
    ...data.conversations.map((record) => ({ kind: "conversations", record, label: `${record.title} · ${record.contact}` })),
  ];
  const matches = term ? rows.filter(({ record, label }) => `${record.id} ${label}`.toLowerCase().includes(term)).slice(0, 10) : [];

  return (
    <Dialog title="Search worker workspace" close={close}>
      <div className="ad-detail-body ws-portal-search-dialog">
        <label htmlFor="wk-workspace-search">Search your assigned task and messages</label>
        <input
          id="wk-workspace-search"
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search assigned task or messages…"
        />
        {term && (matches.length > 0 ? (
          <ul className="ws-portal-activity">
            {matches.map(({ kind, record, label }) => (
              <li key={kind + "-" + record.id}>
                <OpenLink onClick={() => open(kind, record.id)}>{label}</OpenLink>
              </li>
            ))}
          </ul>
        ) : <p role="status">No matching records in your assigned workspace.</p>)}
      </div>
    </Dialog>
  );
}

export default function WorkerPage() {
  const auth = useAuth();

  if (auth.mode === "api") {
    if (auth.status === "loading") return <WorkspaceGate kind="loading" />;
    if (auth.status !== "authenticated" || !auth.user) return <WorkspaceGate kind="sign-in-required" detail={auth.error || undefined} />;
    if (auth.user.accStatus === "Pending") return <WorkspaceGate kind="pending-account" />;
    if (auth.user.accStatus === "Inactive") return <WorkspaceGate kind="inactive-account" />;
    if (auth.user.role !== "Worker") return <WorkspaceGate kind="role-restricted" />;
    return <WorkerApiShell auth={auth} />;
  }

  if (auth.user?.accStatus === "Pending") return <WorkspaceGate kind="pending-account" />;
  if (auth.user?.accStatus === "Inactive") return <WorkspaceGate kind="inactive-account" />;
  if (!ENABLE_DEMO_WORKER_SWITCHER && auth.user?.role !== "Worker") {
    return <WorkspaceGate kind="sign-in-required" />;
  }
  return <WorkerPreviewShell auth={auth} />;
}

function WorkerApiShell({ auth }) {
  const resource = useAsyncResource(async (signal) => {
    const [assignment, threads] = await Promise.all([
      taskService.getWorkerAssignment(auth.user.userId, { mode: "api", signal }),
      messageService.listThreadsForUser(auth.user.userId, { mode: "api", signal }),
    ]);
    const assignedTask = assignment.assignedTask
      ? {
          ...assignment.assignedTask,
          status: assignment.assignedTask.taskStatus,
          assignmentDate: assignment.worker?.worker?.assignmentDate ?? null,
          supervisorName: assignment.supervisor?.name ?? "—",
          mainEngineerName: assignment.mainEngineer?.name ?? "—",
          projectName: assignment.project?.name ?? `PR-${assignment.assignedTask.projectId}`,
          projectRef: assignment.project?.displayRef ?? `PR-${assignment.assignedTask.projectId}`,
          projectLocation: assignment.project?.location ?? "—",
          projectStatus: assignment.project?.status ?? "—",
        }
      : null;
    const recipients = [];
    if (assignment.supervisor) recipients.push(assignment.supervisor);
    if (assignment.mainEngineer && assignment.mainEngineer.userId !== assignment.supervisor?.userId) {
      recipients.push(assignment.mainEngineer);
    }
    return {
      worker: {
        ...auth.user,
        id: auth.user.userId,
        salary: auth.user.worker?.salary ?? 0,
        skills: auth.user.worker?.skills ?? "—",
        availability: Boolean(auth.user.worker?.availability),
        taskId: auth.user.worker?.taskId ?? null,
        assignmentDate: auth.user.worker?.assignmentDate ?? null,
        initials: auth.user.name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join(""),
      },
      assignedTask,
      tasks: assignedTask ? [assignedTask] : [],
      projectContext: assignment.project,
      projectContexts: assignment.project ? { [assignment.project.id]: assignment.project } : {},
      recipients,
      conversations: threads,
      activityItems: [],
      isReadOnly: assignment.isReadOnly,
    };
  }, [auth.user.userId]);

  if (resource.loading) return <WorkspaceGate kind="loading" />;
  if (resource.error) {
    return (
      <WorkspaceGate
        kind={resource.error.isPendingBackend ? "pending-backend" : "sign-in-required"}
        detail={resource.error.message}
        secondaryAction={<button type="button" className="ad-secondary" onClick={resource.reload}>Retry connection</button>}
      />
    );
  }

  async function applyApi(command) {
    if (command.action === "startTask") {
      await taskService.updateTaskStatus(command.id, "In progress", { mode: "api" });
    } else if (command.action === "message") {
      const recipientId = Number(command.values?.recipientId ?? String(command.id).replace("THREAD-", ""));
      await messageService.sendMessage({
        senderId: auth.user.userId,
        recipientId,
        subject: command.values?.subject,
        body: command.values?.text,
      }, { mode: "api" });
    }
    resource.reload();
  }

  return (
    <WorkerShellView
      account={resource.data.worker}
      data={resource.data}
      apply={applyApi}
      isDevPreview={false}
      onSignOut={auth.signOut}
    />
  );
}

function WorkerPreviewShell({ auth }) {
  const initialId = auth.user?.role === "Worker" ? auth.user.userId : workerAccounts[0].userId;
  const [state, setState] = useState(() => createDemoWorkspace("worker"));
  const [workerId, setWorkerId] = useState(initialId);
  const data = viewWorkerWorkspace(state, workerId);

  function applyPreview(command) {
    const next = executeDemoCommand("worker", state, workerId, command);
    setState(next);
  }

  return (
    <WorkerShellView
      account={data.worker}
      data={data}
      apply={applyPreview}
      isDevPreview={auth.isDevPreview && ENABLE_DEMO_WORKER_SWITCHER}
      workerId={workerId}
      onSwitchWorker={(id) => setWorkerId(id)}
      onSignOut={auth.signOut}
    />
  );
}

function WorkerShellView({ account, data, apply, isDevPreview, workerId, onSwitchWorker, onSignOut }) {
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [overlay, setOverlay] = useState(null);
  const [notice, setNotice] = useState("");
  const [showHomeActivity, setShowHomeActivity] = useState(true);

  const normalized = pathname.replace(/\/$/, "");
  const isLegacyUpdates = normalized === "/worker/updates";
  const destination = destinations.find(([, , suffix]) => "/worker" + suffix === normalized);
  const [section, title] = isLegacyUpdates ? ["updates", "Updates unavailable"] : (destination ?? ["unknown", "Page unavailable"]);

  useEffect(() => {
    document.title = title + " · WASLA Worker Portal";
    return () => { document.title = "WASLA"; };
  }, [title]);

  useEffect(() => {
    window.scrollTo(0, 0);
    setOverlay(null);
  }, [pathname]);

  useEffect(() => {
    function searchShortcut(event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k" && !document.querySelector("dialog[open]")) {
        event.preventDefault();
        setOverlay({ kind: "search" });
      }
    }
    window.addEventListener("keydown", searchShortcut);
    return () => window.removeEventListener("keydown", searchShortcut);
  }, []);

  function open(kind, id) {
    setNotice("");
    setOverlay({ kind, id });
  }

  async function runCommand(command, message) {
    if (command.action === "localPreferences") {
      setShowHomeActivity(Boolean(command.values?.home));
      if (message) setNotice(message);
      return;
    }
    await apply(command);
    if (message) setNotice(message);
  }

  const close = () => setOverlay(null);
  const props = { account, data, open, pathFor, apply: runCommand, showHomeActivity, notice };

  return (
    <div className="ws-app ws-portal wk-app" data-collapsed={collapsed}>
      <a className="ad-skip" href="#wk-main">Skip to main content</a>
      <aside className="ws-portal-sidebar"><Navigation collapsed={collapsed} toggle={() => setCollapsed(!collapsed)} /></aside>
      <div className="ws-portal-workspace">
        <header className="ws-portal-top">
          <img className="ws-phone-logo" src={logo} alt="WASLA" width="46" height="38" />
          <button type="button" className="ad-icon ws-portal-menu" onClick={() => open("navigation")} aria-label="Open navigation">
            <Menu size={21} />
          </button>
          <nav className="ws-portal-crumb" aria-label="Breadcrumb">
            <Link to="/worker">Worker Portal</Link>
            <ChevronRight size={14} aria-hidden="true" />
            <strong aria-current="page">{title}</strong>
          </nav>
          <div className="ws-portal-actions">
            <button type="button" className="ws-portal-search-trigger" aria-label="Search workspace" onClick={() => open("search")}>
              <Search size={18} aria-hidden="true" /><span>Search workspace</span><kbd>Ctrl K</kbd>
            </button>
            <Link className="ad-icon wk-messages-link" to={pathFor("messages")} aria-label="Messages shortcut">
              <Mail size={20} aria-hidden="true" />
            </Link>
            <button type="button" className="ad-icon ws-portal-bell" onClick={() => open("activity")} aria-label="Task activity summary">
              <Activity size={20} aria-hidden="true" />
            </button>
            <details
              className="ws-portal-profile"
              onKeyDown={(event) => {
                if (event.key === "Escape") event.currentTarget.open = false;
              }}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
              }}
            >
              <summary aria-label="Worker profile menu">
                <span className="ws-portal-avatar">{account.initials}</span>
                <span className="ws-portal-profile-name"><b>{account.name}</b><small>{account.availability ? "Available" : "Assigned task"}</small></span>
                <ChevronDown size={14} aria-hidden="true" />
              </summary>
              <div>
                <Link to={pathFor("profile")} onClick={(event) => { event.currentTarget.closest("details").open = false; }}>My Profile</Link>
                <Link to={pathFor("settings")} onClick={(event) => { event.currentTarget.closest("details").open = false; }}>Settings</Link>
                {isDevPreview && typeof onSwitchWorker === "function" && (
                  <>
                    <small>Dev preview switcher</small>
                    {workerAccounts.map((item) => (
                      <button
                        type="button"
                        key={item.userId}
                        aria-pressed={item.userId === workerId}
                        onClick={(event) => {
                          event.currentTarget.closest("details").open = false;
                          onSwitchWorker(item.userId);
                          setOverlay(null);
                          setNotice("");
                        }}
                      >
                        {item.displayRef} · {item.name}
                      </button>
                    ))}
                  </>
                )}
                {typeof onSignOut === "function" && (
                  <button type="button" onClick={onSignOut}>Sign out</button>
                )}
              </div>
            </details>
          </div>
        </header>

        <main className="ws-portal-main" id="wk-main" tabIndex={-1}>
          <div className="ws-portal-status" role="status" aria-live="polite">{notice && <p>{notice}</p>}</div>
          <div key={String(account.userId) + section} className="ws-portal-content">
            {section === "overview" ? <Overview {...props} /> :
              section === "tasks" ? <Tasks {...props} /> :
              section === "updates" ? <UnsupportedUpdatesNotice pathFor={pathFor} /> :
              section === "messages" ? <Messages {...props} /> :
              ["profile", "settings"].includes(section) ? <Account section={section} {...props} /> :
              <Panel title="Page unavailable"><div className="ad-detail-body"><Link to="/worker">Return to overview</Link></div></Panel>}
          </div>
          <footer className="ws-portal-footer">
            <span>WASLA Worker Portal</span>
            <span>{isDevPreview ? "Development Schema Preview · In-memory only (not persisted to SQL Server)" : "Connected Workspace · Authoritative Backend"}</span>
          </footer>
        </main>
      </div>

      <PhoneNavigation
        items={[
          { label: "Overview", icon: LayoutDashboard, to: pathFor("overview") },
          { label: "My Task", icon: ListChecks, to: pathFor("tasks") },
          { label: "Messages", icon: Mail, to: pathFor("messages") },
        ]}
        onMenu={() => open("navigation")}
        menuOpen={overlay?.kind === "navigation"}
      />
      {overlay?.kind === "navigation" && (
        <Dialog title="Worker navigation menu" close={close} drawer customHeader>
          <div className="ws-portal-mobile-nav"><Navigation close={close} /></div>
        </Dialog>
      )}
      {overlay?.kind === "search" && <WorkspaceSearch data={data} close={close} open={open} />}
      {overlay?.kind === "activity" && (
        <Dialog title="Derived workspace activity" close={close} drawer>
          <div className="ad-detail-body">
            <p className="wk-readonly-note">Derived directly from your single assigned task and supervisor messages.</p>
            <ul className="ws-portal-activity">
              {data.activityItems.map((entry) => (
                <li key={entry.id}>
                  <div>
                    <OpenLink onClick={() => open(entry.kind, entry.recordId)}>{entry.title}</OpenLink>
                    <small>{dateText(String(entry.date).slice(0, 10))}</small>
                  </div>
                </li>
              ))}
            </ul>
            {!data.activityItems.length && <p className="ad-empty">No recent activity items.</p>}
          </div>
        </Dialog>
      )}
      {overlay && !["navigation", "search", "activity"].includes(overlay.kind) && (
        <WorkerDetails key={String(account.userId) + overlay.kind + String(overlay.id ?? "")} {...props} overlay={overlay} close={close} />
      )}
    </div>
  );
}
