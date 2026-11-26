// This page connects the client routes, navigation and local workspace state.
import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import {
  Bell, Building2, CalendarDays, ChevronDown, ChevronRight, ChevronsLeft, ClipboardList,
  FileCheck2, LayoutDashboard, Mail, Menu, MessageSquareWarning, Search, Settings, UserRound, Wallet, X,
} from "lucide-react";
import logo from "../../assets/wasla-auth-logo.webp";
import PhoneNavigation from "../../components/PhoneNavigation";
import { Dialog, OpenLink } from "../../components/DashboardUI";
import { dateText } from "../admin/operations";
import { accounts } from "./demoData";
import { createDemoWorkspace, executeDemoCommand, viewClientWorkspace } from "../../services/demoWorkspace";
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
  ["Financial", [["payments", "Payments", "/payments", Wallet]]],
  ["Communication", [
    ["messages", "Messages", "/messages", Mail],
    ["complaints", "Complaints", "/complaints", MessageSquareWarning],
  ]],
  ["Account", [["profile", "My Profile", "/profile", UserRound], ["settings", "Settings", "/settings", Settings]]],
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
        <button type="button" className="cl-collapse" onClick={toggle} aria-expanded={!collapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
          <ChevronsLeft size={18} aria-hidden="true" /><span>Collapse sidebar</span>
        </button>
      )}
    </div>
  );
}

function WorkspaceSearch({ data, open, close }) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const rows = ["requests", "inspections", "quotes", "projects", "payments", "conversations", "complaints"]
    .flatMap((kind) => data[kind].map((record) => ({ kind, record, label: record.title ?? record.reference })));
  const matches = term ? rows.filter(({ record, label }) => (record.id + " " + label).toLowerCase().includes(term)).slice(0, 10) : [];
  return (
    <Dialog title="Search workspace" close={close}>
      <div className="ad-detail-body cl-search-dialog">
        <label htmlFor="cl-workspace-search">Search by title or reference</label>
        <input id="cl-workspace-search" autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search your workspace…" />
        {term && (matches.length > 0 ? (
          <ul className="cl-activity">
            {matches.map(({ kind, record, label }) => (
              <li key={record.id}><OpenLink onClick={() => open(kind, record.id)}>{label} · {record.id}</OpenLink></li>
            ))}
          </ul>
        ) : <p role="status">No matching records.</p>)}
      </div>
    </Dialog>
  );
}

export default function ClientPage() {
  const { pathname } = useLocation();
  const [state, setState] = useState(() => createDemoWorkspace("client"));
  const [clientId, setClientId] = useState(accounts[0].id);
  const [collapsed, setCollapsed] = useState(false);
  const [overlay, setOverlay] = useState(null);
  const [notice, setNotice] = useState("");
  const account = accounts.find((item) => item.id === clientId);
  const data = viewClientWorkspace(state, clientId);
  const destination = destinations.find(([, , suffix]) => "/client" + suffix === pathname.replace(/\/$/, ""));
  const [section, title] = destination ?? ["unknown", "Page unavailable"];
  const unread = data.notifications.filter((item) => item.unread).length;

  useEffect(() => {
    document.title = title + " · WASLA Client Portal";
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
    const next = executeDemoCommand("client", state, clientId, command);
    setState(next);
    if (message) setNotice(message);
  }

  function switchAccount(id) {
    setClientId(id);
    setOverlay(null);
    setNotice("");
  }

  const close = () => setOverlay(null);
  const setRead = (entry) => {
    apply({ action: "notification", id: entry.id });
    open(entry.kind === "messages" ? "conversations" : entry.kind, entry.recordId);
  };
  const props = { account, data, open, pathFor, apply, preferences: state.preferences[clientId], notice };

  return (
    <div className="ad-app cl-app" data-collapsed={collapsed}>
      <a className="ad-skip" href="#cl-main">Skip to main content</a>
      <aside className="cl-sidebar"><Navigation collapsed={collapsed} toggle={() => setCollapsed(!collapsed)} /></aside>
      <div className="cl-workspace">
        <header className="cl-top">
          <img className="ws-phone-logo" src={logo} alt="WASLA" width="46" height="38" />
          <button type="button" className="ad-icon cl-menu" onClick={() => open("navigation")} aria-label="Open navigation"><Menu size={21} /></button>
          <nav className="cl-crumb" aria-label="Breadcrumb"><Link to="/client">Client Portal</Link><ChevronRight size={14} aria-hidden="true" /><strong aria-current="page">{title}</strong></nav>
          <div className="cl-top-actions">
            <button type="button" className="cl-search-trigger" aria-label="Search workspace" onClick={() => open("search")}><Search size={18} aria-hidden="true" /><span>Search workspace</span><kbd>Ctrl K</kbd></button>
            <Link className="ad-icon cl-messages-link" to={pathFor("messages")} aria-label="Messages shortcut"><Mail size={20} aria-hidden="true" /></Link>
            <button type="button" className="ad-icon cl-bell" onClick={() => open("notifications")} aria-label={unread ? "Notifications, " + unread + " unread" : "Notifications"}><Bell size={20} aria-hidden="true" />{unread > 0 && props.preferences?.activity !== false && <i />}</button>
            <details className="cl-profile" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}>
              <summary aria-label="Client profile menu">
                <span className="cl-avatar">{account.initials}</span>
                <span className="cl-profile-name"><b>{account.name}</b><small>{account.type} client</small></span>
                <ChevronDown size={14} aria-hidden="true" />
              </summary>
              <div>
                <Link to={pathFor("profile")} onClick={(event) => { event.currentTarget.closest("details").open = false; }}>My Profile</Link>
                <Link to={pathFor("settings")} onClick={(event) => { event.currentTarget.closest("details").open = false; }}>Settings</Link>
                <small>Preview a demo profile</small>
                {accounts.map((item) => (
                  <button type="button" key={item.id} aria-pressed={item.id === clientId}
                    onClick={(event) => {
                      event.currentTarget.closest("details").open = false;
                      switchAccount(item.id);
                    }}>{item.type} · {item.name}</button>
                ))}
              </div>
            </details>
          </div>
        </header>
        <main className="cl-main" id="cl-main" tabIndex={-1}>
          <div className="cl-status" role="status" aria-live="polite">{notice && <p>{notice}</p>}</div>
          <div key={clientId + section} className="cl-content">
            {section === "overview" ? <Overview {...props} /> :
              section === "messages" ? <Messages {...props} /> :
              ["profile", "settings"].includes(section) ? <Account section={section} {...props} /> :
              section === "unknown" ? <><h1>Page unavailable</h1><Link to="/client">Return to overview</Link></> :
              <Records section={section} title={title} {...props} />}
          </div>
          <footer className="cl-footer"><span>WASLA Client Portal</span><span>Demo workspace · Changes reset on refresh</span></footer>
        </main>
      </div>
      <PhoneNavigation items={[
        { label: "Overview", icon: LayoutDashboard, to: pathFor("overview") },
        { label: "Requests", icon: ClipboardList, to: pathFor("requests") },
        { label: "Projects", icon: Building2, to: pathFor("projects") },
      ]} onMenu={() => open("navigation")} menuOpen={overlay?.kind === "navigation"} />
      {overlay?.kind === "navigation" && (
        <Dialog title="Client navigation menu" close={close} drawer customHeader><div className="cl-mobile-nav"><Navigation close={close} /></div></Dialog>
      )}
      {overlay?.kind === "search" && <WorkspaceSearch data={data} close={close} open={open} />}
      {overlay?.kind === "notifications" && (
        <Dialog title="Notifications" close={close} drawer>
          <div className="ad-detail-body">
            {notice && <p role="status">{notice}</p>}
            {unread > 0 && <button type="button" className="ad-secondary cl-fit" onClick={() => apply({ action: "notifications" }, "All notifications marked as read.")}>Mark all as read</button>}
            <ul className="cl-activity">
              {[...data.notifications].sort((a, b) => b.date.localeCompare(a.date)).map((entry) => (
                <li key={entry.id}>
                  <span className="cl-notice-dot" data-unread={entry.unread} aria-label={entry.unread ? "Unread" : "Read"} />
                  <div><OpenLink onClick={() => setRead(entry)}>{entry.title}</OpenLink><small>{dateText(entry.date)}</small></div>
                </li>
              ))}
            </ul>
          </div>
        </Dialog>
      )}
      {overlay && !["navigation", "search", "notifications"].includes(overlay.kind) && (
        <ClientDetails key={clientId + overlay.kind + (overlay.id ?? "")} {...props} overlay={overlay} close={close} />
      )}
    </div>
  );
}
