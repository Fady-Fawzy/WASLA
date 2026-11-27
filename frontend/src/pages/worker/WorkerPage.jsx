// This page connects the worker routes, navigation, notifications and isolated demo state.
import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import {
  Bell, ChevronDown, ChevronRight, ChevronsLeft, ClipboardCheck,
  LayoutDashboard, ListChecks, Mail, Menu, Search, Settings, UserRound, X,
} from "lucide-react";
import logo from "../../assets/wasla-auth-logo.webp";
import PhoneNavigation from "../../components/PhoneNavigation";
import { Dialog, OpenLink } from "../../components/DashboardUI";
import { dateText } from "../admin/operations";
import { ENABLE_DEMO_WORKER_SWITCHER } from "../../services/demoConfig";
import { viewWorkerWorkspace } from "../../services/demoWorkspace";
import { useWorkerDemoSession } from "./WorkerDemoSession";
import { workers } from "./demoData";
import { workerNotificationTarget } from "./workerState";
import { Account, Messages, Overview, Tasks, UpdatesAndObstacles } from "./WorkerSections";
import WorkerDetails from "./WorkerDetails";
import "../../styles/dashboardTokens.css";
import "../../styles/dashboardPrimitives.css";
import "../../styles/portalShell.css";
import "./worker.css";

const navigation = [
  ["Main", [["overview", "Overview", "", LayoutDashboard]]],
  ["My Work", [
    ["tasks", "My Assigned Tasks", "/tasks", ListChecks],
    ["updates", "Daily Work Updates", "/updates", ClipboardCheck],
  ]],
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
    ...data.tasks.map((record) => ({ kind: "tasks", record, label: `${record.name} (${record.project})` })),
    ...data.workUpdates.map((record) => ({ kind: "workUpdates", record, label: `${record.taskId} · ${record.summary}` })),
    ...data.obstacles.map((record) => ({ kind: "obstacles", record, label: `${record.category} · ${record.description}` })),
    ...data.completionRequests.map((record) => ({ kind: "completionRequests", record, label: `${record.taskId} · ${record.status}` })),
    ...data.conversations.map((record) => ({ kind: "conversations", record, label: `${record.title} · ${record.contact}` })),
  ];
  const matches = term ? rows.filter(({ record, label }) => (record.id + " " + label).toLowerCase().includes(term)).slice(0, 10) : [];

  return (
    <Dialog title="Search worker workspace" close={close}>
      <div className="ad-detail-body ws-portal-search-dialog">
        <label htmlFor="wk-workspace-search">Search your assigned tasks and updates</label>
        <input
          id="wk-workspace-search"
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search tasks, updates, obstacles, messages…"
        />
        {term && (matches.length > 0 ? (
          <ul className="ws-portal-activity">
            {matches.map(({ kind, record, label }) => (
              <li key={kind + "-" + record.id}>
                <OpenLink onClick={() => open(kind, record.id)}>{label} · {record.id}</OpenLink>
              </li>
            ))}
          </ul>
        ) : <p role="status">No matching records in your assigned workspace.</p>)}
      </div>
    </Dialog>
  );
}

export default function WorkerPage() {
  if (!ENABLE_DEMO_WORKER_SWITCHER) return (
    <main className="ws-app wk-access-required" style={{ padding: "2rem" }}>
      <h1>Worker access required</h1>
      <p>Worker access requires an authenticated Active account. Backend authentication is not connected yet.</p>
      <Link to="/">Sign in</Link>
    </main>
  );
  return <WorkerDemoPage />;
}

function WorkerDemoPage() {
  const { pathname } = useLocation();
  const { state, workerId, setWorkerId, execute } = useWorkerDemoSession();
  const [collapsed, setCollapsed] = useState(false);
  const [overlay, setOverlay] = useState(null);
  const [notice, setNotice] = useState("");

  const data = viewWorkerWorkspace(state, workerId);
  const account = data.worker;
  const destination = destinations.find(([, , suffix]) => "/worker" + suffix === pathname.replace(/\/$/, ""));
  const [section, title] = destination ?? ["unknown", "Page unavailable"];
  const unread = data.notifications.filter((item) => item.unread).length;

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

  function apply(command, message) {
    execute(workerId, command);
    if (message) setNotice(message);
  }

  function switchWorker(id) {
    if (!ENABLE_DEMO_WORKER_SWITCHER || !workers.some(worker => worker.id === id)) return;
    setWorkerId(id);
    setOverlay(null);
    setNotice("");
  }

  const close = () => setOverlay(null);
  const setRead = (entry) => {
    if (!workerNotificationTarget(data, entry)) return;
    apply({ action: "notification", id: entry.id });
    open(entry.kind, entry.recordId);
  };
  const props = { account, data, open, pathFor, apply, setRead, preferences: state.preferences[workerId], notice };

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
              <summary aria-label="Worker profile menu">
                <span className="ws-portal-avatar">{account.initials}</span>
                <span className="ws-portal-profile-name"><b>{account.name}</b><small>{account.specialty} worker</small></span>
                <ChevronDown size={14} aria-hidden="true" />
              </summary>
              <div>
                <Link to={pathFor("profile")} onClick={(event) => { event.currentTarget.closest("details").open = false; }}>My Profile</Link>
                <Link to={pathFor("settings")} onClick={(event) => { event.currentTarget.closest("details").open = false; }}>Settings</Link>
                {ENABLE_DEMO_WORKER_SWITCHER && (
                  <>
                    <small>Demo preview switcher (dev only)</small>
                    {workers.map((item) => (
                      <button
                        type="button"
                        key={item.id}
                        aria-pressed={item.id === workerId}
                        onClick={(event) => {
                          event.currentTarget.closest("details").open = false;
                          switchWorker(item.id);
                        }}
                      >
                        {item.name} · {item.specialty}
                      </button>
                    ))}
                    <span className="wk-switcher-hint">Disabled when authentication is connected.</span>
                  </>
                )}
              </div>
            </details>
          </div>
        </header>
        <main className="ws-portal-main" id="wk-main" tabIndex={-1}>
          <div className="ws-portal-status" role="status" aria-live="polite">{notice && <p>{notice}</p>}</div>
          <div key={workerId + section} className="ws-portal-content">
            {section === "overview" ? <Overview {...props} /> :
              section === "tasks" ? <Tasks {...props} /> :
              section === "updates" ? <UpdatesAndObstacles {...props} /> :
              section === "messages" ? <Messages {...props} /> :
              ["profile", "settings"].includes(section) ? <Account section={section} {...props} /> :
              <><h1>Page unavailable</h1><Link to="/worker">Return to overview</Link></>}
          </div>
          <footer className="ws-portal-footer">
            <span>WASLA Worker Portal</span>
            <span>Demo workspace · Local session only · No backend sync</span>
            <Link to="/engineer/tasks">Open Engineer demo reviews</Link>
          </footer>
        </main>
      </div>
      <PhoneNavigation
        items={[
          { label: "Overview", icon: LayoutDashboard, to: pathFor("overview") },
          { label: "My Tasks", icon: ListChecks, to: pathFor("tasks") },
          { label: "Updates", icon: ClipboardCheck, to: pathFor("updates") },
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
                    {workerNotificationTarget(data, entry) ? <OpenLink onClick={() => setRead(entry)}>{entry.title}</OpenLink> : <span>{entry.title}</span>}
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
        <WorkerDetails key={workerId + overlay.kind + (overlay.id ?? "")} {...props} overlay={overlay} close={close} />
      )}
    </div>
  );
}
