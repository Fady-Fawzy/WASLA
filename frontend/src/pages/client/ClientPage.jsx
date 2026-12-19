// This page connects schema-aligned Client routes, auth/API gating, navigation and state.
import { useEffect, useId, useState } from "react";
import { NavLink, useLocation } from "react-router";
import {
  Building2, CalendarDays, ChevronsLeft, ClipboardList, Coins, FileCheck2, LayoutDashboard, Mail, MessageSquareWarning, Settings, UserRound,
} from "lucide-react";
import AccountPage from "../../components/AccountPage";
import { useAccountProfile } from "../../hooks/useAccountProfile";
import DashboardHeader, { PortalAccountMenu, WorkspaceBrand } from "../../components/DashboardHeader";
import PhoneNavigation from "../../components/PhoneNavigation";
import WorkspaceGate from "../../components/common/WorkspaceGate";
import { NestedNotFoundPanel, ProtectedRoute } from "../../components/common/ProtectedRoute";
import { Dialog, NavMarker, OpenLink, PortalNotice, ReloadErrorBanner, dialogIsClosing, dismissDialog } from "../../components/DashboardUI";
import { useAuth } from "../../context/AuthContext";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { dateText } from "../admin/operations";
import { PendingBackendError } from "../../services/api/apiClient";
import {
  complaintService,
  fetchAllPages,
  inspectionService,
  messageService,
  paymentService,
  projectService,
  taskService,
} from "../../services/domains/index";
import { createDemoWorkspace, executeDemoCommand, viewClientWorkspace } from "../../services/demoWorkspace";
import { clientAccounts } from "./demoData";
import { clientActivity, clientPolicy } from "./clientState";
import { Messages, Overview, Records } from "./ClientSections";
import ClientDetails from "./ClientDetails";
import "../../styles/dashboardTokens.css";
import "../../styles/dashboardPrimitives.css";
import "./client.css";

const navigation = [
  ["Main", [["overview", "Overview", "", LayoutDashboard]]],
  // Projects first: once building starts they are what a client opens most. Requests and quotations come
  // before a project exists, so they sit together after it.
  ["My projects", [
    ["projects", "My projects", "/projects", Building2],
    ["payments", "Payments", "/payments", Coins],
    ["inspections", "Site inspections", "/inspections", CalendarDays],
  ]],
  ["Before construction", [
    ["requests", "Work requests", "/requests", ClipboardList],
    ["quotes", "Quotations", "/quotations", FileCheck2],
  ]],
  ["Communication", [
    ["messages", "Messages", "/messages", Mail],
    ["complaints", "Complaints", "/complaints", MessageSquareWarning],
  ]],
  ["Account", [
    ["profile", "My profile", "/profile", UserRound],
    ["settings", "Settings", "/settings", Settings],
  ]],
];

const destinations = navigation.flatMap(([, items]) => items);
const pathFor = (section) => "/client" + (destinations.find(([id]) => id === section)?.[2] ?? "");

function Navigation({ close, collapsed, toggle }) {
  const markerId = useId() + "-marker";
  return (
    <div className="cl-navigation">
      <WorkspaceBrand role="Client" home="/client" close={close} />
      <nav aria-label="Client navigation">
        {navigation.map(([group, links]) => (
          <div key={group} className="cl-nav-group">
            <span>{group}</span>
            {links.map(([section, label, , Icon]) => (
              <NavLink key={section} to={pathFor(section)} end onClick={close ? (event) => dismissDialog(event, close) : undefined} title={collapsed ? label : undefined}>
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
          className="cl-collapse"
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
    ...data.requests.map((record) => ["requests", record.id, record.title, record.displayRef]),
    ...data.inspections.map((record) => ["inspections", record.id, record.description, record.displayRef]),
    ...data.quotations.map((record) => ["quotes", record.id, record.summary ?? "", record.displayRef]),
    ...data.projects.map((record) => ["projects", record.id, record.name, record.displayRef]),
    ...data.payments.map((record) => ["payments", record.id, record.payRef, "Payment"]),
    ...data.conversations.map((record) => ["conversations", record.id, record.title, record.contact]),
    ...data.complaints.map((record) => ["complaints", record.id, record.subject, record.displayRef]),
  ];
}

export default function ClientPage() {
  const auth = useAuth();
  return (
    <ProtectedRoute expectedRole="Client" allowDevUnauthenticated>
      {auth.mode === "api" ? <ClientApiShell auth={auth} /> : <ClientPreviewShell auth={auth} />}
    </ProtectedRoute>
  );
}

/** One project's team lines: the lead engineer, each task supervisor and each assigned worker, once each. */
function projectTeam(project, tasks) {
  const team = new Set();
  if (project.leaderEngName) team.add(`${project.leaderEngName} · Main engineer`);
  for (const task of tasks) {
    if (task.supervisorName) team.add(`${task.supervisorName} · Task supervisor`);
    for (const worker of task.assignedWorkers ?? []) team.add(`${worker.name} · Worker`);
  }
  return [...team];
}

function ClientApiShell({ auth }) {
  const resource = useAsyncResource(async (signal) => {
    // Every page, so a long history is never silently cut off at the first one.
    const every = (list) => fetchAllPages((page, pageSize) => list({ mode: "api", signal, page, pageSize }));
    const [reqPage, quotePage, projPage, inspPage, taskPage, threads, cmpPage, payPage, contactPage] = await Promise.all([
      every(projectService.listWorkRequests),
      every(projectService.listQuotations),
      every(projectService.listProjects),
      every(inspectionService.listInspections),
      every(taskService.listTasks),
      messageService.listThreadsForUser(auth.user.userId, { mode: "api", signal }),
      every(complaintService.listComplaints),
      every(paymentService.listPayments),
      messageService.listContacts({ mode: "api", signal }),
    ]);
    const acceptedWrIds = new Set(
      quotePage.items.filter((q) => q.decisionStatus === "Accepted").map((q) => q.workRequestId),
    );
    const workspace = {
      account: {
        ...auth.user,
        id: auth.user.userId,
        address: auth.user.client?.address ?? "—",
        initials: auth.user.name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join(""),
      },
      requests: reqPage.items,
      quotations: quotePage.items.map((q) => ({
        ...q,
        status: q.decisionStatus,
        canRespond: q.canRespond && !(q.decisionStatus !== "Accepted" && acceptedWrIds.has(q.workRequestId)),
      })),
      projects: projPage.items.map((p) => {
        const tasks = taskPage.items.filter((t) => t.projectId === p.id).map((t) => ({ ...t, status: t.taskStatus }));
        return { ...p, engineerName: p.leaderEngName ?? "—", tasks, team: projectTeam(p, tasks), stocks: [] };
      }),
      payments: payPage.items.map((p) => ({ ...p, id: p.payRef })),
      inspections: inspPage.items.map((i) => ({ ...i, engineerName: i.condEngineerName ?? "Unassigned" })),
      conversations: threads,
      complaints: cmpPage.items,
      recipients: contactPage.items,
    };
    // Built from the loaded records the same way the demo builds it, so the Overview's activity panel
    // and the header bell show real changes instead of always being empty.
    return { ...workspace, activityItems: clientActivity(workspace) };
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
    if (command.action === "saveRequest") {
      if (command.id) await projectService.updateWorkRequest(command.id, command.values, { mode: "api" });
      else await projectService.createWorkRequest(auth.user.userId, command.values, { mode: "api" });
    } else if (command.action === "cancelRequest") {
      await projectService.cancelWorkRequest(command.id, { mode: "api" });
    } else if (command.action === "bookInspection") {
      await inspectionService.bookInspection(command.values, { mode: "api" });
    } else if (command.action === "rescheduleInspection") {
      await inspectionService.rescheduleInspection(command.id, command.values, { mode: "api" });
    } else if (command.action === "quote") {
      await projectService.decideQuotation(command.id, auth.user.userId, command.decision, { mode: "api" });
    } else if (command.action === "message") {
      const recipientId = Number(String(command.id).replace("THREAD-", ""));
      await messageService.sendMessage({
        senderId: auth.user.userId,
        recipientId: Number(command.values?.recipientId ?? recipientId),
        subject: command.values?.subject,
        body: command.values?.text,
      }, { mode: "api" });
    } else if (command.action === "payment") {
      await paymentService.createClientPayment(command.values, { mode: "api" });
    } else if (command.action === "complaint") {
      await complaintService.createComplaint({
        compUserId: auth.user.userId,
        subject: command.values?.subject ?? command.values?.title,
        body: command.values?.body ?? command.values?.description,
      }, { mode: "api" });
    } else {
      throw new PendingBackendError("This action is not available yet.");
    }
    // Wait for the fresh data, so the drawer's buttons stay disabled until the saved record is on screen.
    await resource.reload();
  }

  return (
    <ClientShellView
      account={resource.data.account}
      data={resource.data}
      apply={applyApi}
      reloadError={resource.error}
      reloading={resource.loading}
      reload={resource.reload}
      isDevPreview={false}
      onSignOut={auth.signOut}
    />
  );
}

function ClientPreviewShell({ auth }) {
  const initialId = auth.user?.role === "Client" ? auth.user.userId : clientAccounts[0].userId;
  const [state, setState] = useState(() => createDemoWorkspace("client"));
  const [clientId, setClientId] = useState(initialId);
  const data = viewClientWorkspace(state, clientId);

  function applyPreview(command) {
    const next = executeDemoCommand("client", state, clientId, command);
    setState(next);
  }

  return (
    <ClientShellView
      account={data.account}
      data={data}
      apply={applyPreview}
      isDevPreview={auth.isDevPreview}
      clientId={clientId}
      onSwitchAccount={(id) => setClientId(id)}
      onSignOut={auth.signOut}
    />
  );
}

function ClientShellView({ account: sourceAccount, data, apply, isDevPreview, clientId, onSwitchAccount, onSignOut, reloadError, reloading, reload }) {
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [overlay, setOverlay] = useState(null);
  const [notice, setNotice] = useState("");
  const model = useAccountProfile("Client", sourceAccount);
  const { account, showHomeActivity } = model;

  const normalizedPath = pathname.replace(/\/$/, "");
  const isResetPassword = normalizedPath === "/client/reset-password";
  const destination = destinations.find(([, , suffix]) => "/client" + suffix === normalizedPath);
  const [section, title] = isResetPassword ? ["reset-password", "Reset password"] : (destination ?? ["unknown", "Page not found"]);

  useEffect(() => {
    document.title = title + " · WASLA Client Portal";
    return () => { document.title = "WASLA"; };
  }, [title]);

  useEffect(() => {
    window.scrollTo(0, 0);
    // A link in the phone menu has already started the menu's exit; let it finish rather than cut it off.
    if (!dialogIsClosing()) setOverlay(null);
  }, [pathname]);

  // `preset` fills a form's starting values (for example the recipient of a new message).
  function open(kind, id, subject, preset) {
    setNotice("");
    setOverlay({ kind, id, subject, preset });
  }

  async function runCommand(command, message) {
    await apply(command);
    if (message) setNotice(message);
  }

  const close = () => setOverlay(null);
  const props = {
    account,
    data,
    open,
    pathFor,
    apply: runCommand,
    showHomeActivity,
    notice,
  };

  return (
    <div className="ws-app cl-app" data-collapsed={collapsed}>
      <a className="ad-skip" href="#cl-main">Skip to main content</a>
      <aside className="cl-sidebar"><Navigation collapsed={collapsed} toggle={() => setCollapsed(!collapsed)} /></aside>
      <div className="cl-workspace">
        <DashboardHeader
          key={account.userId} workspace="Client Portal" home="/client" title={title}
          getRows={() => searchRows(data)} searchSource={data} open={open} onNavigation={() => open("navigation")}
          messagesTo={pathFor("messages")} activityLabel="Workspace activity" onActivity={() => open("activity")} hasActivity={data.activityItems.length > 0}
          profile={{ avatar: account.avatar, initials: account.initials, name: account.name, subtitle: account.displayRef ?? "Client" }} profileLabel="Client profile menu"
        >
          <PortalAccountMenu pathFor={pathFor} accounts={clientAccounts} currentId={clientId}
            onSwitch={isDevPreview && onSwitchAccount ? (id) => {
              onSwitchAccount(id);
              setOverlay(null);
              setNotice("");
            } : undefined}
            onSignOut={onSignOut}
          />
        </DashboardHeader>
        <main className="cl-main" id="cl-main" tabIndex={-1}>
          {reloadError && <ReloadErrorBanner message={reloadError.message} retry={reload} busy={reloading} />}
          <PortalNotice message={notice} onDismiss={() => setNotice("")} />
          <div key={String(account.userId) + section} className="cl-content">
            {section === "overview" ? <Overview {...props} /> :
              section === "messages" ? <Messages {...props} /> :
              ["profile", "settings", "reset-password"].includes(section) ? <AccountPage key={account.userId + section} section={section} model={model} data={data} /> :
              section === "unknown" ? <NestedNotFoundPanel homeTo="/client" homeLabel="Return to Client overview" /> :
              <Records section={section} title={title} {...props} />}
          </div>
          <footer className="cl-footer">
            <span>WASLA Client Portal</span>
            <span>© {new Date().getFullYear()} WASLA</span>
          </footer>
        </main>
      </div>
      <PhoneNavigation
        items={[
          { label: "Overview", icon: LayoutDashboard, to: pathFor("overview") },
          { label: "Projects", icon: Building2, to: pathFor("projects") },
          {
            label: "Quotations",
            icon: FileCheck2,
            to: pathFor("quotes"),
            count: data.quotations.filter(clientPolicy.quoteDecision).length,
            countLabel: "awaiting your decision",
          },
          { label: "Payments", icon: Coins, to: pathFor("payments") },
        ]}
        onMenu={() => open("navigation")}
        menuOpen={overlay?.kind === "navigation"}
      />
      {overlay?.kind === "navigation" && (
        <Dialog title="Client navigation menu" close={close} drawer customHeader><div className="cl-mobile-nav"><Navigation close={close} /></div></Dialog>
      )}
      {overlay?.kind === "activity" && (
        <Dialog title="Workspace activity summary" close={close} drawer>
          <div className="ad-detail-body">
            <p className="cl-muted">Recent items across your requests, quotations, inspections, and complaints.</p>
            <ul className="cl-activity">
              {data.activityItems.map((entry) => (
                <li key={entry.id}>
                  <div><OpenLink onClick={() => open(entry.kind, entry.recordId)}>{entry.title}</OpenLink><small>{dateText(entry.date)}</small></div>
                </li>
              ))}
            </ul>
            {!data.activityItems.length && <p className="ad-empty">You are caught up on all items.</p>}
          </div>
        </Dialog>
      )}
      {overlay && !["navigation", "activity"].includes(overlay.kind) && (
        <ClientDetails key={String(account.userId) + overlay.kind + String(overlay.id ?? "")} {...props} overlay={overlay} close={close} />
      )}
    </div>
  );
}
