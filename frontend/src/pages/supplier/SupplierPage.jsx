// This page connects schema-aligned Supplier routes, auth/API gating, navigation and state.
import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import {
  Activity, ChevronDown, ChevronRight, ChevronsLeft, Coins, FileCheck2,
  LayoutDashboard, Mail, Menu, MessageSquareWarning, PackageSearch, Search, Settings, UserRound, X,
} from "lucide-react";
import logo from "../../assets/wasla-auth-logo.webp";
import PhoneNavigation from "../../components/PhoneNavigation";
import WorkspaceGate from "../../components/common/WorkspaceGate";
import { Dialog, OpenLink, Panel } from "../../components/DashboardUI";
import { useAuth } from "../../context/AuthContext";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { dateText } from "../admin/operations";
import { ENABLE_DEMO_SUPPLIER_SWITCHER } from "../../services/demoConfig";
import {
  accountService,
  complaintService,
  inventoryService,
  messageService,
  paymentService,
  procurementService,
} from "../../services/domains/index";
import { createDemoWorkspace, executeDemoCommand, viewSupplierWorkspace } from "../../services/demoWorkspace";
import { supplierAccounts } from "./demoData";
import { Account, CompanyRequests, Complaints, Messages, Offers, Overview, Payments } from "./SupplierSections";
import SupplierDetails from "./SupplierDetails";
import "../../styles/dashboardTokens.css";
import "../../styles/dashboardPrimitives.css";
import "../../styles/portalShell.css";
import "./supplier.css";

const navigation = [
  ["Main", [["overview", "Overview", "", LayoutDashboard]]],
  ["Procurement", [
    ["requests", "Company Requests", "/requests", PackageSearch],
    ["offers", "My Offers", "/offers", FileCheck2],
    ["payments", "Payments", "/payments", Coins],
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
const pathFor = (section) => "/supplier" + (destinations.find(([id]) => id === section)?.[2] ?? "");

function Navigation({ close, collapsed, toggle }) {
  return (
    <div className="ws-portal-nav-wrap">
      <div className="ws-portal-brand">
        <Link to="/supplier" onClick={close} aria-label="WASLA supplier overview">
          <img src={logo} alt="" width={66} height={48} />
          <span>Supplier Portal</span>
        </Link>
        {close && <button type="button" className="ad-icon" onClick={close} aria-label="Close navigation"><X size={20} /></button>}
      </div>
      <nav aria-label="Supplier navigation">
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
    ...data.companyRequests.map((record) => ({ kind: "requests", record, label: `${record.displayRef} · ${record.warehouseName}` })),
    ...data.offers.map((record) => ({ kind: "offers", record, label: `${record.displayRef} · ${record.companyRequestRef}` })),
    ...data.payments.map((record) => ({ kind: "payments", record, label: `${record.payRef} · ${record.offerRef}` })),
    ...data.complaints.map((record) => ({ kind: "complaints", record, label: `${record.subject} · ${record.displayRef}` })),
    ...data.conversations.map((record) => ({ kind: "conversations", record, label: `${record.title} · ${record.contact}` })),
  ];
  const matches = term ? rows.filter(({ record, label }) => `${record.id} ${label}`.toLowerCase().includes(term)).slice(0, 10) : [];

  return (
    <Dialog title="Search supplier workspace" close={close}>
      <div className="ad-detail-body ws-portal-search-dialog">
        <label htmlFor="sp-workspace-search">Search requests, offers, payments, and messages</label>
        <input
          id="sp-workspace-search"
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search CMRs, offers, payment refs…"
        />
        {term && (matches.length > 0 ? (
          <ul className="ws-portal-activity">
            {matches.map(({ kind, record, label }) => (
              <li key={kind + "-" + record.id}>
                <OpenLink onClick={() => open(kind, record.id)}>{label}</OpenLink>
              </li>
            ))}
          </ul>
        ) : <p role="status">No matching records in your supplier workspace.</p>)}
      </div>
    </Dialog>
  );
}

export default function SupplierPage() {
  const auth = useAuth();

  if (auth.mode === "api") {
    if (auth.status === "loading") return <WorkspaceGate kind="loading" />;
    if (auth.status !== "authenticated" || !auth.user) return <WorkspaceGate kind="sign-in-required" detail={auth.error || undefined} />;
    if (auth.user.accStatus === "Pending") return <WorkspaceGate kind="pending-account" />;
    if (auth.user.accStatus === "Inactive") return <WorkspaceGate kind="inactive-account" />;
    if (auth.user.role !== "Supplier") return <WorkspaceGate kind="role-restricted" />;
    return <SupplierApiShell auth={auth} />;
  }

  if (auth.user?.accStatus === "Pending") return <WorkspaceGate kind="pending-account" />;
  if (auth.user?.accStatus === "Inactive") return <WorkspaceGate kind="inactive-account" />;
  if (!ENABLE_DEMO_SUPPLIER_SWITCHER && auth.user?.role !== "Supplier") {
    return <WorkspaceGate kind="sign-in-required" />;
  }
  return <SupplierPreviewShell auth={auth} />;
}

function SupplierApiShell({ auth }) {
  const resource = useAsyncResource(async (signal) => {
    const [cmrPage, offerPage, payPage, warPage, matPage, cmpPage, threads, adminPage] = await Promise.all([
      procurementService.listCompanyMaterialRequests({ mode: "api", signal }),
      procurementService.listSupplierOffers({ supplierId: auth.user.userId, mode: "api", signal }),
      paymentService.listPayments({ supplierId: auth.user.userId, mode: "api", signal }),
      inventoryService.listWarehouses({ mode: "api", signal }),
      inventoryService.listMaterials({ mode: "api", signal }),
      complaintService.listComplaints({ compUserId: auth.user.userId, mode: "api", signal }),
      messageService.listThreadsForUser(auth.user.userId, { mode: "api", signal }),
      accountService.listAccounts({ role: "Administrator", status: "Active", mode: "api", signal }),
    ]);
    const warehouseById = Object.fromEntries(warPage.items.map((w) => [w.id, w]));
    const matByCode = Object.fromEntries(matPage.items.map((m) => [m.code, m]));
    const companyRequests = cmrPage.items.map((cmr) => ({
      ...cmr,
      warehouseName: warehouseById[cmr.warehouseId]?.name ?? `WAR-${cmr.warehouseId}`,
      warehouseAddress: warehouseById[cmr.warehouseId]?.address ?? "—",
      adminName: "WASLA Admin",
      canSubmitOffer: cmr.status === "Open",
      items: cmr.items.map((line) => ({
        ...line,
        materialName: matByCode[line.materialCode]?.name ?? line.materialCode,
        unit: matByCode[line.materialCode]?.unitOfMeasure ?? "",
      })),
    }));
    const cmrById = Object.fromEntries(companyRequests.map((r) => [r.id, r]));
    const offers = offerPage.items.map((o) => ({
      ...o,
      companyRequestRef: cmrById[o.companyMaterialRequestId]?.displayRef ?? `CMR-${o.companyMaterialRequestId}`,
      warehouseName: cmrById[o.companyMaterialRequestId]?.warehouseName ?? "—",
      items: o.items.map((line) => ({
        ...line,
        materialName: matByCode[line.materialCode]?.name ?? line.materialCode,
        unit: matByCode[line.materialCode]?.unitOfMeasure ?? "",
      })),
    }));
    const offerById = Object.fromEntries(offers.map((o) => [o.id, o]));
    return {
      supplier: {
        ...auth.user,
        id: auth.user.userId,
        taxRegNo: auth.user.supplier?.taxRegNo ?? "",
        rating: auth.user.supplier?.rating ?? null,
        address: auth.user.supplier?.address ?? "",
        initials: auth.user.name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join(""),
      },
      companyRequests,
      offers,
      payments: payPage.items.map((p) => ({
        ...p,
        id: p.payRef,
        offerRef: offerById[p.supplierOfferId]?.displayRef ?? `SO-${p.supplierOfferId}`,
        projectRef: p.projectId != null ? `PR-${p.projectId}` : null,
        verifierName: "Finance Admin",
      })),
      complaints: cmpPage.items,
      conversations: threads,
      recipients: adminPage.items,
      warehouses: warPage.items,
      materials: matPage.items,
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
    if (command.action === "submitOffer") {
      await procurementService.createSupplierOffer({ ...command.values, supplierId: auth.user.userId }, { mode: "api" });
    } else if (command.action === "message") {
      const recipientId = Number(command.values?.recipientId ?? String(command.id).replace("THREAD-", ""));
      await messageService.sendMessage({
        senderId: auth.user.userId,
        recipientId,
        subject: command.values?.subject,
        body: command.values?.text,
      }, { mode: "api" });
    } else if (command.action === "complaint") {
      await complaintService.createComplaint({ ...command.values, compUserId: auth.user.userId }, { mode: "api" });
    }
    resource.reload();
  }

  return (
    <SupplierShellView
      account={resource.data.supplier}
      data={resource.data}
      apply={applyApi}
      isDevPreview={false}
      onSignOut={auth.signOut}
    />
  );
}

function SupplierPreviewShell({ auth }) {
  const initialId = auth.user?.role === "Supplier" ? auth.user.userId : supplierAccounts[0].userId;
  const [state, setState] = useState(() => createDemoWorkspace("supplier"));
  const [supplierId, setSupplierId] = useState(initialId);
  const data = viewSupplierWorkspace(state, supplierId);

  function applyPreview(command) {
    const next = executeDemoCommand("supplier", state, supplierId, command);
    setState(next);
  }

  return (
    <SupplierShellView
      account={data.supplier}
      data={data}
      apply={applyPreview}
      isDevPreview={auth.isDevPreview && ENABLE_DEMO_SUPPLIER_SWITCHER}
      supplierId={supplierId}
      onSwitchSupplier={(id) => setSupplierId(id)}
      onSignOut={auth.signOut}
    />
  );
}

function SupplierShellView({ account, data, apply, isDevPreview, supplierId, onSwitchSupplier, onSignOut }) {
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [overlay, setOverlay] = useState(null);
  const [notice, setNotice] = useState("");
  const [showHomeActivity, setShowHomeActivity] = useState(true);

  const destination = destinations.find(([, , suffix]) => "/supplier" + suffix === pathname.replace(/\/$/, ""));
  const [section, title] = destination ?? ["unknown", "Page unavailable"];

  useEffect(() => {
    document.title = title + " · WASLA Supplier Portal";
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
    <div className="ws-app ws-portal sp-app" data-collapsed={collapsed}>
      <a className="ad-skip" href="#sp-main">Skip to main content</a>
      <aside className="ws-portal-sidebar"><Navigation collapsed={collapsed} toggle={() => setCollapsed(!collapsed)} /></aside>
      <div className="ws-portal-workspace">
        <header className="ws-portal-top">
          <img className="ws-phone-logo" src={logo} alt="WASLA" width="46" height="38" />
          <button type="button" className="ad-icon ws-portal-menu" onClick={() => open("navigation")} aria-label="Open navigation">
            <Menu size={21} />
          </button>
          <nav className="ws-portal-crumb" aria-label="Breadcrumb">
            <Link to="/supplier">Supplier Portal</Link>
            <ChevronRight size={14} aria-hidden="true" />
            <strong aria-current="page">{title}</strong>
          </nav>
          <div className="ws-portal-actions">
            <button type="button" className="ws-portal-search-trigger" aria-label="Search workspace" onClick={() => open("search")}>
              <Search size={18} aria-hidden="true" /><span>Search workspace</span><kbd>Ctrl K</kbd>
            </button>
            <Link className="ad-icon sp-messages-link" to={pathFor("messages")} aria-label="Messages shortcut">
              <Mail size={20} aria-hidden="true" />
            </Link>
            <button type="button" className="ad-icon ws-portal-bell" onClick={() => open("activity")} aria-label="Procurement activity summary">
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
              <summary aria-label="Supplier profile menu">
                <span className="ws-portal-avatar">{account.initials}</span>
                <span className="ws-portal-profile-name"><b>{account.name}</b><small>{account.displayRef}</small></span>
                <ChevronDown size={14} aria-hidden="true" />
              </summary>
              <div>
                <Link to={pathFor("profile")} onClick={(event) => { event.currentTarget.closest("details").open = false; }}>My Profile</Link>
                <Link to={pathFor("settings")} onClick={(event) => { event.currentTarget.closest("details").open = false; }}>Settings</Link>
                {isDevPreview && typeof onSwitchSupplier === "function" && (
                  <>
                    <small>Dev preview switcher</small>
                    {supplierAccounts.map((item) => (
                      <button
                        type="button"
                        key={item.userId}
                        aria-pressed={item.userId === supplierId}
                        onClick={(event) => {
                          event.currentTarget.closest("details").open = false;
                          onSwitchSupplier(item.userId);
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

        <main className="ws-portal-main" id="sp-main" tabIndex={-1}>
          <div className="ws-portal-status" role="status" aria-live="polite">{notice && <p>{notice}</p>}</div>
          <div key={String(account.userId) + section} className="ws-portal-content">
            {section === "overview" ? <Overview {...props} /> :
              section === "requests" ? <CompanyRequests {...props} /> :
              section === "offers" ? <Offers {...props} /> :
              section === "payments" ? <Payments {...props} /> :
              section === "messages" ? <Messages {...props} /> :
              section === "complaints" ? <Complaints {...props} /> :
              ["profile", "settings"].includes(section) ? <Account section={section} {...props} /> :
              <Panel title="Page unavailable"><div className="ad-detail-body"><Link to="/supplier">Return to overview</Link></div></Panel>}
          </div>
          <footer className="ws-portal-footer">
            <span>WASLA Supplier Portal</span>
            <span>{isDevPreview ? "Development Schema Preview · In-memory only (not persisted to SQL Server)" : "Connected Workspace · Authoritative Backend"}</span>
          </footer>
        </main>
      </div>

      <PhoneNavigation
        items={[
          { label: "Overview", icon: LayoutDashboard, to: pathFor("overview") },
          { label: "Requests", icon: PackageSearch, to: pathFor("requests") },
          { label: "My Offers", icon: FileCheck2, to: pathFor("offers") },
        ]}
        onMenu={() => open("navigation")}
        menuOpen={overlay?.kind === "navigation"}
      />
      {overlay?.kind === "navigation" && (
        <Dialog title="Supplier navigation menu" close={close} drawer customHeader>
          <div className="ws-portal-mobile-nav"><Navigation close={close} /></div>
        </Dialog>
      )}
      {overlay?.kind === "search" && <WorkspaceSearch data={data} close={close} open={open} />}
      {overlay?.kind === "activity" && (
        <Dialog title="Derived procurement activity" close={close} drawer>
          <div className="ad-detail-body">
            <p className="sp-readonly-note">Derived from open company material requests and pending offer payments.</p>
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
            {!data.activityItems.length && <p className="ad-empty">No open procurement items right now.</p>}
          </div>
        </Dialog>
      )}
      {overlay && !["navigation", "search", "activity"].includes(overlay.kind) && (
        <SupplierDetails key={String(account.userId) + overlay.kind + String(overlay.id ?? "")} {...props} overlay={overlay} close={close} />
      )}
    </div>
  );
}
