// This page connects schema-aligned Worker routes, auth/API gating, navigation and state.
import { useEffect, useId, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import {
  ChevronsLeft, ClipboardCheck, LayoutDashboard, ListChecks, Mail, Settings, UserRound,
} from "lucide-react";
import AccountPage from "../../components/AccountPage";
import { useAccountProfile } from "../../hooks/useAccountProfile";
import DashboardHeader, { PortalAccountMenu, WorkspaceBrand } from "../../components/DashboardHeader";
import PhoneNavigation from "../../components/PhoneNavigation";
import WorkspaceGate from "../../components/common/WorkspaceGate";
import { NestedNotFoundPanel, ProtectedRoute } from "../../components/common/ProtectedRoute";
import { Dialog, NavMarker, OpenLink, PortalNotice, ReloadErrorBanner } from "../../components/DashboardUI";
import { useAuth } from "../../context/AuthContext";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { dateText } from "../admin/operations";
import { ENABLE_DEMO_WORKER_SWITCHER } from "../../services/demoConfig";
import { PendingBackendError } from "../../services/api/apiClient";
import { deriveDisplayRef } from "../../services/api/mappers";
import { complaintService, fetchAllPages, messageService, taskService } from "../../services/domains/index";
import { createDemoWorkspace, executeDemoCommand, viewWorkerWorkspace } from "../../services/demoWorkspace";
import { workerAccounts } from "./demoData";
import { Messages, Overview, Tasks, Updates } from "./WorkerSections";
import WorkerDetails from "./WorkerDetails";
import "../../styles/dashboardTokens.css";
import "../../styles/dashboardPrimitives.css";
import "../../styles/portalShell.css";
import "./worker.css";

const navigation = [
  ["Main", [["overview", "Overview", "", LayoutDashboard]]],
  ["My Work", [
    ["tasks", "My Assigned Task", "/tasks", ListChecks],
    ["updates", "Report progress", "/updates", ClipboardCheck],
  ]],
  ["Communication", [["messages", "Messages", "/messages", Mail]]],
  ["Account", [
    ["profile", "My profile", "/profile", UserRound],
    ["settings", "Settings", "/settings", Settings],
  ]],
];

const destinations = navigation.flatMap(([, items]) => items);
const pathFor = (section) => "/worker" + (destinations.find(([id]) => id === section)?.[2] ?? "");

function Navigation({ close, collapsed, toggle }) {
  const markerId = useId() + "-marker";
  return (
    <div className="ws-portal-nav-wrap">
      <WorkspaceBrand role="Worker" home="/worker" close={close} />
      <nav aria-label="Worker navigation">
        {navigation.map(([group, links]) => (
          <div key={group} className="ws-portal-nav-group">
            <span>{group}</span>
            {links.map(([section, label, , Icon]) => (
              <NavLink key={section} to={pathFor(section)} end onClick={close} title={collapsed ? label : undefined}>
                {({ isActive }) => (
                  <>
                    {isActive && <NavMarker id={markerId} />}
                    <Icon size={18} aria-hidden="true" /><span>{label}</span>
                  </>
                )}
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

function searchRows(data) {
  return [
    ...(data.assignedTask ? [["tasks", data.assignedTask.id, data.assignedTask.name, data.assignedTask.displayRef]] : []),
    ...(data.complaints ?? []).map((record) => ["complaints", record.id, record.subject, record.displayRef]),
    ...data.conversations.map((record) => ["conversations", record.id, record.title, record.contact]),
  ];
}

export default function WorkerPage() {
  const auth = useAuth();
  return (
    <ProtectedRoute expectedRole="Worker" allowDevUnauthenticated={ENABLE_DEMO_WORKER_SWITCHER}>
      {auth.mode === "api" ? <WorkerApiShell auth={auth} /> : <WorkerPreviewShell auth={auth} />}
    </ProtectedRoute>
  );
}

function WorkerApiShell({ auth }) {
  const resource = useAsyncResource(async (signal) => {
    const [assignment, threads, contactPage, complaintPage] = await Promise.all([
      taskService.getWorkerAssignment(auth.user.userId, { mode: "api", signal }),
      messageService.listThreadsForUser(auth.user.userId, { mode: "api", signal }),
      messageService.listContacts({ mode: "api", signal }),
      fetchAllPages((page, pageSize) => complaintService.listComplaints({ mode: "api", signal, page, pageSize })),
    ]);
    const assignedTask = assignment.assignedTask
      ? {
          ...assignment.assignedTask,
          status: assignment.assignedTask.taskStatus,
          assignmentDate: assignment.worker?.worker?.assignmentDate ?? null,
          supervisorName: assignment.supervisor?.name ?? "—",
          mainEngineerName: assignment.mainEngineer?.name ?? "—",
          projectName: assignment.project?.name ?? deriveDisplayRef("PR", assignment.assignedTask.projectId),
          projectRef: assignment.project?.displayRef ?? deriveDisplayRef("PR", assignment.assignedTask.projectId),
          projectLocation: assignment.project?.location ?? "—",
          projectStatus: assignment.project?.status ?? "—",
        }
      : null;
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
      // The server decides who a worker may write to: administrators, their supervisor and main engineer, and the crew on the same project.
      recipients: contactPage.items,
      conversations: threads,
      complaints: complaintPage.items,
      activityItems: [],
      isReadOnly: assignment.isReadOnly,
    };
  }, [auth.user.userId]);

  if (resource.loading && !resource.data) return <WorkspaceGate kind="loading" />;
  // The full-page gate is only for a first load that failed; a failed reload keeps the page and shows a banner.
  if (resource.error && !resource.data) {
    return (
      <WorkspaceGate
        kind={resource.error.isPendingBackend ? "pending-backend" : "error"}
        detail={resource.error.message}
        secondaryAction={<button type="button" className="ad-secondary" onClick={resource.reload}>Retry connection</button>}
      />
    );
  }

  async function applyApi(command) {
    if (command.action === "message") {
      const recipientId = Number(command.values?.recipientId ?? String(command.id).replace("THREAD-", ""));
      await messageService.sendMessage({
        senderId: auth.user.userId,
        recipientId,
        subject: command.values?.subject,
        body: command.values?.text,
      }, { mode: "api" });
    } else if (command.action === "reportTask") {
      await taskService.reportTaskProgress(command.values, { mode: "api" });
    } else if (command.action === "complaint") {
      await complaintService.createComplaint({ subject: command.values?.subject, body: command.values?.body, compUserId: auth.user.userId }, { mode: "api" });
    } else {
      throw new PendingBackendError("This action is not available yet.");
    }
    await resource.reload();
  }

  return (
    <WorkerShellView
      reloadError={resource.error}
      reloading={resource.loading}
      reload={resource.reload}
      account={resource.data.worker}
      data={resource.data}
      apply={applyApi}
      canSwitchAccount={false}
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
      canSwitchAccount={auth.isDevPreview && ENABLE_DEMO_WORKER_SWITCHER}
      workerId={workerId}
      onSwitchWorker={(id) => setWorkerId(id)}
      onSignOut={auth.signOut}
    />
  );
}

function WorkerShellView({ reloadError, reloading, reload, account: sourceAccount, data, apply, canSwitchAccount, workerId, onSwitchWorker, onSignOut }) {
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [overlay, setOverlay] = useState(null);
  const [notice, setNotice] = useState("");
  const model = useAccountProfile("Worker", sourceAccount);
  const { account, showHomeActivity } = model;

  const normalized = pathname.replace(/\/$/, "");
  const isResetPassword = normalized === "/worker/reset-password";
  const destination = destinations.find(([, , suffix]) => "/worker" + suffix === normalized);
  const [section, title] = isResetPassword ? ["reset-password", "Reset password"] : (destination ?? ["unknown", "Page not found"]);

  useEffect(() => {
    document.title = title + " · WASLA Worker Portal";
    return () => { document.title = "WASLA"; };
  }, [title]);

  useEffect(() => {
    window.scrollTo(0, 0);
    setOverlay(null);
  }, [pathname]);

  function open(kind, id, taskContext = false) {
    setNotice("");
    setOverlay({ kind, id, taskContext });
  }

  async function runCommand(command, message) {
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
        <DashboardHeader
          key={account.userId} workspace="Worker Portal" home="/worker" title={title}
          getRows={() => searchRows(data)} searchSource={data} open={open} onNavigation={() => open("navigation")}
          messagesTo={pathFor("messages")} activityLabel="Task activity summary" onActivity={() => open("activity")} hasActivity={data.activityItems.length > 0}
          profile={{ avatar: account.avatar, initials: account.initials, name: account.name, subtitle: account.availability ? "Available" : "Assigned task" }} profileLabel="Worker profile menu"
        >
          <PortalAccountMenu pathFor={pathFor} accounts={workerAccounts} currentId={workerId}
            onSwitch={canSwitchAccount && onSwitchWorker ? (id) => {
              onSwitchWorker(id);
              setOverlay(null);
              setNotice("");
            } : undefined}
            onSignOut={onSignOut}
          />
        </DashboardHeader>

        <main className="ws-portal-main" id="wk-main" tabIndex={-1}>
          {reloadError && <ReloadErrorBanner message={reloadError.message} retry={reload} busy={reloading} />}
          <PortalNotice message={notice} onDismiss={() => setNotice("")} />
          <div key={String(account.userId) + section} className="ws-portal-content">
            {section === "overview" ? <Overview {...props} /> :
              section === "tasks" ? <Tasks {...props} /> :
              section === "updates" ? <Updates {...props} /> :
              section === "messages" ? <Messages {...props} /> :
              ["profile", "settings", "reset-password"].includes(section) ? <AccountPage key={account.userId + section} section={section} model={model} data={data} /> :
              <NestedNotFoundPanel homeTo="/worker" homeLabel="Return to Worker overview" />}
          </div>
          <footer className="ws-portal-footer">
            <span>WASLA Worker Portal</span>
            <span>© {new Date().getFullYear()} WASLA</span>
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
      {overlay?.kind === "activity" && (
        <Dialog title="Workspace activity" close={close} drawer>
          <div className="ad-detail-body">
            <p className="wk-readonly-note">Recent updates from your assigned task and supervisor messages.</p>
            <ul className="ws-portal-activity">
              {data.activityItems.map((entry) => (
                <li key={entry.id}>
                  <div>
                    <OpenLink onClick={() => open(entry.kind, entry.recordId)}>{entry.title}</OpenLink>
                    <small>{dateText(entry.date)}</small>
                  </div>
                </li>
              ))}
            </ul>
            {!data.activityItems.length && <p className="ad-empty">No recent activity items.</p>}
          </div>
        </Dialog>
      )}
      {overlay && !["navigation", "activity"].includes(overlay.kind) && (
        <WorkerDetails key={String(account.userId) + overlay.kind + String(overlay.id ?? "")} {...props} overlay={overlay} close={close} />
      )}
    </div>
  );
}
