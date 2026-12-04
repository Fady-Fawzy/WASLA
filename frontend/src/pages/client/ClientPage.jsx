// This page connects schema-aligned Client routes, auth/API gating, navigation and state.
import { useEffect, useId, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import {
  Building2, CalendarDays, ChevronsLeft, ClipboardList, FileCheck2, LayoutDashboard, Mail, MessageSquareWarning, Settings, UserRound,
} from "lucide-react";
import AccountPage from "../../components/AccountPage";
import { useAccountProfile } from "../../hooks/useAccountProfile";
import DashboardHeader, { PortalAccountMenu, WorkspaceBrand } from "../../components/DashboardHeader";
import PhoneNavigation from "../../components/PhoneNavigation";
import WorkspaceGate from "../../components/common/WorkspaceGate";
import { NestedNotFoundPanel, ProtectedRoute } from "../../components/common/ProtectedRoute";
import { Dialog, NavMarker, OpenLink, Panel, PortalNotice } from "../../components/DashboardUI";
import { useAuth } from "../../context/AuthContext";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { dateText } from "../admin/operations";
import { PendingBackendError } from "../../services/api/apiClient";
import {
  complaintService,
  inspectionService,
  messageService,
  projectService,
} from "../../services/domains/index";
import { createDemoWorkspace, executeDemoCommand, viewClientWorkspace } from "../../services/demoWorkspace";
import { clientAccounts } from "./demoData";
import { Messages, Overview, Records } from "./ClientSections";
import ClientDetails from "./ClientDetails";
import "../../styles/dashboardTokens.css";
import "../../styles/dashboardPrimitives.css";
import "./client.css";

const navigation = [
  ["Main", [["overview", "Overview", "", LayoutDashboard]]],
  ["My work", [
    ["requests", "My Requests", "/requests", ClipboardList],
    ["inspections", "Site Inspections", "/inspections", CalendarDays],
    ["quotes", "Quotations", "/quotations", FileCheck2],
    ["projects", "My Projects", "/projects", Building2],
  ]],
  ["Communication", [
    ["messages", "Messages", "/messages", Mail],
    ["complaints", "Complaints", "/complaints", MessageSquareWarning],
  ]],
  ["Account", [
    ["profile", "My Profile", "/profile", UserRound],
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

function ClientApiShell({ auth }) {
  const resource = useAsyncResource(async (signal) => {
    const [reqPage, quotePage, projPage, inspPage, threads, cmpPage] = await Promise.all([
      projectService.listWorkRequests({ mode: "api", signal }),
      projectService.listQuotations({ mode: "api", signal }),
      projectService.listProjects({ mode: "api", signal }),
      inspectionService.listInspections({ mode: "api", signal }),
      messageService.listThreadsForUser(auth.user.userId, { mode: "api", signal }),
      complaintService.listComplaints({ mode: "api", signal }),
    ]);
    const acceptedWrIds = new Set(
      quotePage.items.filter((q) => q.decisionStatus === "Accepted").map((q) => q.workRequestId),
    );
    return {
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
      projects: projPage.items.map((p) => ({ ...p, tasks: [], team: [], stocks: [] })),
      inspections: inspPage.items,
      conversations: threads,
      complaints: cmpPage.items,
      recipients: [],
      activityItems: [],
    };
  }, [auth.user.userId]);

  if (resource.loading && !resource.data) return <WorkspaceGate kind="loading" />;
  if (resource.error) {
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
      if (command.id) {
        throw new PendingBackendError("Updating an existing work request is not available yet.");
      }
      await projectService.createWorkRequest(auth.user.userId, command.values, { mode: "api" });
    } else if (command.action === "cancelRequest") {
      throw new PendingBackendError("Cancelling a work request is not available yet.");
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
    } else if (command.action === "complaint") {
      await complaintService.createComplaint({
        compUserId: auth.user.userId,
        subject: command.values?.subject ?? command.values?.title,
        body: command.values?.body ?? command.values?.description,
      }, { mode: "api" });
    } else {
      throw new PendingBackendError("This action is not available yet.");
    }
    resource.reload();
  }

  return (
    <ClientShellView
      account={resource.data.account}
      data={resource.data}
      apply={applyApi}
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

function ClientShellView({ account: sourceAccount, data, apply, isDevPreview, clientId, onSwitchAccount, onSignOut }) {
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [overlay, setOverlay] = useState(null);
  const [notice, setNotice] = useState("");
  const model = useAccountProfile("Client", sourceAccount);
  const { account, showHomeActivity } = model;

  const normalizedPath = pathname.replace(/\/$/, "");
  const isUnsupportedPayments = normalizedPath === "/client/payments";
  const destination = destinations.find(([, , suffix]) => "/client" + suffix === normalizedPath);
  const [section, title] = isUnsupportedPayments
    ? ["unsupported-payments", "Payments Unavailable"]
    : (destination ?? ["unknown", "Page not found"]);

  useEffect(() => {
    document.title = title + " · WASLA Client Portal";
    return () => { document.title = "WASLA"; };
  }, [title]);

  useEffect(() => {
    window.scrollTo(0, 0);
    setOverlay(null);
  }, [pathname]);

  function open(kind, id, subject) {
    setNotice("");
    setOverlay({ kind, id, subject });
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
          getRows={() => searchRows(data)} open={open} onNavigation={() => open("navigation")}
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
          <PortalNotice message={notice} onDismiss={() => setNotice("")} />
          <div key={String(account.userId) + section} className="cl-content">
            {section === "overview" ? <Overview {...props} /> :
              section === "messages" ? <Messages {...props} /> :
              ["profile", "settings"].includes(section) ? <AccountPage key={account.userId + section} section={section} model={model} data={data} /> :
              section === "unsupported-payments" ? (
                <>
                  <header className="cl-page-title">
                    <div>
                      <h1>Payments unavailable</h1>
                      <p>Client payment submissions are not handled in this portal.</p>
                    </div>
                  </header>
                  <Panel title="Section unavailable">
                    <div className="ad-detail-body">
                      <p>
                        Client payment submissions are not handled in this portal. Contact WASLA Administration for billing or contract payment inquiries.
                      </p>
                      <Link className="ad-primary cl-fit" to="/client">Return to overview</Link>
                    </div>
                  </Panel>
                </>
              ) :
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
          { label: "Requests", icon: ClipboardList, to: pathFor("requests") },
          { label: "Projects", icon: Building2, to: pathFor("projects") },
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
