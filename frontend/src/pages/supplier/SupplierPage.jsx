// This page connects schema-aligned Supplier routes, auth/API gating, navigation and state.
import { useEffect, useId, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import {
  BookOpen, ChevronsLeft, Coins, FileCheck2, LayoutDashboard, Mail, MessageSquareWarning, PackageCheck, PackageSearch, Settings, UserRound,
} from "lucide-react";
import AccountPage from "../../components/AccountPage";
import { useAccountProfile } from "../../hooks/useAccountProfile";
import DashboardHeader, { PortalAccountMenu, WorkspaceBrand } from "../../components/DashboardHeader";
import PhoneNavigation from "../../components/PhoneNavigation";
import WorkspaceGate from "../../components/common/WorkspaceGate";
import { NestedNotFoundPanel, ProtectedRoute } from "../../components/common/ProtectedRoute";
import { Dialog, NavMarker, OpenLink, PortalNotice, ReloadErrorBanner } from "../../components/DashboardUI";
import { useAuth } from "../../context/AuthContext";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { dateText } from "../admin/operations";
import { ENABLE_DEMO_SUPPLIER_SWITCHER } from "../../services/demoConfig";
import { PendingBackendError } from "../../services/api/apiClient";
import { deriveDisplayRef } from "../../services/api/mappers";
import {
  complaintService,
  fetchAllPages,
  inventoryService,
  messageService,
  paymentService,
  procurementService,
} from "../../services/domains/index";
import { createDemoWorkspace, executeDemoCommand, viewSupplierWorkspace } from "../../services/demoWorkspace";
import { supplierAccounts } from "./demoData";
import { CompanyRequests, Complaints, Messages, Offers, Orders, Overview, Payments } from "./SupplierSections";
import SupplierDetails from "./SupplierDetails";
import SupplierCatalog from "./SupplierCatalog";
import { supplierPolicy, withOfferActions } from "./supplierState";
import "../../styles/dashboardTokens.css";
import "../../styles/dashboardPrimitives.css";
import "../../styles/portalShell.css";
import "./supplier.css";

const navigation = [
  ["Main", [["overview", "Overview", "", LayoutDashboard]]],
  ["Procurement", [
    ["requests", "Material requests", "/requests", PackageSearch],
    ["catalog", "My catalog", "/catalog", BookOpen],
    ["offers", "My offers", "/offers", FileCheck2],
    ["orders", "Purchase orders", "/orders", PackageCheck],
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
    ...data.offers.filter((record) => record.isOrder).map((record) => ["orders", record.id, record.companyRequestRef, record.displayRef]),
    ...data.payments.map((record) => ["payments", record.payRef, record.offerRef, record.payRef]),
    ...data.complaints.map((record) => ["complaints", record.id, record.subject, record.displayRef]),
    ...data.conversations.map((record) => ["conversations", record.id, record.title, record.contact]),
  ];
}

export default function SupplierPage() {
  const auth = useAuth();
  return (
    <ProtectedRoute expectedRole="Supplier" allowDevUnauthenticated={ENABLE_DEMO_SUPPLIER_SWITCHER}>
      {auth.mode === "api" ? <SupplierApiShell key={auth.user?.userId} auth={auth} /> : <SupplierPreviewShell auth={auth} />}
    </ProtectedRoute>
  );
}

function SupplierApiShell({ auth }) {
  const resource = useAsyncResource(async (signal) => {
    // Every page, so a long history is never silently cut off at the first one.
    const every = (list, params = {}) => fetchAllPages((page, pageSize) => list({ ...params, mode: "api", signal, page, pageSize }));
    const [cmrPage, offerPage, payPage, warPage, matPage, cmpPage, threads, contactPage, catalog] = await Promise.all([
      every(procurementService.listCompanyMaterialRequests),
      every(procurementService.listSupplierOffers),
      every(paymentService.listPayments),
      every(inventoryService.listWarehouses),
      every(inventoryService.listMaterials),
      every(complaintService.listComplaints),
      messageService.listThreadsForUser(auth.user.userId, { mode: "api", signal }),
      // The server decides who a supplier may write to: WASLA administrators.
      messageService.listContacts({ mode: "api", signal }),
      // A catalog outage should not prevent deliveries or access to previous orders.
      procurementService.listSupplierCatalog({ mode: "api", signal }).catch(() => null),
    ]);
    const warehouseById = Object.fromEntries(warPage.items.map((w) => [w.id, w]));
    const matByCode = Object.fromEntries(matPage.items.map((m) => [m.code, m]));
    const withMaterial = (line) => ({
      ...line,
      materialName: matByCode[line.materialCode]?.name ?? line.materialCode,
      unit: matByCode[line.materialCode]?.unitOfMeasure ?? "",
    });
    const requests = cmrPage.items.map((cmr) => ({
      ...cmr,
      warehouseName: warehouseById[cmr.warehouseId]?.name ?? `WAR-${cmr.warehouseId}`,
      warehouseAddress: warehouseById[cmr.warehouseId]?.address ?? "—",
      adminName: "WASLA Administration",
      canSubmitOffer: supplierPolicy.canSubmitOffer(cmr),
      items: cmr.items.map(withMaterial),
    }));
    const cmrById = Object.fromEntries(requests.map((r) => [r.id, r]));
    const { companyRequests, offers } = withOfferActions(
      requests,
      offerPage.items.map((o) => ({
        ...o,
        companyRequestRef: cmrById[o.companyMaterialRequestId]?.displayRef ?? deriveDisplayRef("CMR", o.companyMaterialRequestId),
        warehouseName: cmrById[o.companyMaterialRequestId]?.warehouseName ?? "—",
        items: o.items.map(withMaterial),
      })),
    );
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
        offerRef: offerById[p.supplierOfferId]?.displayRef ?? deriveDisplayRef("SO", p.supplierOfferId),
        projectRef: p.projectId != null ? deriveDisplayRef("PR", p.projectId) : null,
        // The recording administrator; the supplier is the one who verifies.
        recorderName: p.adminName ?? "WASLA Administration",
      })),
      complaints: cmpPage.items,
      conversations: threads,
      recipients: contactPage.items,
      warehouses: warPage.items,
      materials: matPage.items,
      catalog: catalog ?? [],
      catalogUnavailable: catalog === null,
      activityItems: [],
    };
  }, [auth.user.userId]);

  // Re-evaluate bidding deadlines for a portal left open overnight.
  useEffect(() => {
    let timer;
    function schedule() {
      const next = new Date();
      next.setHours(24, 0, 0, 0);
      timer = setTimeout(() => {
        resource.reload();
        schedule();
      }, Math.max(1, next.getTime() - Date.now()));
    }
    schedule();
    return () => clearTimeout(timer);
  }, [resource.reload]);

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
    const options = { mode: "api" };
    if (command.action === "saveCatalog") {
      await procurementService.saveCatalogEntry(command.values, options);
    } else if (command.action === "removeCatalog") {
      await procurementService.removeCatalogEntry(command.values.materialCode, options);
    } else if (command.action === "submitOffer") {
      await procurementService.createSupplierOffer({ ...command.values, supplierId: auth.user.userId }, options);
    } else if (command.action === "updateOffer") {
      await procurementService.updateSupplierOffer(command.id, command.values, options);
    } else if (command.action === "withdrawOffer") {
      await procurementService.withdrawSupplierOffer(command.id, options);
    } else if (command.action === "updateOrderStatus") {
      await procurementService.updateSupplierOrderStatus(command.id, command.values, options);
    } else if (command.action === "message") {
      const recipientId = Number(command.values?.recipientId ?? String(command.id).replace("THREAD-", ""));
      await messageService.sendMessage({
        senderId: auth.user.userId,
        recipientId,
        subject: command.values?.subject,
        body: command.values?.text,
      }, options);
    } else if (command.action === "complaint") {
      await complaintService.createComplaint({ subject: command.values?.subject, body: command.values?.body, compUserId: auth.user.userId }, options);
    } else if (command.action === "verifyPayment") {
      await paymentService.verifyPayment(command.id, auth.user.userId, command.status, options);
    } else {
      throw new PendingBackendError("This action is not available yet.");
    }
    await resource.reload();
  }

  return (
    <SupplierShellView
      reloadError={resource.error}
      reloading={resource.loading}
      reload={resource.reload}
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
  const [catalogs, setCatalogs] = useState({});
  const data = { ...viewSupplierWorkspace(state, supplierId), catalog: catalogs[supplierId] ?? [] };

  function applyPreview(command) {
    if (command.action === "saveCatalog" || command.action === "removeCatalog") {
      const others = data.catalog.filter((item) => item.materialCode !== command.values.materialCode);
      setCatalogs({ ...catalogs, [supplierId]: command.action === "saveCatalog" ? [...others, command.values] : others });
      return;
    }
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

function SupplierShellView({ account: sourceAccount, data, apply, canSwitchAccount, supplierId, onSwitchSupplier, onSignOut, reloadError, reloading, reload }) {
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [overlay, setOverlay] = useState(null);
  const [notice, setNotice] = useState("");
  const model = useAccountProfile("Supplier", sourceAccount);
  const { account, showHomeActivity } = model;

  const normalizedPath = pathname.replace(/\/$/, "");
  const isResetPassword = normalizedPath === "/supplier/reset-password";
  const destination = destinations.find(([, , suffix]) => "/supplier" + suffix === normalizedPath);
  const [section, title] = isResetPassword ? ["reset-password", "Reset password"] : (destination ?? ["unknown", "Page not found"]);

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
          getRows={() => searchRows(data)} searchSource={data} open={open} onNavigation={() => open("navigation")}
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
          {reloadError && <ReloadErrorBanner message={reloadError.message} retry={reload} busy={reloading} />}
          {data.catalogUnavailable && section !== "catalog" && (
            <ReloadErrorBanner message="Catalog unavailable. Check prices before submitting an offer." retry={reload} busy={reloading} />
          )}
          <PortalNotice message={notice} onDismiss={() => setNotice("")} />
          <div key={String(account.userId) + section} className="ws-portal-content">
            {section === "overview" ? <Overview {...props} /> :
              section === "requests" ? <CompanyRequests {...props} /> :
              section === "catalog" ? <SupplierCatalog {...props} reload={reload} /> :
              section === "offers" ? <Offers {...props} /> :
              section === "orders" ? <Orders {...props} /> :
              section === "payments" ? <Payments {...props} /> :
              section === "messages" ? <Messages {...props} /> :
              section === "complaints" ? <Complaints {...props} /> :
              ["profile", "settings", "reset-password"].includes(section) ? <AccountPage key={account.userId + section} section={section} model={model} data={data} /> :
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
          { label: "Orders", icon: PackageCheck, to: pathFor("orders"), count: data.offers.filter((offer) => offer.isOrder && offer.nextStep).length, countLabel: "purchase orders to action" },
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
            <p className="sp-readonly-note">Open company material requests, purchase orders waiting on you, and payments to verify.</p>
            <ul className="ws-portal-activity">
              {data.activityItems.map((entry) => (
                <li key={entry.id}>
                  <div>
                    <OpenLink onClick={() => open(entry.kind, entry.recordId)}>{entry.title}</OpenLink>
                    <small>{dateText(entry.date)}</small>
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
