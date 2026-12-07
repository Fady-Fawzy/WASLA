// This page connects schema-aligned Supplier routes, auth/API gating, navigation and state.
import { useEffect, useId, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import {
  ChevronsLeft, Coins, FileCheck2, LayoutDashboard, Mail, MessageSquareWarning, PackageSearch, Settings, UserRound,
} from "lucide-react";
import AccountPage from "../../components/AccountPage";
import { useAccountProfile } from "../../hooks/useAccountProfile";
import DashboardHeader, { PortalAccountMenu, WorkspaceBrand } from "../../components/DashboardHeader";
import PhoneNavigation from "../../components/PhoneNavigation";
import WorkspaceGate from "../../components/common/WorkspaceGate";
import { NestedNotFoundPanel, ProtectedRoute } from "../../components/common/ProtectedRoute";
import { Dialog, NavMarker, OpenLink, PortalNotice } from "../../components/DashboardUI";
import { useAuth } from "../../context/AuthContext";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { dateText } from "../admin/operations";
import { ENABLE_DEMO_SUPPLIER_SWITCHER } from "../../services/demoConfig";
import { PendingBackendError } from "../../services/api/apiClient";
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
import { CompanyRequests, Complaints, Messages, Offers, Overview, Payments } from "./SupplierSections";
import SupplierDetails from "./SupplierDetails";
import "../../styles/dashboardTokens.css";
import "../../styles/dashboardPrimitives.css";
import "../../styles/portalShell.css";
import "./supplier.css";

const navigation = [
  ["Main", [["overview", "Overview", "", LayoutDashboard]]],
  ["Procurement", [
    ["requests", "Material requests", "/requests", PackageSearch],
    ["offers", "My offers", "/offers", FileCheck2],
    ["payments", "Payments", "/payments", Coins],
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
const pathFor = (section) => "/supplier" + (destinations.find(([id]) => id === section)?.[2] ?? "");

function Navigation({ close, collapsed, toggle }) {
  const markerId = useId() + "-marker";
  return (
    <div className="ws-portal-nav-wrap">
      <WorkspaceBrand role="Supplier" home="/supplier" close={close} />
      <nav aria-label="Supplier navigation">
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
    ...data.companyRequests.map((record) => ["requests", record.id, record.warehouseName, record.displayRef]),
    ...data.offers.map((record) => ["offers", record.id, record.companyRequestRef, record.displayRef]),
    ...data.payments.map((record) => ["payments", record.payRef, record.offerRef, record.payRef]),
    ...data.complaints.map((record) => ["complaints", record.id, record.subject, record.displayRef]),
    ...data.conversations.map((record) => ["conversations", record.id, record.title, record.contact]),
  ];
}

export default function SupplierPage() {
  const auth = useAuth();
  return (
    <ProtectedRoute expectedRole="Supplier" allowDevUnauthenticated={ENABLE_DEMO_SUPPLIER_SWITCHER}>
      {auth.mode === "api" ? <SupplierApiShell auth={auth} /> : <SupplierPreviewShell auth={auth} />}
    </ProtectedRoute>
  );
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
        // The recording administrator; the supplier is the one who verifies.
        recorderName: adminPage.items.find((a) => a.userId === p.adminId)?.name ?? "WASLA Administration",
      })),
      complaints: cmpPage.items,
      conversations: threads,
      recipients: adminPage.items,
      warehouses: warPage.items,
      materials: matPage.items,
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
    } else if (command.action === "verifyPayment") {
      await paymentService.verifyPayment(command.id, auth.user.userId, command.status, { mode: "api" });
    } else {
      throw new PendingBackendError("This action is not available yet.");
    }
    resource.reload();
  }

  return (
    <SupplierShellView
      account={resource.data.supplier}
      data={resource.data}
      apply={applyApi}
      canSwitchAccount={false}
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
      canSwitchAccount={auth.isDevPreview && ENABLE_DEMO_SUPPLIER_SWITCHER}
      supplierId={supplierId}
      onSwitchSupplier={(id) => setSupplierId(id)}
      onSignOut={auth.signOut}
    />
  );
}

function SupplierShellView({ account: sourceAccount, data, apply, canSwitchAccount, supplierId, onSwitchSupplier, onSignOut }) {
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [overlay, setOverlay] = useState(null);
  const [notice, setNotice] = useState("");
  const model = useAccountProfile("Supplier", sourceAccount);
  const { account, showHomeActivity } = model;

  const destination = destinations.find(([, , suffix]) => "/supplier" + suffix === pathname.replace(/\/$/, ""));
  const [section, title] = destination ?? ["unknown", "Page not found"];

  useEffect(() => {
    document.title = title + " · WASLA Supplier Portal";
    return () => { document.title = "WASLA"; };
  }, [title]);

  useEffect(() => {
    window.scrollTo(0, 0);
    setOverlay(null);
  }, [pathname]);

  function open(kind, id) {
    setNotice("");
    setOverlay({ kind, id });
  }

  async function runCommand(command, message) {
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
        <DashboardHeader
          key={account.userId} workspace="Supplier Portal" home="/supplier" title={title}
          getRows={() => searchRows(data)} open={open} onNavigation={() => open("navigation")}
          messagesTo={pathFor("messages")} activityLabel="Procurement activity summary" onActivity={() => open("activity")} hasActivity={data.activityItems.length > 0}
          profile={{ avatar: account.avatar, initials: account.initials, name: account.name, subtitle: account.displayRef }} profileLabel="Supplier profile menu"
        >
          <PortalAccountMenu pathFor={pathFor} accounts={supplierAccounts} currentId={supplierId}
            onSwitch={canSwitchAccount && onSwitchSupplier ? (id) => {
              onSwitchSupplier(id);
              setOverlay(null);
              setNotice("");
            } : undefined}
            onSignOut={onSignOut}
          />
        </DashboardHeader>

        <main className="ws-portal-main" id="sp-main" tabIndex={-1}>
          <PortalNotice message={notice} onDismiss={() => setNotice("")} />
          <div key={String(account.userId) + section} className="ws-portal-content">
            {section === "overview" ? <Overview {...props} /> :
              section === "requests" ? <CompanyRequests {...props} /> :
              section === "offers" ? <Offers {...props} /> :
              section === "payments" ? <Payments {...props} /> :
              section === "messages" ? <Messages {...props} /> :
              section === "complaints" ? <Complaints {...props} /> :
              ["profile", "settings"].includes(section) ? <AccountPage key={account.userId + section} section={section} model={model} data={data} /> :
              <NestedNotFoundPanel homeTo="/supplier" homeLabel="Return to Supplier overview" />}
          </div>
          <footer className="ws-portal-footer">
            <span>WASLA Supplier Portal</span>
            <span>© {new Date().getFullYear()} WASLA</span>
          </footer>
        </main>
      </div>

      <PhoneNavigation
        items={[
          { label: "Overview", icon: LayoutDashboard, to: pathFor("overview") },
          { label: "Requests", icon: PackageSearch, to: pathFor("requests"), count: data.companyRequests.filter((request) => request.canSubmitOffer).length, countLabel: "open for offers" },
          { label: "My offers", icon: FileCheck2, to: pathFor("offers") },
        ]}
        onMenu={() => open("navigation")}
        menuOpen={overlay?.kind === "navigation"}
      />
      {overlay?.kind === "navigation" && (
        <Dialog title="Supplier navigation menu" close={close} drawer customHeader>
          <div className="ws-portal-mobile-nav"><Navigation close={close} /></div>
        </Dialog>
      )}
      {overlay?.kind === "activity" && (
        <Dialog title="Procurement activity" close={close} drawer>
          <div className="ad-detail-body">
            <p className="sp-readonly-note">Recent open company material requests and pending offer payments.</p>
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
      {overlay && !["navigation", "activity"].includes(overlay.kind) && (
        <SupplierDetails key={String(account.userId) + overlay.kind + String(overlay.id ?? "")} {...props} overlay={overlay} close={close} />
      )}
    </div>
  );
}
