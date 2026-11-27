// This page connects the engineer routes, navigation, notifications and isolated demo state.
import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import {
  Bell, Boxes, Building2, CalendarDays, ChevronDown, ChevronRight, ChevronsLeft,
  FileText, LayoutDashboard, ListChecks, Mail, Menu, Search, Settings, UserRound, X,
} from "lucide-react";
import logo from "../../assets/wasla-auth-logo.webp";
import PhoneNavigation from "../../components/PhoneNavigation";
import { Dialog, OpenLink } from "../../components/DashboardUI";
import { dateText } from "../admin/operations";
import { createDemoWorkspace, executeDemoCommand, viewEngineerWorkspace } from "../../services/demoWorkspace";
import { engineers } from "./demoData";
import { Account, Inspections, Materials, Messages, Overview, Projects, Reports, TasksAndCrew } from "./EngineerSections";
import { ENABLE_DEMO_ENGINEER_SWITCHER } from "../../services/demoConfig";
import { notificationTarget } from "./engineerState";
import EngineerDetails from "./EngineerDetails";
import WorkerCompletionReviews from "./WorkerCompletionReviews";
import { useWorkerDemoSession } from "../worker/WorkerDemoSession";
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
  ["Materials & Reporting", [
    ["materials", "Materials & Stock", "/materials", Boxes],
    ["reports", "Progress Reports", "/reports", FileText],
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
    ...data.assignedProjects.map((record) => ({ kind: "projects", record, label: record.name })),
    ...data.tasks.map((record) => ({ kind: "tasks", record, label: `${record.name} (${record.project})` })),
    ...data.inspections.map((record) => ({ kind: "inspections", record, label: record.title })),
    ...data.materialRequests.map((record) => ({ kind: "materialRequests", record, label: `${record.code} · ${record.project}` })),
    ...data.surplusDeclarations.map((record) => ({ kind: "surplus", record, label: record.title })),
    ...data.incomingTransfers.map((record) => ({ kind: "transfers", record, label: record.title })),
    ...data.progressReports.map((record) => ({ kind: "reports", record, label: `${record.projectId} · ${record.summary}` })),
    ...data.conversations.map((record) => ({ kind: "conversations", record, label: `${record.title} · ${record.contact}` })),
  ];
  const matches = term ? rows.filter(({ record, label }) => (record.id + " " + label).toLowerCase().includes(term)).slice(0, 10) : [];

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
                <OpenLink onClick={() => open(kind, record.id)}>{label} · {record.id}</OpenLink>
              </li>
            ))}
          </ul>
        ) : <p role="status">No matching records in your assigned scope.</p>)}
      </div>
    </Dialog>
  );
}

export default function EngineerPage() {
  const { pathname } = useLocation();
  const [state, setState] = useState(() => createDemoWorkspace("engineer"));
  const [engineerId, setEngineerId] = useState(engineers[0].id);
  const [collapsed, setCollapsed] = useState(false);
  const [overlay, setOverlay] = useState(null);
  const [notice, setNotice] = useState("");
  const { state: workerSession } = useWorkerDemoSession();

  const approvedTasks = new Set(workerSession?.completionRequests.filter(request => request.status === "Approved").map(request => request.taskId));
  const data = viewEngineerWorkspace({ ...state, tasks: state.tasks.map(task => approvedTasks.has(task.id) ? { ...task, status: "Completed", done: true } : task) }, engineerId);
  const account = data.engineer;
  const destination = destinations.find(([, , suffix]) => "/engineer" + suffix === pathname.replace(/\/$/, ""));
  const [section, title] = destination ?? ["unknown", "Page unavailable"];
  const unread = data.notifications.filter((item) => item.unread).length;

  useEffect(() => {
    document.title = title + " · WASLA Engineer Portal";
    return () => { document.title = "WASLA"; };
  }, [title]);

  useEffect(() => {
    window.scrollTo(0, 0);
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

  function apply(command, message) {
    const next = executeDemoCommand("engineer", state, engineerId, command);
    setState(next);
    if (message) setNotice(message);
  }

  function switchEngineer(id) {
    setEngineerId(id);
    setOverlay(null);
    setNotice("");
  }

  const close = () => setOverlay(null);
  const setRead = (entry) => {
    if (!notificationTarget(data, entry)) return;
    apply({ action: "notification", id: entry.id });
    open(entry.kind === "messages" ? "conversations" : entry.kind, entry.recordId);
  };
  const props = { account, data, open, pathFor, apply, setRead, preferences: state.preferences[engineerId], notice };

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
            <button
              type="button"
              className="ad-icon ws-portal-bell"
              onClick={() => open("notifications")}
              aria-label={unread ? "Notifications, " + unread + " unread" : "Notifications"}
            >
              <Bell size={20} aria-hidden="true" />
              {unread > 0 && props.preferences?.activity !== false && <i />}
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
                <span className="ws-portal-profile-name"><b>{account.name}</b><small>{account.specialty} engineer</small></span>
                <ChevronDown size={14} aria-hidden="true" />
              </summary>
              <div>
                <Link to={pathFor("profile")} onClick={(event) => { event.currentTarget.closest("details").open = false; }}>My Profile</Link>
                <Link to={pathFor("settings")} onClick={(event) => { event.currentTarget.closest("details").open = false; }}>Settings</Link>
                {ENABLE_DEMO_ENGINEER_SWITCHER && (
                  <>
                    <small>Demo preview switcher (dev only)</small>
                    {engineers.map((item) => (
                      <button
                        type="button"
                        key={item.id}
                        aria-pressed={item.id === engineerId}
                        onClick={(event) => {
                          event.currentTarget.closest("details").open = false;
                          switchEngineer(item.id);
                        }}
                      >
                        {item.name} · {item.specialty}
                      </button>
                    ))}
                    <span className="en-switcher-hint">Disabled when authentication is connected.</span>
                  </>
                )}
              </div>
            </details>
          </div>
        </header>
        <main className="ws-portal-main" id="en-main" tabIndex={-1}>
          <div className="ws-portal-status" role="status" aria-live="polite">{notice && <p>{notice}</p>}</div>
          <div key={engineerId + section} className="ws-portal-content">
            {section === "overview" ? <Overview {...props} /> :
              section === "projects" ? <Projects {...props} /> :
              section === "inspections" ? <Inspections {...props} /> :
              section === "tasks" ? <><TasksAndCrew {...props} /><WorkerCompletionReviews key={engineerId} engineerId={engineerId} /></> :
              section === "materials" ? <Materials {...props} /> :
              section === "reports" ? <Reports {...props} /> :
              section === "messages" ? <Messages {...props} /> :
              ["profile", "settings"].includes(section) ? <Account section={section} {...props} /> :
              <><h1>Page unavailable</h1><Link to="/engineer">Return to overview</Link></>}
          </div>
          <footer className="ws-portal-footer">
            <span>WASLA Engineer Portal</span>
            <span>Demo workspace · Changes reset on refresh · No backend sync</span>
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
      {overlay?.kind === "notifications" && (
        <Dialog title="Notifications" close={close} drawer>
          <div className="ad-detail-body">
            {notice && <p role="status">{notice}</p>}
            {unread > 0 && (
              <button
                type="button"
                className="ad-secondary ws-portal-fit"
                onClick={() => apply({ action: "notifications" }, "All notifications marked as read.")}
              >
                Mark all as read
              </button>
            )}
            <ul className="ws-portal-activity">
              {[...data.notifications].sort((a, b) => b.date.localeCompare(a.date)).map((entry) => (
                <li key={entry.id}>
                  <span className="ws-portal-notice-dot" data-unread={entry.unread} aria-label={entry.unread ? "Unread" : "Read"} />
                  <div>
                    {notificationTarget(data, entry) ? <OpenLink onClick={() => setRead(entry)}>{entry.title}</OpenLink> : <span>{entry.title}</span>}
                    <small>{dateText(entry.date)}</small>
                  </div>
                </li>
              ))}
            </ul>
            {data.notifications.length === 0 && <p className="ad-empty">No notifications in your workspace.</p>}
          </div>
        </Dialog>
      )}
      {overlay && !["navigation", "search", "notifications"].includes(overlay.kind) && (
        <EngineerDetails key={engineerId + overlay.kind + (overlay.id ?? "")} {...props} overlay={overlay} close={close} />
      )}
    </div>
  );
}
