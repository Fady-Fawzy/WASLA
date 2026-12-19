// This page connects the schema-aligned admin navigation, auth/API gates, overview and local demo state.
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import {
  ArrowRight, Building2, LayoutDashboard, Inbox, Wallet, CalendarDays, CheckCircle2, ChevronDown, ChevronRight, Layers3, X,
} from "lucide-react";
import sitePhoto from "../../assets/construction-sunset.webp";
import WorkspaceGate from "../../components/common/WorkspaceGate";
import { NestedNotFoundPanel, ProtectedRoute } from "../../components/common/ProtectedRoute";
import { Dialog, NOTICE_MS, NavMarker, Panel, ReloadErrorBanner, dialogIsClosing, dismissDialog, focusIsElsewhere } from "../../components/DashboardUI";
import { useAuth } from "../../context/AuthContext";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import {
  accountService,
  complaintService,
  fetchAllPages,
  inspectionService,
  inventoryService,
  messageService,
  paymentService,
  procurementService,
  projectService,
  taskService,
} from "../../services/domains/index";
import { createDemoWorkspace, executeDemoCommand } from "../../services/demoWorkspace";
import AccountPage from "../../components/AccountPage";
import { useAccountExit } from "../../hooks/useAccountExit";
import { useAccountProfile } from "../../hooks/useAccountProfile";
import DashboardHeader, { WorkspaceBrand } from "../../components/DashboardHeader";
import PhoneNavigation from "../../components/PhoneNavigation";
import OperationsBriefing from "./OperationsBriefing";
import { adminProfileFor, buildAdminWorkspace, dispatchAdminCommand } from "./apiWorkspace";
import { EMPTY_MOVEMENT, STALE_SUGGESTION_CODES } from "./movementModel";
import { withPreviewMovement } from "./movementPreview";
import { day } from "./demoData";
import { adminTypeForTitle, buildAdminSearchRows, can, canSeeRecord, dateText, pending, profiles } from "./operations";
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
import { CreateProjectDialog } from "./AdminForms";
import OverviewNavigation from "./OverviewNavigation";
import SiteSchedule from "./SiteSchedule";
import ReviewInbox from "./ReviewInbox";
import { DURATION, enter, leave, markLanding } from "../../utils/motion";
import "../../styles/dashboardTokens.css";
import adminStyles from "./admin.css?inline";
import overviewStyles from "./overview.css?inline";

// The record open in the drawer lives outside the page's own state: opening or closing a drawer then
// re-renders only the drawer layer, never the whole page with its long tables underneath it.
function createSelectionStore() {
  let value = null;
  const listeners = new Set();
  return {
    get: () => value,
    set(next) {
      if (next === value) return;
      value = next;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** Renders `children(selection)`, re-rendering only itself when the open record changes. */
function WithSelection({ store, children }) {
  const selection = useSyncExternalStore(store.subscribe, store.get, store.get);
  return children(selection);
}

function Sidebar({ profile, current, done }) {
  const uid = useId();
  const reduced = useReducedMotion();
  const visible = groups.filter(([group]) => group === "Main" || can(profile, group));
  const currentGroup = visible.find(([, , links]) => links.includes(current))?.[0];
  const [expanded, setExpanded] = useState(currentGroup === "Main" ? null : currentGroup);
  useEffect(() => {
    if (currentGroup && currentGroup !== "Main") {
      setExpanded(currentGroup);
    }
  }, [currentGroup]);
  return (
    <>
      <WorkspaceBrand role="Admin" home="/admin" close={done} />
      <nav aria-label="Admin navigation">
        {visible.map(([group, Icon, links]) => {
          if (group === "Main")
            return (
              <div key={group} className="ad-nav-main">
                <Link to="/admin" aria-current={current === "Overview" ? "page" : undefined} onClick={done ? (event) => dismissDialog(event, done) : undefined}>
                  {current === "Overview" && <NavMarker id={uid + "-marker"} />}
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
                type="button"
                className="wasla-group"
                aria-expanded={isOpen}
                aria-controls={isOpen ? sectionId : undefined}
                onClick={() => setExpanded(isOpen ? null : group)}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{group}</span>
                <ChevronDown size={14} aria-hidden="true" />
              </button>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <m.div
                    id={sectionId}
                    className="ad-children ad-children-motion"
                    initial={reduced ? false : { height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={reduced ? undefined : { height: 0, opacity: 0 }}
                    transition={enter(DURATION.base)}
                  >
                    {links.map((label) => (
                      <Link
                        key={label}
                        to={adminPath(label)}
                        aria-current={label === current ? "page" : undefined}
                        onClick={done ? (event) => dismissDialog(event, done) : undefined}
                      >
                        {label === current && <NavMarker id={uid + "-marker"} />}
                        {label}
                      </Link>
                    ))}
                  </m.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </nav>
      <div className="ad-rail-foot">
        <Layers3 size={16} aria-hidden="true" />
        WASLA Administration
      </div>
    </>
  );
}

export default function AdminPage() {
  const auth = useAuth();
  return (
    <ProtectedRoute expectedRole="Administrator" allowDevUnauthenticated>
      {auth.mode === "api" ? <AdminApiShell auth={auth} /> : <AdminWorkspace auth={auth} />}
    </ProtectedRoute>
  );
}

function AdminApiShell({ auth }) {
  const resource = useAsyncResource(async (signal) => {
    const api = { mode: "api", signal };
    // Names, projects and the lists the forms pick from come from these, so load the most a page
    // allows (100), not the default 20. The lists without a pageSize default to 100 on the server.
    const most = { ...api, pageSize: 100 };
    // Inspections and payments are worked through one by one (confirming bookings, verifying client
    // payments), so every page of them is loaded, not just the first.
    const every = (list) => fetchAllPages((page, pageSize) => list({ ...api, page, pageSize }));
    // Each admin type loads only the lists of its own pages (the server refuses the others); the
    // lookups every page needs (accounts, projects, materials, warehouses) load for everyone.
    const access = adminProfileFor(auth.user);
    const none = Promise.resolve({ items: [], total: 0 });
    const ifCan = (group, load) => (can(access, group) ? load() : none);
    const loads = {
      users: accountService.listAccounts(most),
      projects: projectService.listProjects(most),
      inspections: ifCan("Operations", () => every(inspectionService.listInspections)),
      materials: inventoryService.listMaterials(api),
      warehouses: inventoryService.listWarehouses(api),
      companyRequests: ifCan("Procurement", () => procurementService.listCompanyMaterialRequests(api)),
      payments: every(paymentService.listPayments),
      // The Super Admin receives every complaint, so every page of them is loaded.
      complaints: every(complaintService.listComplaints),
      conversations: messageService.listThreadsForUser(auth.user.userId, api),
      workRequests: ifCan("Operations", () => every(projectService.listWorkRequests)),
      quotations: ifCan("Operations", () => projectService.listQuotations(most)),
      tasks: ifCan("Projects", () => taskService.listTasks(most)),
      supplierOffers: ifCan("Procurement", () => procurementService.listSupplierOffers(api)),
      warehouseStock: ifCan("Inventory", () => inventoryService.listWarehouseStock(api)),
      projectStock: ifCan("Inventory", () => inventoryService.listProjectStock(api)),
      projectRequests: ifCan("Inventory", () => inventoryService.listProjectMaterialRequests(api)),
      transfers: ifCan("Inventory", () => inventoryService.listMaterialTransfers(api)),
    };
    // The suggested movements are not a page of rows, so they load beside the lists (Super and Material Admin only).
    const movementLoad = can(access, "Inventory") ? inventoryService.listMovementSuggestions(api) : Promise.resolve(EMPTY_MOVEMENT);
    const [results, movement] = await Promise.all([Promise.all(Object.values(loads)), movementLoad]);
    // Every load is a page except the conversations, which arrive as a plain list. A page holds at
    // most 100 rows; the lists that have more are named in `truncated`, so reports can say so.
    const keys = Object.keys(loads);
    const truncated = keys.filter((key, i) => !Array.isArray(results[i]) && results[i].total > results[i].items.length);
    return { ...Object.fromEntries(keys.map((key, i) => [key, Array.isArray(results[i]) ? results[i] : results[i].items])), movement, truncated };
  }, [auth.user.userId]);

  const profile = useMemo(() => adminProfileFor(auth.user), [auth.user]);
  const db = useMemo(() => (resource.data ? buildAdminWorkspace(resource.data, profile) : null), [resource.data, profile]);
  const account = useMemo(() => ({ ...auth.user, ...auth.user?.administrator }), [auth.user]);
  const api = useMemo(() => liveAdminApi(auth.user.userId), [auth.user.userId]);

  // Keep the loaded workspace on screen while a reload after an action is in flight.
  if (!db && resource.loading) return <WorkspaceGate kind="loading" />;
  // The full-page gate is only for a first load that failed. A reload that fails after the workspace is
  // already on screen keeps the page (and any open drawer or form) and says so in a banner instead.
  if (resource.error && !db) {
    return (
      <WorkspaceGate
        kind={resource.error.isPendingBackend ? "pending-backend" : "error"}
        detail={resource.error.message}
        secondaryAction={<button type="button" className="ad-secondary" onClick={resource.reload}>Retry connection</button>}
      />
    );
  }
  return (
    <AdminWorkspace
      auth={auth}
      live={{
        db,
        profile,
        account,
        dispatch: (command, state) => dispatchAdminCommand(command, state, api),
        reload: resource.reload,
        reloadError: resource.error,
        reloading: resource.loading,
      }}
    />
  );
}

/**
 * The admin actions the server supports. The frontend validators still ask for the acting admin's
 * ID, so it is filled in here; the server checks it against the session.
 */
function liveAdminApi(userId) {
  const options = { mode: "api" };
  return {
    updateAccountStatus: (id, status) => accountService.updateAccountStatus(id, status, options),
    createStaff: (input) => accountService.createStaffAccount(input, options),
    updateComplaintStatus: (comId, status) => complaintService.updateComplaintStatus(comId, status, options),
    // General and Material Admins file complaints to the Super Admin.
    createComplaint: (input) => complaintService.createComplaint({ ...input, compUserId: userId }, options),
    decidePayment: (payRef, status) => paymentService.verifyPayment(payRef, userId, status, options),
    recordPayment: (input) => paymentService.createPayment({ ...input, adminId: userId }, options),
    decideSupplierOffer: (soId, status) => procurementService.decideSupplierOffer(soId, status, options),
    createWarehouse: (input) => inventoryService.createWarehouse(input, options),
    createTransfer: (input) => inventoryService.createMaterialTransfer({ ...input, adminId: userId }, options),
    setTransferStatus: (mtId, status) => inventoryService.updateMaterialTransferStatus(mtId, status, options),
    setRequestStatus: (pmrId, status) => inventoryService.updateProjectMaterialRequestStatus(pmrId, status, options),
    decideSuggestion: (input) => inventoryService.decideMovementSuggestion(input, options),
    createProject: (input) => projectService.createProject(input, options),
    updateProject: (projectId, patch) => projectService.updateProject(projectId, patch, options),
    sendMessage: (input) => messageService.sendMessage({ ...input, senderId: userId }, options),
    createInspection: (input) => inspectionService.createInspection(input, options),
    confirmInspection: (siId, input) => inspectionService.confirmInspection(siId, input, options),
    createCompanyMaterialRequest: (input) => procurementService.createCompanyMaterialRequest({ ...input, adminId: userId }, options),
    decideWorkRequest: (wrId, decision) => projectService.decideWorkRequest(wrId, decision, options),
    createQuotation: (input) => projectService.createQuotation(userId, input, options),
    updateQuotation: (cqId, patch) => projectService.updateQuotation(cqId, patch, options),
    assignWorker: (workerUserId, input) => taskService.assignWorkerTask(workerUserId, input, options),
  };
}

function adminSearchRows(db, records, profile) {
  return buildAdminSearchRows(db, records, profile);
}

const compactScreen = window.matchMedia("(max-width: 760px)");
function subscribeScreen(listener) {
  compactScreen.addEventListener("change", listener);
  return () => compactScreen.removeEventListener("change", listener);
}
function MobileOverview({ db, profile, records, open, showBrief, jump }) {
  const visit = db.inspections?.filter((item) => item.status === "Scheduled" && item.date >= day())
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  const pendingItems = records.filter(pending);
  const urgentCount = pendingItems.filter((r) => r.priority === "High").length;
  return (
    <div className="ad-mobile-overview">
      {showBrief ? (
        <section className="ad-mobile-hero" aria-label="Operations briefing">
          <img src={sitePhoto} alt="" width="960" height="640" fetchPriority="high" />
          <div className="ad-mobile-hero-body">
            <span className="ad-mobile-eyebrow">
              <CalendarDays size={13} aria-hidden="true" />
              <time dateTime={day()}>{dateText(day())}</time>
              <span>Admin overview</span>
            </span>
            <h1>Back on site.</h1>
            <p>
              {pendingItems.length
                ? `${pendingItems.length} ${pendingItems.length === 1 ? "item is" : "items are"} waiting for your decision.`
                : "You’re all caught up on operational reviews."}
            </p>
            <Link
              className="wasla-primary ad-mobile-hero-cta"
              to={urgentCount ? "/admin?priority=high#decisions" : "/admin#decisions"}
              onClick={() => jump?.("decisions")}
            >
              {urgentCount
                ? `Review ${urgentCount} urgent ${urgentCount === 1 ? "request" : "requests"}`
                : "Review pending queue"}
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
          {can(profile, "Operations") && visit && (
            <Link className="ad-mobile-visit-card" to={adminPath("Site Inspections")}>
              <span className="ad-mobile-visit-icon"><CalendarDays size={18} aria-hidden="true" /></span>
              <span className="ad-mobile-visit-copy">
                <small>Next site inspection · {dateText(visit.date)}</small>
                <strong>{visit.description}</strong>
                <small>{visit.engineer}</small>
              </span>
              <ChevronRight size={18} aria-hidden="true" />
            </Link>
          )}
        </section>
      ) : (
        <header className="ad-mobile-plain-head">
          <h1>Operations overview</h1>
          <time dateTime={day()}>{dateText(day())}</time>
        </header>
      )}

      <Metrics db={db} records={records} profile={profile} />
      <ReviewQueue records={records} open={open} compact />

      {showBrief && can(profile, "Operations") && !visit && (
        <section className="wasla-panel ad-next-visit">
          <header className="ad-panel-head">
            <h2><CalendarDays size={18} aria-hidden="true" /> Next site inspection</h2>
          </header>
          <p className="ad-empty">No upcoming inspections scheduled.</p>
        </section>
      )}
    </div>
  );
}

const PREVIEW_ROLE_KEY = "wasla.previewAdminRole";

function readPreviewRole() {
  try {
    const key = sessionStorage.getItem(PREVIEW_ROLE_KEY);
    return key && Object.hasOwn(profiles, key) ? key : null;
  } catch {
    return null;
  }
}

function writePreviewRole(key) {
  try {
    sessionStorage.setItem(PREVIEW_ROLE_KEY, key);
  } catch {
    // Storage can be unavailable (private browsing); the switch still applies to this page.
  }
}

/**
 * The admin dashboard. Without `live` it runs on local demo data (dev preview). With `live` it renders
 * the API-backed workspace from AdminApiShell and sends actions to the server through `live.dispatch`.
 */
function AdminWorkspace({ auth, live }) {
  const { pathname } = useLocation();
  const navigate = useNavigate(),
    reduced = useReducedMotion();
  const requestExit = useAccountExit();
  const compact = useSyncExternalStore(subscribeScreen, () => compactScreen.matches);
  // In the dev preview the role picked with "Switch role (dev)" survives a reload or a typed address for
  // the rest of the tab session; live mode always uses the signed-in admin's own type.
  const signedInProfileKey = (auth.user?.role === "Administrator" && adminTypeForTitle(auth.user?.administrator?.title)) || "super";
  const initialProfileKey = (!live && readPreviewRole()) || signedInProfileKey;
  // Live mode renders the server's workspace as-is; only preview mode keeps (and edits) its own copy.
  const [demoDb, setDemoDb] = useState(() => (live ? null : createDemoWorkspace("admin"))),
    [profileKey, setProfileKey] = useState(initialProfileKey),
    [selectionStore] = useState(createSelectionStore),
    [mobile, setMobile] = useState(false),
    [notice, setNotice] = useState("");
  // The accepted quotation a "Create project" in its drawer is starting a project from (live only).
  const [projectFrom, setProjectFrom] = useState(null);
  const profileMenu = useRef(null);
  const detailTrigger = useRef(null);
  // The preview derives its suggested movements from its own stock and requests, with the server's rules.
  const previewDb = useMemo(() => (demoDb ? withPreviewMovement(demoDb) : null), [demoDb]);
  const db = live ? live.db : previewDb;
  const profile = live ? live.profile : profiles[profileKey];
  const source = live
    ? live.account
    : db.users.find((user) => user.role === "Administrator" && user.title === profile.role);
  const model = useAccountProfile("Administrator", source);
  const normalizedPath = pathname.replace(/\/$/, "");
  const accountSection = normalizedPath.match(/^\/admin\/(profile|settings|reset-password)$/)?.[1];
  const legacyNotice = legacyUnsupportedPaths[normalizedPath];
  const matchedPage = groups.flatMap((g) => g[2]).find((l) => adminPath(l) === normalizedPath);
  const isUnknownPage = !matchedPage && !legacyNotice && !accountSection;
  const current = accountSection
    ? (accountSection === "profile" ? "My profile" : accountSection === "reset-password" ? "Reset password" : "Settings")
    : matchedPage ?? (legacyNotice ? legacyNotice.title : "Page not found");
  const overview = current === "Overview";
  const permitted =
    overview ||
    Boolean(legacyNotice) ||
    (!isUnknownPage && groups.some(([g, , labels]) => labels.includes(current) && can(profile, g)));
  const records = useMemo(() => db.records.filter((r) => canSeeRecord(profile, r)), [db.records, profile]);
  // The header search rebuilds its index when any of these change, so a new record shows while a query stays typed.
  const searchSource = useMemo(() => [db, records, profile], [db, records, profile]);

  useEffect(() => {
    const target = document.getElementById(window.location.hash.slice(1));
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
    selectionStore.set(null);
    // A link in the phone menu has already started the menu's exit; let it finish rather than cut it off.
    if (!dialogIsClosing()) setMobile(false);
    document.title = current + " · WASLA Admin";
    return () => {
      document.title = "WASLA";
    };
  }, [pathname, current]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);
  function open(type, id, reviewIds) {
    if (!selectionStore.get()) detailTrigger.current = document.activeElement;
    if (notice) setNotice("");
    selectionStore.set({
      type,
      id,
      reviewIds,
    });
  }
  function closeDetails() {
    const trigger = detailTrigger.current;
    selectionStore.set(null);
    if (notice) setNotice("");
    requestAnimationFrame(() => {
      // Back to the row that opened the drawer, unless the person has already moved on to something else.
      if (focusIsElsewhere(document.querySelector("dialog[data-closing]"))) return;
      const fallback = document.getElementById("decisions") ?? document.getElementById("admin-content");
      (trigger?.isConnected ? trigger : fallback)?.focus({ preventScroll: true });
    });
  }
  /**
   * Runs an admin action: preview mode applies it to the local demo state; live mode sends it to the
   * server and reloads. Resolves once it is saved, and rejects with the reason it wasn't (including
   * actions the server can't do yet), so the caller can show why.
   */
  async function runCommand(command, previewNotice) {
    if (!live) {
      setDemoDb(executeDemoCommand("admin", db, profile, command));
      if (previewNotice) setNotice(previewNotice);
      return;
    }
    let message;
    try {
      message = await live.dispatch(command, db);
    } catch (problem) {
      // A suggestion that changed or went away means the queue on screen is stale: reload it, then report.
      if (STALE_SUGGESTION_CODES.includes(problem?.code)) await live.reload().catch(() => {});
      throw problem;
    }
    if (!message) return; // Nothing was saved, so there is nothing to reload.
    // Wait for the fresh data, so the action's buttons stay disabled until the saved record is on screen,
    // and the success message never sits above a record that still shows its old state.
    await live.reload();
    setNotice(message);
  }
  function commit(id, action, offer) {
    return runCommand({ id, action, offer }, id + " updated.");
  }
  function jump(id) {
    if (!overview) navigate("/admin");
    requestAnimationFrame(() => {
      const target = document.getElementById(id);
      if (target) {
        target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
        target.focus({ preventScroll: true });
        markLanding(target);
      }
    });
  }
  return (
    <div className="ad-app">
      {/* Admin selectors apply only while its workspace is mounted. */}
      <style>{adminStyles}</style>
      <style>{overviewStyles}</style>
      <a className="ad-skip" href="#admin-content">
        Skip to main content
      </a>
      <aside className="wasla-sidebar">
        <Sidebar key={profileKey} current={current} profile={profile} />
      </aside>
      {mobile && (
        <Dialog drawer customHeader title="Navigation" close={() => setMobile(false)}>
          <div className="ad-mobile-nav">
            <Sidebar
              key={profileKey}
              current={current}
              profile={profile}
              done={() => setMobile(false)}
            />
          </div>
        </Dialog>
      )}
      <div className="ad-workspace">
        <DashboardHeader
          key={profileKey} workspace="Admin" home="/admin" title={current}
          getRows={() => adminSearchRows(db, records, profile)} searchSource={searchSource} open={open} searchLimit={8}
          onNavigation={() => setMobile(true)} messagesTo={can(profile, "Communication") ? adminPath("Messages") : undefined}
          activityLabel="Open review inbox" onActivity={() => open("inbox", "reviews")} hasActivity={records.some(pending)}
          profile={{ ...model.account, subtitle: profile.role }} profileLabel="Profile menu" profileRef={profileMenu}
        >
            <Link to="/admin/profile" onClick={() => { profileMenu.current.open = false; }}>My profile</Link>
            <Link to="/admin/settings" onClick={() => { profileMenu.current.open = false; }}>Settings</Link>
            {auth.isDevPreview && (
              <>
                <strong>Switch role (dev)</strong>
                {Object.entries(profiles).map(([key, p]) => (
                  <button
                    type="button"
                    key={key}
                    aria-pressed={key === profileKey}
                    onClick={() => requestExit(() => {
                      setProfileKey(key);
                      writePreviewRole(key);
                      selectionStore.set(null);
                      setNotice("");
                      profileMenu.current.open = false;
                      navigate("/admin");
                    })}
                  >
                    {p.name}
                    <small>{p.role}</small>
                  </button>
                ))}
              </>
            )}
            {auth.user ? (
              <button
                type="button"
                onClick={() => requestExit(async () => {
                  if (profileMenu.current) profileMenu.current.open = false;
                  await auth.signOut();
                  navigate("/", { replace: true });
                })}
              >
                Sign out
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (profileMenu.current) profileMenu.current.open = false;
                  navigate("/");
                }}
              >
                Return to sign in
              </button>
            )}
        </DashboardHeader>
        <main id="admin-content" tabIndex={-1} className="wasla-main">
          {live?.reloadError && <ReloadErrorBanner message={live.reloadError.message} retry={live.reload} busy={live.reloading} />}
          {!overview && !accountSection && (
            <div className="ad-page-line">
              <span>
                <i aria-hidden="true" />
                Operations workspace
              </span>
              <time dateTime={day()}>
                <CalendarDays size={14} aria-hidden="true" />
                {dateText(day())}
              </time>
            </div>
          )}
          {accountSection ? <AccountPage key={profileKey + accountSection} section={accountSection} model={model} /> : overview && compact ? <MobileOverview db={db} profile={profile} records={records} open={open} showBrief={model.showHomeActivity} jump={jump} /> : overview ? (
            <>
              {model.showHomeActivity ? (
                <OperationsBriefing db={db} profile={profile} records={records} jump={jump} open={open} />
              ) : (
                <h1>Operations overview</h1>
              )}
              <OverviewNavigation profile={profile} />
              <div className="wasla-stack">
                <div className={"ad-daily-grid" + (can(profile, "Projects") ? " with-schedule" : "")}>
                  <ReviewQueue key={profileKey} records={records} open={open} />
                  {can(profile, "Projects") && <SiteSchedule db={db} open={open} />}
                  <Metrics db={db} records={records} profile={profile} />
                </div>
                {can(profile, "Projects") && <Projects db={db} open={open} />}
                {can(profile, "Inventory") && <Inventory db={db} open={open} />}
                {can(profile, "Procurement") && <Procurement db={db} open={open} />}
                {can(profile, "Finance") && <Finance db={db} open={open} profile={profile} />}
                {can(profile, "Communication") && <Communication db={db} open={open} profile={profile} />}
                {can(profile, "Management") && <Reports db={db} profile={profile} />}
              </div>
            </>
          ) : legacyNotice ? (
            <>
              <h1>{legacyNotice.title}</h1>
              <div className="wasla-stack">
                <Panel title="Section unavailable">
                  <div className="ad-detail-body">
                    <p className="ad-empty">{legacyNotice.message}</p>
                    <Link className="wasla-primary ws-nested-action" to={legacyNotice.targetPath}>{legacyNotice.targetLabel}</Link>
                  </div>
                </Panel>
              </div>
            </>
          ) : isUnknownPage ? (
            <NestedNotFoundPanel homeTo="/admin" homeLabel="Return to Admin overview" />
          ) : (
            <>
              <h1>{current}</h1>
              <div className="wasla-stack">
                {permitted ? (
                  <Module
                    key={current + profileKey}
                    name={current}
                    db={db}
                    open={open}
                    profile={profile}
                    live={Boolean(live)}
                    command={(command) =>
                      runCommand(
                        command,
                        command.action === "setAccountStatus" ? `Account #${command.id} set to ${command.status}.` : command.previewNotice ?? "",
                      )
                    }
                  />
                ) : (
                  <Panel title="403 · Section restricted">
                    <div className="ad-detail-body">
                      <p className="ad-empty">
                        This section is unavailable for your current administrator permissions.
                      </p>
                      <Link className="wasla-primary ws-nested-action" to="/admin">Return to overview</Link>
                    </div>
                  </Panel>
                )}
              </div>
            </>
          )}
          <footer className="wasla-footer">
            WASLA Administration <span>© {new Date().getFullYear()} WASLA</span>
          </footer>
        </main>
      </div>
      <WithSelection store={selectionStore}>
        {(selection) => (
          <>
            <PhoneNavigation
              items={[
                { label: "Overview", icon: LayoutDashboard, to: adminPath("Overview") },
                ...(can(profile, "Projects")
                  ? [{ label: "Projects", icon: Building2, to: adminPath("Projects") }]
                  : can(profile, "Finance")
                    ? [{ label: "Payments", icon: Wallet, to: adminPath("Payments") }]
                    : []),
                { label: "Review inbox", icon: Inbox, onClick: () => open("inbox", "reviews"), expanded: selection?.type === "inbox", count: records.filter(pending).length },
              ]}
              onMenu={() => setMobile(true)}
              menuOpen={mobile}
            />
            {selection?.type === "inbox" ? (
              <ReviewInbox records={records} open={open} close={closeDetails} />
            ) : (
              selection && (
                <Details
                  selection={selection}
                  open={open}
                  db={db}
                  profile={profile}
                  onClose={closeDetails}
                  commit={commit}
                  notice={notice}
                  onCreateProject={live ? (quotation) => { selectionStore.set(null); setProjectFrom(quotation); } : undefined}
                />
              )
            )}
            {!selection && <AdminToast notice={notice} reduced={reduced} onDismiss={() => setNotice("")} />}
          </>
        )}
      </WithSelection>
      {projectFrom && (
        <CreateProjectDialog db={db} quotation={projectFrom} command={(command) => runCommand(command)} close={() => setProjectFrom(null)} />
      )}
    </div>
  );
}

/** The admin "saved" toast: same icon, timing and dismiss button as the portals’ notice banner. */
function AdminToast({ notice, reduced, onDismiss }) {
  return (
        <div role="status" aria-live="polite" className="ad-toast-region">
          <AnimatePresence>
            {notice && (
              <m.div
                key={notice}
                className="ad-toast"
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1, transition: enter(DURATION.slow) }}
                exit={reduced ? { opacity: 0, transition: leave() } : { opacity: 0, y: 8, scale: 0.98, transition: leave() }}
              >
                <CheckCircle2 size={16} aria-hidden="true" />
                <span>{notice}</span>
                <button type="button" className="ws-notice-close" aria-label="Dismiss notice" onClick={onDismiss}>
                  <X size={15} aria-hidden="true" />
                </button>
              </m.div>
            )}
          </AnimatePresence>
        </div>
  );
}
