// This page connects schema-aligned Engineer routes, auth/API gating, navigation and state.
import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import {
  Activity, Boxes, Building2, CalendarDays, ChevronDown, ChevronRight, ChevronsLeft,
  FileText, LayoutDashboard, ListChecks, Mail, Menu, Search, Settings, UserRound, X,
} from "lucide-react";
import logo from "../../assets/wasla-auth-logo.webp";
import PhoneNavigation from "../../components/PhoneNavigation";
import WorkspaceGate from "../../components/common/WorkspaceGate";
import { Dialog, OpenLink, Panel } from "../../components/DashboardUI";
import { useAuth } from "../../context/AuthContext";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { dateText } from "../admin/operations";
import { ENABLE_DEMO_ENGINEER_SWITCHER } from "../../services/demoConfig";
import {
  accountService,
  inspectionService,
  inventoryService,
  messageService,
  projectService,
  taskService,
} from "../../services/domains/index";
import { createDemoWorkspace, executeDemoCommand, viewEngineerWorkspace } from "../../services/demoWorkspace";
import { engineerAccounts } from "./demoData";
import { Account, Inspections, Materials, Messages, Overview, Projects, Reports, TasksAndCrew } from "./EngineerSections";
import EngineerDetails from "./EngineerDetails";
import "../../styles/dashboardTokens.css";
import "../../styles/dashboardPrimitives.css";
import "../../styles/portalShell.css";
import "./engineer.css";

const navigation = [
  ["Main", [["overview", "Overview", "", LayoutDashboard]]],
  ["Site Operations", [
    ["projects", "Assigned Projects", "/projects", Building2],
    ["inspections", "Site Inspections", "/inspections", CalendarDays],
    ["tasks", "Tasks & Crew", "/tasks", ListChecks],
  ]],
  ["Materials & Progress", [
    ["materials", "Materials & Stock", "/materials", Boxes],
    ["reports", "Project Progress", "/reports", FileText],
  ]],
  ["Communication", [["messages", "Messages", "/messages", Mail]]],
  ["Account", [
    ["profile", "My Profile", "/profile", UserRound],
    ["settings", "Settings", "/settings", Settings],
  ]],
];

const destinations = navigation.flatMap(([, items]) => items);
const pathFor = (section) => "/engineer" + (destinations.find(([id]) => id === section)?.[2] ?? "");

function Navigation({ close, collapsed, toggle }) {
  return (
    <div className="ws-portal-nav-wrap">
      <div className="ws-portal-brand">
        <Link to="/engineer" onClick={close} aria-label="WASLA engineer overview">
          <img src={logo} alt="" width={66} height={48} />
          <span>Engineer Portal</span>
        </Link>
        {close && <button type="button" className="ad-icon" onClick={close} aria-label="Close navigation"><X size={20} /></button>}
      </div>
      <nav aria-label="Engineer navigation">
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
    ...data.assignedProjects.map((record) => ({ kind: "projects", record, label: `${record.name} · ${record.displayRef}` })),
    ...data.tasks.map((record) => ({ kind: "tasks", record, label: `${record.name} · ${record.displayRef}` })),
    ...data.inspections.map((record) => ({ kind: "inspections", record, label: `${record.description} · ${record.displayRef}` })),
    ...data.materialRequests.map((record) => ({ kind: "materialRequests", record, label: `${record.displayRef} · PR-${record.projectId}` })),
    ...data.incomingTransfers.map((record) => ({ kind: "transfers", record, label: `${record.displayRef} · ${record.type}` })),
    ...data.conversations.map((record) => ({ kind: "conversations", record, label: `${record.title} · ${record.contact}` })),
  ];
  const matches = term ? rows.filter(({ record, label }) => `${record.id} ${label}`.toLowerCase().includes(term)).slice(0, 10) : [];

  return (
    <Dialog title="Search engineer workspace" close={close}>
      <div className="ad-detail-body ws-portal-search-dialog">
        <label htmlFor="en-workspace-search">Search within your assigned scope</label>
        <input
          id="en-workspace-search"
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search projects, tasks, inspections, materials…"
        />
        {term && (matches.length > 0 ? (
          <ul className="ws-portal-activity">
            {matches.map(({ kind, record, label }) => (
              <li key={kind + "-" + record.id}>
                <OpenLink onClick={() => open(kind, record.id)}>{label}</OpenLink>
              </li>
            ))}
          </ul>
        ) : <p role="status">No matching records in your assigned scope.</p>)}
      </div>
    </Dialog>
  );
}

export default function EngineerPage() {
  const auth = useAuth();

  if (auth.mode === "api") {
    if (auth.status === "loading") return <WorkspaceGate kind="loading" />;
    if (auth.status !== "authenticated" || !auth.user) return <WorkspaceGate kind="sign-in-required" detail={auth.error || undefined} />;
    if (auth.user.accStatus === "Pending") return <WorkspaceGate kind="pending-account" />;
    if (auth.user.accStatus === "Inactive") return <WorkspaceGate kind="inactive-account" />;
    if (auth.user.role !== "Engineer") return <WorkspaceGate kind="role-restricted" />;
    return <EngineerApiShell auth={auth} />;
  }

  if (auth.user?.accStatus === "Pending") return <WorkspaceGate kind="pending-account" />;
  if (auth.user?.accStatus === "Inactive") return <WorkspaceGate kind="inactive-account" />;
  return <EngineerPreviewShell auth={auth} />;
}

function EngineerApiShell({ auth }) {
  const resource = useAsyncResource(async (signal) => {
    const [projPage, taskPage, inspPage, stockPage, pmrPage, trPage, threads, workerPage, engPage] = await Promise.all([
      projectService.listProjects({ mode: "api", signal }),
      taskService.listTasks({ mode: "api", signal }),
      inspectionService.listInspections({ mode: "api", signal }),
      inventoryService.listProjectStock({ mode: "api", signal }),
      inventoryService.listProjectMaterialRequests({ mode: "api", signal }),
      inventoryService.listMaterialTransfers({ mode: "api", signal }),
      messageService.listThreadsForUser(auth.user.userId, { mode: "api", signal }),
      accountService.listAccounts({ role: "Worker", status: "Active", mode: "api", signal }),
      accountService.listAccounts({ role: "Engineer", status: "Active", mode: "api", signal }),
    ]);
    const assignedProjects = projPage.items.filter((p) => p.leaderEngId === auth.user.userId);
    const assignedIds = new Set(assignedProjects.map((p) => p.id));
    return {
      engineer: {
        ...auth.user,
        id: auth.user.userId,
        specialization: auth.user.engineer?.specialization ?? "Engineering",
        yearsOfExp: auth.user.engineer?.yearsOfExp ?? 0,
        salary: auth.user.engineer?.salary ?? 0,
        initials: auth.user.name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join(""),
      },
      assignedProjects,
      taskContextProjects: {},
      tasks: taskPage.items.map((t) => ({
        ...t,
        status: t.taskStatus,
        scopeRole: assignedIds.has(t.projectId) ? "Main engineer" : "Task supervisor",
      })),
      inspections: inspPage.items,
      stocks: stockPage.items,
      materialRequests: pmrPage.items,
      incomingTransfers: trPage.items,
      crew: workerPage.items.map((w) => ({
        userId: w.userId, name: w.name, skills: w.worker?.skills ?? "—",
        availability: Boolean(w.worker?.availability), taskId: w.worker?.taskId ?? null,
        assignmentDate: w.worker?.assignmentDate ?? null, accStatus: w.accStatus,
      })),
      workers: workerPage.items,
      engineers: engPage.items,
      conversations: threads,
      recipients: [],
      activityItems: [],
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
    if (command.action === "createTask") {
      await taskService.createTask(command.values, { mode: "api" });
    } else if (command.action === "updateTask") {
      await taskService.updateTaskStatus(command.id, command.values?.taskStatus, { mode: "api" });
    } else if (command.action === "assignWorkerTask") {
      await taskService.assignWorkerTask(Number(command.values?.workerUserId ?? command.id), command.values, { mode: "api" });
    } else if (command.action === "completeInspection") {
      await inspectionService.updateInspection(command.id, { ...command.values, status: "Completed" }, { mode: "api" });
    } else if (command.action === "logConsumption") {
      await inventoryService.logProjectStockConsumption(command.values, { mode: "api", currentStock: command.currentStock });
    } else if (command.action === "submitMaterialRequest") {
      await inventoryService.createProjectMaterialRequest(command.values, { mode: "api" });
    } else if (command.action === "updateProjectCompletion") {
      await projectService.updateProject(command.id ?? command.values?.projectId, { completionPercent: command.values?.completionPercent }, { mode: "api" });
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
    <EngineerShellView
      account={resource.data.engineer}
      data={resource.data}
      apply={applyApi}
      isDevPreview={false}
      onSignOut={auth.signOut}
    />
  );
}

function EngineerPreviewShell({ auth }) {
  const initialId = auth.user?.role === "Engineer" ? auth.user.userId : engineerAccounts[0].userId;
  const [state, setState] = useState(() => createDemoWorkspace("engineer"));
  const [engineerId, setEngineerId] = useState(initialId);
  const data = viewEngineerWorkspace(state, engineerId);

  function applyPreview(command) {
    const next = executeDemoCommand("engineer", state, engineerId, command);
    setState(next);
  }

  return (
    <EngineerShellView
      account={data.engineer}
      data={data}
      apply={applyPreview}
      isDevPreview={auth.isDevPreview && ENABLE_DEMO_ENGINEER_SWITCHER}
      engineerId={engineerId}
      onSwitchEngineer={(id) => setEngineerId(id)}
      onSignOut={auth.signOut}
    />
  );
}

function EngineerShellView({ account, data, apply, isDevPreview, engineerId, onSwitchEngineer, onSignOut }) {
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [overlay, setOverlay] = useState(null);
  const [notice, setNotice] = useState("");
  const [showHomeActivity, setShowHomeActivity] = useState(true);

  const destination = destinations.find(([, , suffix]) => "/engineer" + suffix === pathname.replace(/\/$/, ""));
  const [section, title] = destination ?? ["unknown", "Page unavailable"];

  useEffect(() => {
    document.title = title + " · WASLA Engineer Portal";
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
    <div className="ws-app ws-portal en-app" data-collapsed={collapsed}>
      <a className="ad-skip" href="#en-main">Skip to main content</a>
      <aside className="ws-portal-sidebar"><Navigation collapsed={collapsed} toggle={() => setCollapsed(!collapsed)} /></aside>
      <div className="ws-portal-workspace">
        <header className="ws-portal-top">
          <img className="ws-phone-logo" src={logo} alt="WASLA" width="46" height="38" />
          <button type="button" className="ad-icon ws-portal-menu" onClick={() => open("navigation")} aria-label="Open navigation">
            <Menu size={21} />
          </button>
          <nav className="ws-portal-crumb" aria-label="Breadcrumb">
            <Link to="/engineer">Engineer Portal</Link>
            <ChevronRight size={14} aria-hidden="true" />
            <strong aria-current="page">{title}</strong>
          </nav>
          <div className="ws-portal-actions">
            <button type="button" className="ws-portal-search-trigger" aria-label="Search workspace" onClick={() => open("search")}>
              <Search size={18} aria-hidden="true" /><span>Search workspace</span><kbd>Ctrl K</kbd>
            </button>
            <Link className="ad-icon en-messages-link" to={pathFor("messages")} aria-label="Messages shortcut">
              <Mail size={20} aria-hidden="true" />
            </Link>
            <button type="button" className="ad-icon ws-portal-bell" onClick={() => open("activity")} aria-label="Field activity summary">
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
              <summary aria-label="Engineer profile menu">
                <span className="ws-portal-avatar">{account.initials}</span>
                <span className="ws-portal-profile-name"><b>{account.name}</b><small>{account.specialization} engineer</small></span>
                <ChevronDown size={14} aria-hidden="true" />
              </summary>
              <div>
                <Link to={pathFor("profile")} onClick={(event) => { event.currentTarget.closest("details").open = false; }}>My Profile</Link>
                <Link to={pathFor("settings")} onClick={(event) => { event.currentTarget.closest("details").open = false; }}>Settings</Link>
                {isDevPreview && typeof onSwitchEngineer === "function" && (
                  <>
                    <small>Dev preview switcher</small>
                    {engineerAccounts.map((item) => (
                      <button
                        type="button"
                        key={item.userId}
                        aria-pressed={item.userId === engineerId}
                        onClick={(event) => {
                          event.currentTarget.closest("details").open = false;
                          onSwitchEngineer(item.userId);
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

        <main className="ws-portal-main" id="en-main" tabIndex={-1}>
          <div className="ws-portal-status" role="status" aria-live="polite">{notice && <p>{notice}</p>}</div>
          <div key={String(account.userId) + section} className="ws-portal-content">
            {section === "overview" ? <Overview {...props} /> :
              section === "projects" ? <Projects {...props} /> :
              section === "inspections" ? <Inspections {...props} /> :
              section === "tasks" ? <TasksAndCrew {...props} /> :
              section === "materials" ? <Materials {...props} /> :
              section === "reports" ? <Reports {...props} /> :
              section === "messages" ? <Messages {...props} /> :
              ["profile", "settings"].includes(section) ? <Account section={section} {...props} /> :
              <Panel title="Page unavailable"><div className="ad-detail-body"><Link to="/engineer">Return to overview</Link></div></Panel>}
          </div>
          <footer className="ws-portal-footer">
            <span>WASLA Engineer Portal</span>
            <span>{isDevPreview ? "Development Schema Preview · In-memory only (not persisted to SQL Server)" : "Connected Workspace · Authoritative Backend"}</span>
          </footer>
        </main>
      </div>

      <PhoneNavigation
        items={[
          { label: "Overview", icon: LayoutDashboard, to: pathFor("overview") },
          { label: "Projects", icon: Building2, to: pathFor("projects") },
          { label: "Tasks", icon: ListChecks, to: pathFor("tasks") },
        ]}
        onMenu={() => open("navigation")}
        menuOpen={overlay?.kind === "navigation"}
      />
      {overlay?.kind === "navigation" && (
        <Dialog title="Engineer navigation menu" close={close} drawer customHeader>
          <div className="ws-portal-mobile-nav"><Navigation close={close} /></div>
        </Dialog>
      )}
      {overlay?.kind === "search" && <WorkspaceSearch data={data} close={close} open={open} />}
      {overlay?.kind === "activity" && (
        <Dialog title="Derived field activity" close={close} drawer>
          <div className="ad-detail-body">
            <p className="en-readonly-note">Derived directly from overdue tasks, scheduled inspections, and pending material requests.</p>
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
            {!data.activityItems.length && <p className="ad-empty">No urgent field items right now.</p>}
          </div>
        </Dialog>
      )}
      {overlay && !["navigation", "search", "activity"].includes(overlay.kind) && (
        <EngineerDetails key={String(account.userId) + overlay.kind + String(overlay.id ?? "")} {...props} overlay={overlay} close={close} />
      )}
    </div>
  );
}
