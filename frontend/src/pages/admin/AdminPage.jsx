// This page connects the schema-aligned admin navigation, auth/API gates, overview and local demo state.
import { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { motion, useReducedMotion } from "motion/react";
import {
  Bell,
  Building2,
  LayoutDashboard,
  Inbox,
  Wallet,
  CalendarDays,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Layers3,
  X,
  Mail,
  Menu,
  Search,
} from "lucide-react";
import WorkspaceGate from "../../components/common/WorkspaceGate";
import { Dialog, Panel } from "../../components/DashboardUI";
import { useAuth } from "../../context/AuthContext";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import {
  accountService,
  complaintService,
  inspectionService,
  inventoryService,
  messageService,
  paymentService,
  procurementService,
  projectService,
} from "../../services/domains/index";
import { createDemoWorkspace, executeDemoCommand } from "../../services/demoWorkspace";
import logo from "../../assets/wasla-auth-logo.webp";
import PhoneNavigation from "../../components/PhoneNavigation";
import OperationsBriefing from "./OperationsBriefing";
import { clients, day, kinds, materials, staff, suppliers } from "./demoData";
import { can, dateText, pending, profiles } from "./operations";
import { adminPath, groups, legacyUnsupportedPaths } from "./navigation";
import { ReviewQueue } from "./Reviews";
import {
  Metrics,
  Projects,
  Inventory,
  Procurement,
  Finance,
  Communication,
} from "./OverviewPanels";
import Reports from "./Reports";
import { Module } from "./Modules";
import { Details } from "./Details";
import OverviewNavigation from "./OverviewNavigation";
import SiteSchedule from "./SiteSchedule";
import ReviewInbox from "./ReviewInbox";
import "./admin.css";
import "./overview.css";

function Sidebar({ profile, current, done }) {
  const uid = useId();
  const visible = groups.filter(([group]) => group === "Main" || can(profile, group));
  const currentGroup = visible.find(([, , links]) => links.includes(current))?.[0];
  const [expanded, setExpanded] = useState(currentGroup === "Main" ? null : currentGroup);
  return (
    <>
      <header className="ad-brand">
        <Link to="/admin" onClick={done} aria-label="WASLA administration overview">
          <img src={logo} width="108" height="72" alt="" />
          <span>
            Admin
            <br />
            workspace
          </span>
        </Link>
        {done && (
          <button className="ad-nav-close" aria-label="Close navigation" onClick={done}>
            <X size={19} />
          </button>
        )}
      </header>
      <nav aria-label="Admin navigation">
        {visible.map(([group, Icon, links]) => {
          if (group === "Main")
            return (
              <div key={group} className="ad-nav-main">
                <Link to="/admin" aria-current={current === "Overview" ? "page" : undefined} onClick={done}>
                  <Icon size={18} aria-hidden="true" />
                  Overview
                </Link>
              </div>
            );
          const isOpen = expanded === group;
          const sectionId = uid + "-" + group;
          return (
            <div
              key={group}
              className="ad-nav-section"
              data-open={isOpen}
              data-current={currentGroup === group}
            >
              <button
                className="ad-group"
                aria-expanded={isOpen}
                aria-controls={sectionId}
                onClick={() => setExpanded(isOpen ? null : group)}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{group}</span>
                <ChevronDown size={14} aria-hidden="true" />
              </button>
              <div id={sectionId} className="ad-children" hidden={!isOpen}>
                {links.map((label) => (
                  <Link
                    key={label}
                    to={adminPath(label)}
                    aria-current={label === current ? "page" : undefined}
                    onClick={done}
                  >
                    {label}
                  </Link>
                ))}
              </div>
            </div>
          );
        })}
      </nav>
      <div className="ad-rail-foot">
        <Layers3 size={16} aria-hidden="true" />
        Demo workspace
      </div>
    </>
  );
}

function GlobalSearch({ projects, records, profile, open }) {
  const [query, setQuery] = useState(""),
    [focus, setFocus] = useState(false);
  const searchRef = useRef(null);
  const phoneSearchButton = useRef(null);
  const [phoneSearchOpen, setPhoneSearchOpen] = useState(false);
  useEffect(() => {
    if (phoneSearchOpen) searchRef.current.focus();
  }, [phoneSearchOpen]);
  useEffect(() => {
    function shortcut(e) {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        if (window.matchMedia("(max-width: 650px)").matches) setPhoneSearchOpen(true);
        searchRef.current.focus();
        searchRef.current.select();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  const rows = [
    ...(can(profile, "Projects") ? projects.map((p) => ["project", p.id, p.name]) : []),
    ...records.map((r) => ["record", r.id, r.title + " · " + r.who]),
    ...(can(profile, "People")
      ? [
          ...clients.map((c) => ["client", c.name, c.address]),
          ...staff.map((s) => ["staff", s.name, `${s.role} · ${s.specialty}`]),
          ...suppliers.map((s) => ["supplier", s.name, `${s.taxRegNo} · ${s.address}`]),
        ]
      : []),
    ...(can(profile, "Inventory") ? materials.map((m) => ["material", m.code, m.name]) : []),
  ];
  const searchTerm = query.trim().toLowerCase();
  const results = rows
    .filter((r) => r.slice(1).join(" ").toLowerCase().includes(searchTerm))
    .slice(0, 8);
  function choose(row) {
    if (phoneSearchOpen && window.matchMedia("(max-width: 650px)").matches) {
      phoneSearchButton.current.focus();
    }
    open(row[0], row[1]);
    setQuery("");
    setFocus(false);
    setPhoneSearchOpen(false);
  }
  function closePhoneSearch() {
    setPhoneSearchOpen(false);
    setFocus(false);
    phoneSearchButton.current?.focus();
  }
  return (
    <>
      <button type="button" ref={phoneSearchButton} className="ad-icon ws-phone-search"
        aria-label="Search workspace" aria-expanded={phoneSearchOpen} aria-controls="ad-workspace-search"
        onClick={() => phoneSearchOpen ? closePhoneSearch() : setPhoneSearchOpen(true)}>
        {phoneSearchOpen ? <X size={19} aria-hidden="true" /> : <Search size={19} aria-hidden="true" />}
      </button>
      <div
        className="ad-search"
        id="ad-workspace-search"
        data-expanded={phoneSearchOpen}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            if (phoneSearchOpen && window.matchMedia("(max-width: 650px)").matches) {
              closePhoneSearch();
              return;
            }
            searchRef.current.focus();
            setFocus(false);
            return;
          }
          if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
          const buttons = [...e.currentTarget.querySelectorAll(".ad-search-results button")];
          if (!buttons.length) return;
          e.preventDefault();
          const index = buttons.indexOf(document.activeElement);
          if (e.key === "ArrowUp" && index <= 0) searchRef.current.focus();
          else buttons[Math.min(buttons.length - 1, index + (e.key === "ArrowDown" ? 1 : -1))].focus();
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setFocus(false);
        }}
      >
        <Search size={16} />
        <input
          aria-label="Search workspace"
          name="workspace-search"
          autoComplete="off"
          spellCheck={false}
          ref={searchRef}
          placeholder="Search workspace…"
          value={query}
          onFocus={() => setFocus(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setFocus(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && focus && searchTerm && results[0]) {
              e.preventDefault();
              choose(results[0]);
            }
          }}
        />
        <kbd aria-hidden="true">Ctrl K</kbd>
        {focus && searchTerm && (
          <div className="ad-search-results">
            {results.length ? (
              results.map((r) => (
                <button key={r[0] + r[1]} onClick={() => choose(r)}>
                  <strong>{r[1]}</strong>
                  <small>{r[2]}</small>
                </button>
              ))
            ) : (
              <p>No matching records.</p>
            )}
          </div>
        )}
      </div>
    </>
  );
}

export default function AdminPage() {
  const auth = useAuth();

  if (auth.mode === "api") {
    if (auth.status === "loading") return <WorkspaceGate kind="loading" />;
    if (auth.status !== "authenticated" || !auth.user) return <WorkspaceGate kind="sign-in-required" detail={auth.error || undefined} />;
    if (auth.user.accStatus === "Pending") return <WorkspaceGate kind="pending-account" />;
    if (auth.user.accStatus === "Inactive") return <WorkspaceGate kind="inactive-account" />;
    if (auth.user.role !== "Administrator") return <WorkspaceGate kind="role-restricted" />;
    return <AdminApiShell auth={auth} />;
  }

  if (auth.user?.accStatus === "Pending") return <WorkspaceGate kind="pending-account" />;
  if (auth.user?.accStatus === "Inactive") return <WorkspaceGate kind="inactive-account" />;
  return <AdminPreviewShell auth={auth} />;
}

function AdminApiShell({ auth }) {
  const resource = useAsyncResource(async (signal) => {
    const [accounts, projPage, inspPage, matPage, warPage, cmrPage, payPage, cmpPage, threads] = await Promise.all([
      accountService.listAccounts({ mode: "api", signal }),
      projectService.listProjects({ mode: "api", signal }),
      inspectionService.listInspections({ mode: "api", signal }),
      inventoryService.listMaterials({ mode: "api", signal }),
      inventoryService.listWarehouses({ mode: "api", signal }),
      procurementService.listCompanyMaterialRequests({ mode: "api", signal }),
      paymentService.listPayments({ mode: "api", signal }),
      complaintService.listComplaints({ mode: "api", signal }),
      messageService.listThreadsForUser(auth.user.userId, { mode: "api", signal }),
    ]);
    return {
      users: accounts.items,
      projects: projPage.items,
      inspections: inspPage.items,
      materials: matPage.items,
      warehouses: warPage.items,
      companyRequests: cmrPage.items,
      payments: payPage.items,
      complaints: cmpPage.items,
      conversations: threads,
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
  return <WorkspaceGate kind="pending-backend" detail="Connected endpoints await full admin mutation handlers." />;
}

function AdminPreviewShell({ auth }) {
  const { pathname } = useLocation();
  const navigate = useNavigate(),
    reduced = useReducedMotion();
  const initialProfileKey = auth.user?.role === "Administrator" && auth.user?.administrator?.department === "Finance" ? "finance" : "ceo";
  const [db, setDb] = useState(() => createDemoWorkspace("admin")),
    [profileKey, setProfileKey] = useState(initialProfileKey),
    [selection, setSelection] = useState(null),
    [mobile, setMobile] = useState(false),
    [notice, setNotice] = useState("");
  const profileMenu = useRef(null);
  const detailTrigger = useRef(null);
  const profile = profiles[profileKey];
  const normalizedPath = pathname.replace(/\/$/, "");
  const legacyNotice = legacyUnsupportedPaths[normalizedPath];
  const current =
    groups.flatMap((g) => g[2]).find((l) => adminPath(l) === normalizedPath) ?? (legacyNotice ? legacyNotice.title : "Unknown page");
  const overview = current === "Overview";
  const permitted = overview || Boolean(legacyNotice) || groups.some(([g, , labels]) => labels.includes(current) && can(profile, g));
  const records = db.records.filter((r) => kinds[r.kind] && can(profile, kinds[r.kind][1]));

  useEffect(() => {
    const target = document.getElementById(window.location.hash.slice(1));
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
    setSelection(null);
    setMobile(false);
    document.title = current + " · WASLA Admin";
    return () => {
      document.title = "WASLA";
    };
  }, [current]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4200);
    return () => clearTimeout(timer);
  }, [notice]);
  function open(type, id, reviewIds) {
    if (!selection) detailTrigger.current = document.activeElement;
    setNotice("");
    setSelection({
      type,
      id,
      reviewIds,
      person: type === "staff" ? (db.users ?? staff).find((s) => s.name === id) : undefined,
    });
  }
  function closeDetails() {
    const trigger = detailTrigger.current;
    setSelection(null);
    requestAnimationFrame(() => {
      const fallback = document.getElementById("decisions") ?? document.getElementById("admin-content");
      (trigger?.isConnected ? trigger : fallback)?.focus({ preventScroll: true });
    });
  }
  function commit(id, action, offer) {
    setDb(executeDemoCommand("admin", db, profile, { id, action, offer }));
    setNotice(id + " updated in the local demo.");
  }
  function jump(id) {
    if (!overview) navigate("/admin");
    requestAnimationFrame(() =>
      document
        .getElementById(id)
        ?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" }),
    );
  }
  return (
    <div className="ad-app">
      <a className="ad-skip" href="#admin-content">
        Skip to main content
      </a>
      <aside className="ad-sidebar">
        <Sidebar key={current + profileKey} current={current} profile={profile} />
      </aside>
      {mobile && (
        <Dialog drawer customHeader title="Navigation" close={() => setMobile(false)}>
          <div className="ad-mobile-nav">
            <Sidebar
              key={current + profileKey}
              current={current}
              profile={profile}
              done={() => setMobile(false)}
            />
          </div>
        </Dialog>
      )}
      <div className="ad-workspace">
        <header className="ad-top">
          <img className="ws-phone-logo" src={logo} alt="WASLA" width="46" height="38" />
          <button className="ad-icon ad-menu" aria-label="Open navigation" onClick={() => setMobile(true)}>
            <Menu size={20} />
          </button>
          <div className="ad-crumb">
            <span>Admin</span> <ChevronRight size={14} aria-hidden="true" /> <strong>{current}</strong>
          </div>
          <GlobalSearch key={profileKey} projects={db.projects} records={records} profile={profile} open={open} />
          <div className="ad-top-actions">
            {can(profile, "Communication") && (
              <Link className="ad-icon" aria-label="Open messages" to={adminPath("Messages")}>
                <Mail size={18} />
              </Link>
            )}
            <button
              className="ad-icon ad-bell"
              aria-label="Open review inbox"
              aria-haspopup="dialog"
              onClick={() => open("inbox", "reviews")}
            >
              <Bell size={18} />
              {records.some(pending) && <i />}
            </button>
            <details ref={profileMenu} className="ad-profile">
              <summary aria-label="Profile menu">
                <span>{profile.initials}</span>
                <div>
                  <b>{profile.name}</b>
                  <small>{profile.role}</small>
                </div>
                <ChevronDown size={14} />
              </summary>
              <div>
                <strong>Preview a demo role</strong>
                {Object.entries(profiles).map(([key, p]) => (
                  <button
                    key={key}
                    onClick={() => {
                      setProfileKey(key);
                      setSelection(null);
                      setNotice("");
                      profileMenu.current.open = false;
                      navigate("/admin");
                    }}
                  >
                    {p.name}
                    <small>{p.role}</small>
                  </button>
                ))}
                {auth.user && (
                  <button
                    onClick={() => {
                      profileMenu.current.open = false;
                      auth.signOut();
                    }}
                  >
                    Sign out
                  </button>
                )}
              </div>
            </details>
          </div>
        </header>
        <main id="admin-content" tabIndex={-1} className="ad-main">
          {!overview && (
            <div className="ad-page-line">
              <span>
                <i />
                Demo workspace
              </span>
              <time dateTime={day()}>
                <CalendarDays size={14} />
                {dateText(day())}
              </time>
            </div>
          )}
          {overview ? (
            <>
              <OperationsBriefing db={db} profile={profile} records={records} jump={jump} open={open} />
              <OverviewNavigation profile={profile} />
              <motion.div
                className="ad-stack"
                initial={reduced ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
              >
                <div className={"ad-daily-grid" + (can(profile, "Projects") ? " with-schedule" : "")}>
                  <ReviewQueue key={profileKey} records={records} open={open} />
                  {can(profile, "Projects") && <SiteSchedule db={db} open={open} />}
                  <Metrics db={db} records={records} profile={profile} />
                </div>
                {can(profile, "Projects") && <Projects db={db} open={open} />}
                {can(profile, "Inventory") && <Inventory db={db} open={open} />}
                {can(profile, "Procurement") && <Procurement db={db} open={open} />}
                {can(profile, "Finance") && <Finance db={db} open={open} />}
                {can(profile, "Communication") && <Communication db={db} open={open} />}
                {can(profile, "Management") && <Reports db={db} />}
              </motion.div>
            </>
          ) : legacyNotice ? (
            <>
              <h1>{legacyNotice.title}</h1>
              <Panel title="Schema boundary notice">
                <div className="ad-detail-body">
                  <p className="ad-empty">{legacyNotice.message}</p>
                  <Link className="ad-primary" to={legacyNotice.targetPath}>{legacyNotice.targetLabel}</Link>
                </div>
              </Panel>
            </>
          ) : (
            <>
              <h1>{current}</h1>
              <div className="ad-stack">
                {permitted ? (
                  <Module
                    key={current + profileKey}
                    name={current}
                    db={db}
                    open={open}
                    profile={profile}
                    command={(command) => {
                      const next = executeDemoCommand("admin", db, profile, command);
                      setDb(next);
                      if (command.action === "setAccountStatus") {
                        setNotice(`Account #${command.id} set to ${command.status}.`);
                      }
                    }}
                  />
                ) : (
                  <p className="ad-empty">
                    This page is unavailable for this demo profile.{" "}
                    <Link to="/admin">Return to overview</Link>
                  </p>
                )}
              </div>
            </>
          )}
          <footer className="ad-footer">
            WASLA Administration <span>Development Schema Preview · In-memory only (not persisted to SQL Server)</span>
          </footer>
        </main>
      </div>
      <PhoneNavigation
        items={[
          { label: "Overview", icon: LayoutDashboard, to: adminPath("Overview") },
          ...(can(profile, "Projects")
            ? [{ label: "Projects", icon: Building2, to: adminPath("Projects") }]
            : can(profile, "Finance")
              ? [{ label: "Payments", icon: Wallet, to: adminPath("Payments") }]
              : []),
          { label: "Review inbox", icon: Inbox, onClick: () => open("inbox", "reviews"), expanded: selection?.type === "inbox" },
        ]}
        onMenu={() => setMobile(true)}
        menuOpen={mobile}
      />
      {selection?.type === "inbox" ? (
        <ReviewInbox records={records} open={open} close={closeDetails} />
      ) : (
        selection && (
          <Details
            key={selection.type + selection.id}
            selection={selection}
            open={open}
            db={db}
            onClose={closeDetails}
            commit={commit}
            notice={notice}
          />
        )
      )}
      {!selection && (
        <div role="status" className={notice ? "ad-toast" : "ad-sr"}>
          {notice && <CheckCheck size={16} />}
          {notice}
        </div>
      )}
    </div>
  );
}
