// This page connects schema-aligned Client routes, auth/API gating, navigation and state.
import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import {
  Activity, Building2, CalendarDays, ChevronDown, ChevronRight, ChevronsLeft,
  ClipboardList, FileCheck2, LayoutDashboard, Mail, Menu, MessageSquareWarning,
  Search, Settings, UserRound, X,
} from "lucide-react";
import logo from "../../assets/wasla-auth-logo.webp";
import PhoneNavigation from "../../components/PhoneNavigation";
import WorkspaceGate from "../../components/common/WorkspaceGate";
import { Dialog, OpenLink, Panel } from "../../components/DashboardUI";
import { useAuth } from "../../context/AuthContext";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { dateText } from "../admin/operations";
import {
  complaintService,
  inspectionService,
  messageService,
  projectService,
} from "../../services/domains/index";
import { createDemoWorkspace, executeDemoCommand, viewClientWorkspace } from "../../services/demoWorkspace";
import { clientAccounts } from "./demoData";
import { Account, Messages, Overview, Records } from "./ClientSections";
import ClientDetails from "./ClientDetails";
import "../admin/admin.css";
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
  return (
    <div className="cl-navigation">
      <div className="cl-brand">
        <Link to="/client" onClick={close} aria-label="WASLA client overview">
          <img src={logo} alt="" width={66} height={48} />
          <span>Client Portal</span>
        </Link>
        {close && <button type="button" className="ad-icon" onClick={close} aria-label="Close navigation"><X size={20} /></button>}
      </div>
      <nav aria-label="Client navigation">
        {navigation.map(([group, links]) => (
          <div key={group} className="cl-nav-group">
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

function WorkspaceSearch({ data, open, close }) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const rows = [
    ...data.requests.map((record) => ({ kind: "requests", record, label: `${record.title} · ${record.displayRef}` })),
    ...data.inspections.map((record) => ({ kind: "inspections", record, label: `${record.description} · ${record.displayRef}` })),
    ...data.quotations.map((record) => ({ kind: "quotes", record, label: `${record.displayRef} · ${record.summary ?? ""}` })),
    ...data.projects.map((record) => ({ kind: "projects", record, label: `${record.name} · ${record.displayRef}` })),
    ...data.conversations.map((record) => ({ kind: "conversations", record, label: `${record.title} · ${record.contact}` })),
    ...data.complaints.map((record) => ({ kind: "complaints", record, label: `${record.subject} · ${record.displayRef}` })),
  ];
  const matches = term ? rows.filter(({ record, label }) => `${record.id} ${label}`.toLowerCase().includes(term)).slice(0, 10) : [];

  return (
    <Dialog title="Search workspace" close={close}>
      <div className="ad-detail-body cl-search-dialog">
        <label htmlFor="cl-workspace-search">Search by title, subject or reference</label>
        <input
          id="cl-workspace-search"
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search your workspace…"
        />
        {term && (matches.length > 0 ? (
          <ul className="cl-activity">
            {matches.map(({ kind, record, label }) => (
              <li key={kind + "-" + record.id}><OpenLink onClick={() => open(kind, record.id)}>{label}</OpenLink></li>
            ))}
          </ul>
        ) : <p role="status">No matching records.</p>)}
      </div>
    </Dialog>
  );
}

export default function ClientPage() {
  const auth = useAuth();

  if (auth.mode === "api") {
    if (auth.status === "loading") return <WorkspaceGate kind="loading" />;
    if (auth.status !== "authenticated" || !auth.user) return <WorkspaceGate kind="sign-in-required" detail={auth.error || undefined} />;
    if (auth.user.accStatus === "Pending") return <WorkspaceGate kind="pending-account" />;
    if (auth.user.accStatus === "Inactive") return <WorkspaceGate kind="inactive-account" />;
    if (auth.user.role !== "Client") return <WorkspaceGate kind="role-restricted" />;
    return <ClientApiShell auth={auth} />;
  }

  if (auth.user?.accStatus === "Pending") return <WorkspaceGate kind="pending-account" />;
  if (auth.user?.accStatus === "Inactive") return <WorkspaceGate kind="inactive-account" />;
  return <ClientPreviewShell auth={auth} />;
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
    return {
      account: {
        ...auth.user,
        id: auth.user.userId,
        address: auth.user.client?.address ?? "—",
        initials: auth.user.name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join(""),
      },
      requests: reqPage.items,
      quotations: quotePage.items.map((q) => ({ ...q, status: q.decisionStatus })),
      projects: projPage.items.map((p) => ({ ...p, tasks: [], team: [], stocks: [] })),
      inspections: inspPage.items,
      conversations: threads,
      complaints: cmpPage.items,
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
    if (command.action === "saveRequest") {
      await projectService.createWorkRequest(auth.user.userId, command.values, { mode: "api" });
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

function ClientShellView({ account, data, apply, isDevPreview, clientId, onSwitchAccount, onSignOut }) {
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [overlay, setOverlay] = useState(null);
  const [notice, setNotice] = useState("");
  const [showHomeActivity, setShowHomeActivity] = useState(true);

  const normalizedPath = pathname.replace(/\/$/, "");
  const isUnsupportedPayments = normalizedPath === "/client/payments";
  const destination = destinations.find(([, , suffix]) => "/client" + suffix === normalizedPath);
  const [section, title] = isUnsupportedPayments
    ? ["unsupported-payments", "Supplier Payments Only"]
    : (destination ?? ["unknown", "Page unavailable"]);

  useEffect(() => {
    document.title = title + " · WASLA Client Portal";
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
    <div className="ad-app cl-app" data-collapsed={collapsed}>
      <a className="ad-skip" href="#cl-main">Skip to main content</a>
      <aside className="cl-sidebar"><Navigation collapsed={collapsed} toggle={() => setCollapsed(!collapsed)} /></aside>
      <div className="cl-workspace">
        <header className="cl-top">
          <img className="ws-phone-logo" src={logo} alt="WASLA" width="46" height="38" />
          <button type="button" className="ad-icon cl-menu" onClick={() => open("navigation")} aria-label="Open navigation"><Menu size={21} /></button>
          <nav className="cl-crumb" aria-label="Breadcrumb">
            <Link to="/client">Client Portal</Link>
            <ChevronRight size={14} aria-hidden="true" />
            <strong aria-current="page">{title}</strong>
          </nav>
          <div className="cl-top-actions">
            <button type="button" className="cl-search-trigger" aria-label="Search workspace" onClick={() => open("search")}>
              <Search size={18} aria-hidden="true" /><span>Search workspace</span><kbd>Ctrl K</kbd>
            </button>
            <Link className="ad-icon cl-messages-link" to={pathFor("messages")} aria-label="Messages shortcut">
              <Mail size={20} aria-hidden="true" />
            </Link>
            <button type="button" className="ad-icon cl-bell" onClick={() => open("activity")} aria-label="Workspace activity">
              <Activity size={20} aria-hidden="true" />
            </button>
            <details className="cl-profile" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}>
              <summary aria-label="Client profile menu">
                <span className="cl-avatar">{account.initials}</span>
                <span className="cl-profile-name"><b>{account.name}</b><small>{account.displayRef ?? "Client"}</small></span>
                <ChevronDown size={14} aria-hidden="true" />
              </summary>
              <div>
                <Link to={pathFor("profile")} onClick={(event) => { event.currentTarget.closest("details").open = false; }}>My Profile</Link>
                <Link to={pathFor("settings")} onClick={(event) => { event.currentTarget.closest("details").open = false; }}>Settings</Link>
                {isDevPreview && typeof onSwitchAccount === "function" && (
                  <>
                    <small>Dev preview switcher</small>
                    {clientAccounts.map((item) => (
                      <button
                        type="button"
                        key={item.userId}
                        aria-pressed={item.userId === clientId}
                        onClick={(event) => {
                          event.currentTarget.closest("details").open = false;
                          onSwitchAccount(item.userId);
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
        <main className="cl-main" id="cl-main" tabIndex={-1}>
          <div className="cl-status" role="status" aria-live="polite">{notice && <p>{notice}</p>}</div>
          <div key={String(account.userId) + section} className="cl-content">
            {section === "overview" ? <Overview {...props} /> :
              section === "messages" ? <Messages {...props} /> :
              ["profile", "settings"].includes(section) ? <Account section={section} {...props} /> :
              section === "unsupported-payments" ? (
                <Panel title="Client payments are not supported by WASLA_DB">
                  <div className="ad-detail-body">
                    <p>
                      In the approved SQL Server schema (<code>dbo.Payment</code>), payments are tied strictly to accepted{" "}
                      <code>SupplierOffer</code> records and verifying Administrators. Client-to-WASLA payment records do not exist in this schema.
                    </p>
                    <Link className="ad-primary cl-fit" to="/client">Return to overview</Link>
                  </div>
                </Panel>
              ) :
              section === "unknown" ? <><h1>Page unavailable</h1><Link to="/client">Return to overview</Link></> :
              <Records section={section} title={title} {...props} />}
          </div>
          <footer className="cl-footer">
            <span>WASLA Client Portal</span>
            <span>{isDevPreview ? "Development Schema Preview · In-memory only (not persisted to SQL Server)" : "Connected Workspace · Authoritative Backend"}</span>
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
      {overlay?.kind === "search" && <WorkspaceSearch data={data} close={close} open={open} />}
      {overlay?.kind === "activity" && (
        <Dialog title="Workspace activity summary" close={close} drawer>
          <div className="ad-detail-body">
            <p className="cl-muted">Derived directly from your current requests, quotations, inspections, and complaints.</p>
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
      {overlay && !["navigation", "search", "activity"].includes(overlay.kind) && (
        <ClientDetails key={String(account.userId) + overlay.kind + String(overlay.id ?? "")} {...props} overlay={overlay} close={close} />
      )}
    </div>
  );
}
