// The sidebar destinations reuse overview data for schema-aligned administrative modules.
import { useState } from "react";
import { clients, inspections as defaultInspections, materials, suppliers as defaultSuppliers, tasks as defaultTasks, warehouse, warehouses as defaultWarehouses } from "./demoData";
import { available, dateText, profiles, siteName } from "./operations";
import {
  Projects,
  StaffDirectory,
  Finance,
  Inventory,
} from "./OverviewPanels";
import { CompanyRequests, SupplierOffers, Complaints, MessageInbox } from "./FocusedModules";
import Reports from "./Reports";
import JobApplications from "./JobApplications";
import { Badge, ContactLink, DataTable, Dialog, OpenLink, Panel, Select } from "../../components/DashboardUI";
import { ReviewQueue } from "./Reviews";
import { ScheduleInspectionDialog } from "./AdminForms";

function UserAccountsDirectory({ users, profile, command }) {
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("All roles");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [pendingChange, setPendingChange] = useState(null);
  const [error, setError] = useState("");
  const roles = ["All roles", ...new Set(users.map((u) => u.role).filter(Boolean))];
  const statuses = ["All statuses", "Active", "Pending", "Inactive"];
  const term = query.trim().toLowerCase();
  const filtered = users.filter(
    (u) =>
      (roleFilter === "All roles" || u.role === roleFilter) &&
      (statusFilter === "All statuses" || (u.accStatus ?? "Active") === statusFilter) &&
      (!term || [u.displayRef, u.name, u.email, u.role, u.accStatus].join(" ").toLowerCase().includes(term)),
  );
  const hasFilters = Boolean(term) || roleFilter !== "All roles" || statusFilter !== "All statuses";

  async function confirmStatusChange() {
    if (!pendingChange) return;
    setError("");
    try {
      await command({ action: "setAccountStatus", id: pendingChange.user.userId, status: pendingChange.nextStatus });
      setPendingChange(null);
    } catch (problem) {
      setError(problem?.message || "Unable to update account status.");
      setPendingChange(null);
    }
  }

  return (
    <>
      <Panel
        title="User account directory (Active / Pending / Inactive)"
        extra={<span className="ad-count">{filtered.length} of {users.length}</span>}
      >
        <p className="ad-note">
          Roles and workspace access follow each user’s assigned role and administrator department. Deactivating a user preserves historical records and clears active worker task assignments.
        </p>
        <div className="ad-filters ad-module-filters">
          <input
            type="search"
            autoCapitalize="none"
            autoCorrect="off"
            name="user-account-search"
            aria-label="Search user accounts"
            placeholder="Search by name, email, or ID…"
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Select label="Filter by role" value={roleFilter} onChange={setRoleFilter} options={roles} />
          <Select label="Filter by account status" value={statusFilter} onChange={setStatusFilter} options={statuses} />
          {hasFilters && (
            <button
              type="button"
              className="ad-link"
              onClick={() => {
                setQuery("");
                setRoleFilter("All roles");
                setStatusFilter("All statuses");
              }}
            >
              Clear filters
            </button>
          )}
        </div>
        {error && <p className="cl-error" role="alert">{error}</p>}
        <DataTable
          headers={["User ID", "Name", "Role", "Email", "Status", "Lifecycle action"]}
          rowKeys={filtered.map((u) => u.userId)}
          rows={filtered.map((u) => {
            const isSelf = u.name === profile?.name;
            const nextStatus = u.accStatus === "Active" ? "Inactive" : "Active";
            return [
              u.displayRef ?? `USR-${u.userId}`,
              u.name,
              u.role,
              <ContactLink kind="email" value={u.email} />,
              <Badge>{u.accStatus}</Badge>,
              isSelf ? (
                <Badge>Current session</Badge>
              ) : (
                <button
                  type="button"
                  className={u.accStatus === "Active" ? "ad-secondary" : "ad-primary"}
                  onClick={() => setPendingChange({ user: u, nextStatus })}
                >
                  {u.accStatus === "Active" ? "Deactivate" : "Activate"}
                </button>
              ),
            ];
          })}
          empty="No user accounts match your search or role filter."
        />
      </Panel>
      <Panel title="Administrator access scopes">
        <DataTable
          headers={["Administrator", "Title", "Visible workspace groups"]}
          rows={Object.values(profiles).map((p) => [p.name, p.role, p.groups?.join(", ") ?? "Full workspace"])}
        />
      </Panel>
      {pendingChange && (
        <Dialog
          compact
          title={`${pendingChange.nextStatus === "Inactive" ? "Deactivate" : "Activate"} ${pendingChange.user.name}?`}
          close={() => setPendingChange(null)}
        >
          <div className="ad-detail-body">
            <p>
              {pendingChange.nextStatus === "Inactive"
                ? pendingChange.user.role === "Worker" && pendingChange.user.taskId
                  ? `Deactivating ${pendingChange.user.name} will revoke access and clear their active task assignment (${pendingChange.user.taskId}). Historical records will be preserved.`
                  : `Deactivating ${pendingChange.user.name} will prevent them from signing in while preserving historical records.`
                : `Activating ${pendingChange.user.name} will allow this ${pendingChange.user.role} account to sign in to WASLA.`}
            </p>
            <div className="ad-actions">
              <button type="button" className="ad-secondary" onClick={() => setPendingChange(null)}>
                Cancel
              </button>
              <button type="button" className="ad-primary" onClick={confirmStatusChange}>
                Confirm
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}

/** Site inspections, with a scheduling form when the page is connected to the server. */
function SiteInspections({ db, live, command }) {
  const [scheduling, setScheduling] = useState(false);
  const inspList = db.inspections ?? defaultInspections;
  return (
    <>
      <Panel
        title="Site Inspections"
        extra={live && (
          <button type="button" className="ad-primary" onClick={() => setScheduling(true)}>
            Schedule inspection
          </button>
        )}
      >
        <DataTable
          headers={["Inspection", "Project", "Description", "Conductor", "Scheduled", "Estimated cost", "Status"]}
          rows={inspList.map((si) => [
            si.id,
            siteName(db, si.project),
            si.description,
            si.engineer,
            dateText(si.date),
            `EGP ${Number(si.estimatedCost ?? 0).toLocaleString("en-GB")}`,
            <Badge>{si.status}</Badge>,
          ])}
        />
      </Panel>
      {scheduling && <ScheduleInspectionDialog db={db} command={command} close={() => setScheduling(false)} />}
    </>
  );
}

export function Module({ name, db, open, profile, command, live = false }) {
  if (name === "Job Applications") return <JobApplications />;
  const kind = {
    "Work Requests": "work",
    "Pending Accounts": "account",
    "Material Transfers": "transfer",
  };
  if (kind[name])
    return <ReviewQueue key={name} records={db.records.filter((r) => r.kind === kind[name])} open={open} />;
  if (name === "Projects") return <Projects db={db} open={open} />;
  if (name === "Staff") return <StaffDirectory db={db} open={open} />;
  if (name === "Payments") return <Finance db={db} open={open} />;
  if (name === "Company Material Requests") return <CompanyRequests db={db} open={open} live={live} command={command} />;
  if (name === "Supplier Offers") return <SupplierOffers db={db} open={open} />;
  if (name === "Complaints") return <Complaints db={db} open={open} />;
  if (name === "Messages") return <MessageInbox db={db} open={open} profile={profile} command={command} />;
  if (name === "Reports") return <Reports db={db} />;
  if (name === "Project Material Requests")
    return <Inventory key={name} db={db} open={open} initialTab="Material requests" />;

  let headers, rows;
  switch (name) {
    case "Clients": {
      const clientUsers = (db.users ?? []).filter((u) => u.role === "Client");
      const clientList = db.users ? clientUsers : clients;
      headers = ["Client", "Address", "Email", "Phone", "Status"];
      rows = clientList.map((c) => [
        <OpenLink onClick={() => open("client", c.name)}>{c.name}</OpenLink>,
        c.address ?? "—",
        <ContactLink kind="email" value={c.email} />,
        <ContactLink kind="phone" value={c.phone ?? "—"} />,
        <Badge>{c.accStatus ?? "Active"}</Badge>,
      ]);
      break;
    }
    case "Suppliers": {
      const supplierList = (db.users ?? []).filter((u) => u.role === "Supplier");
      const list = db.users ? supplierList : defaultSuppliers;
      return (
        <>
          <Panel title="Supplier directory">
            <DataTable
              headers={["Supplier", "Tax registration", "Rating", "Business address", "Status"]}
              rows={list.map((s) => [
                <OpenLink onClick={() => open("supplier", s.name)}>{s.name}</OpenLink>,
                s.taxRegNo,
                s.rating != null ? `${s.rating} / 5` : "Unrated",
                s.address,
                <Badge>{s.accStatus ?? "Active"}</Badge>,
              ])}
            />
          </Panel>
          <ReviewQueue records={db.records.filter((r) => r.kind === "account" && r.role === "Supplier")} open={open} />
        </>
      );
    }
    case "Materials":
      headers = ["Material", "Code", "Unit"];
      rows = materials.map((m) => [
        <OpenLink onClick={() => open("material", m.code)}>{m.name}</OpenLink>,
        m.code,
        m.unit,
      ]);
      break;
    case "Warehouses": {
      const warRows = db.warehouses ?? defaultWarehouses;
      const stockRows = db.stocks.filter((s) => s.site === warehouse);
      return (
        <>
          <Panel title="Warehouses">
            <DataTable
              headers={["Reference", "Name", "Address", "Capacity", "Phone"]}
              rows={warRows.map((w) => [w.displayRef, w.name, w.address, w.capacity, <ContactLink kind="phone" value={w.phone ?? "—"} />])}
            />
          </Panel>
          <Panel title="Warehouse available stock">
            <DataTable
              headers={["Warehouse", "Material", "Available quantity"]}
              rows={stockRows.map((s) => [
                siteName(db, s.site),
                <OpenLink onClick={() => open("material", s.code)}>{s.code}</OpenLink>,
                available(s),
              ])}
            />
          </Panel>
        </>
      );
    }
    case "Project Stock":
      headers = ["Project", "Material", "Allocated", "Consumed", "Remaining"];
      rows = db.stocks
        .filter((s) => s.site !== warehouse)
        .map((s) => [
          siteName(db, s.site),
          <OpenLink onClick={() => open("material", s.code)}>{s.code}</OpenLink>,
          s.allocated,
          s.consumed,
          available(s),
        ]);
      break;
    case "Site Inspections":
      return <SiteInspections db={db} live={live} command={command} />;
    case "Tasks & Assignments": {
      const taskList = db.tasks ?? defaultTasks;
      headers = ["Task", "Project", "Supervisor", "Worker", "Status", "Assigned", "Deadline"];
      rows = taskList.map((t) => [
        `${t.id} · ${t.name}`,
        siteName(db, t.project),
        t.supervisor,
        t.worker ?? "Unassigned",
        <Badge>{t.status}</Badge>,
        t.assigned ? dateText(t.assigned) : "—",
        dateText(t.due),
      ]);
      break;
    }
    case "Quotations":
      headers = ["Quotation", "Summary / Brief", "Client", "Valid until", "Status", "Project"];
      rows = db.quotations.map((q) => [
        <OpenLink onClick={() => open("quotation", q.id)}>{q.id}</OpenLink>,
        q.name,
        q.client,
        dateText(q.end),
        <Badge>{q.status}</Badge>,
        q.project ?? "Awaiting creation",
      ]);
      break;
    case "User Accounts & Permissions":
      return <UserAccountsDirectory users={db.users ?? []} profile={profile} command={command} />;
    default:
      return (
        <Panel title="Page unavailable">
          <p className="ad-empty">Choose a section from the sidebar.</p>
        </Panel>
      );
  }
  return (
    <Panel title={name}>
      <DataTable headers={headers} rows={rows} />
    </Panel>
  );
}
