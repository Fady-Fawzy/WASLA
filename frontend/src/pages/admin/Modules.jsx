// The sidebar destinations reuse overview data for schema-aligned administrative modules.
import { useId, useState } from "react";
import { clients, inspections as defaultInspections, materials, suppliers as defaultSuppliers, tasks as defaultTasks, warehouses as defaultWarehouses } from "./demoData";
import { ADMIN_TYPES, available, dateText, isWarehouseStock, siteName } from "./operations";
import { formatDateTime } from "../../utils/dateFormat";
import {
  Projects,
  StaffDirectory,
  Finance,
  Inventory,
} from "./OverviewPanels";
import { CompanyRequests, SupplierOffers, Complaints, MessageInbox } from "./FocusedModules";
import Reports from "./Reports";
import JobApplications from "./JobApplications";
import { Badge, ContactLink, DataTable, Dialog, OpenLink, Panel, Select, TabButton } from "../../components/DashboardUI";
import { ReviewQueue } from "./Reviews";
import {
  AssignInspectionEngineerDialog,
  AssignWorkerDialog,
  CreateProjectDialog,
  PaymentDialog,
  AdminAccountDialog,
  QuotationDialog,
  ScheduleInspectionDialog,
  TransferDialog,
  UpdateProjectDialog,
} from "./AdminForms";

// What each admin type may see, for the access table on the accounts page.
const ADMIN_TYPE_SCOPES = [
  [ADMIN_TYPES.super.title, "Everything, and the only one who creates administrators"],
  [ADMIN_TYPES.general.title, "Everything except material handling and creating administrators; verifies client payments"],
  [ADMIN_TYPES.material.title, "Materials, warehouses, stock, material requests, transfers, supplier offers and supplier payments; messages and complaints"],
];

function UserAccountsDirectory({ db, users, profile, live, command }) {
  const [adding, setAdding] = useState(false);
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
        extra={
          <>
            <span className="ad-count">{filtered.length} of {users.length}</span>
            {live && profile?.createsAdmins && (
              <button type="button" className="ad-primary" onClick={() => setAdding(true)}>Add administrator</button>
            )}
          </>
        }
      >
        <p className="ad-note">
          Workspace access follows each user’s role, and for administrators their admin type. Only the Super Admin changes an
          administrator’s status. Deactivating a user preserves historical records and clears active worker task assignments.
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
            // Nobody changes the Super Admin's status; only the Super Admin changes another admin's.
            const locked = u.role === "Administrator" && (u.title === ADMIN_TYPES.super.title || !profile?.createsAdmins);
            return [
              u.displayRef ?? `USR-${u.userId}`,
              u.name,
              u.role === "Administrator" && u.title ? `Administrator · ${u.title}` : u.role,
              <ContactLink kind="email" value={u.email} />,
              <Badge>{u.accStatus}</Badge>,
              isSelf ? (
                <Badge>Current session</Badge>
              ) : locked ? (
                "—"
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
      <Panel title="Administrator types">
        <DataTable headers={["Admin type", "Can see and do"]} rows={ADMIN_TYPE_SCOPES} />
      </Panel>
      {adding && <AdminAccountDialog db={db} command={command} close={() => setAdding(false)} />}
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

// Admin types allowed to confirm a Client's booking (the server's requireAdminType("general")).
const CONFIRMS_BOOKINGS = [ADMIN_TYPES.general, ADMIN_TYPES.super].map((t) => t.title);
const INSPECTION_FILTERS = ["All", "Awaiting engineer"];

/**
 * Site inspections, with a scheduling form when the page is connected to the server. A Client's
 * booking arrives Requested with no engineer; General and Super Admins assign one, which schedules it.
 */
function SiteInspections({ db, profile, live, command }) {
  const tabGroupId = useId();
  const [scheduling, setScheduling] = useState(false);
  const [assigning, setAssigning] = useState(null);
  const inspList = db.inspections ?? defaultInspections;
  const awaiting = inspList.filter((si) => si.status === "Requested");
  const [filter, setFilter] = useState(awaiting.length ? "Awaiting engineer" : "All");
  const canConfirm = live && CONFIRMS_BOOKINGS.includes(ADMIN_TYPES[profile?.type]?.title);
  const shown = filter === "All" ? inspList : awaiting;
  // Server rows carry each linked request's title and client; demo rows carry one `workRequestId`.
  const requestCell = (si) => {
    const linked = si.linkedRequests ?? (si.workRequestId ? [{ ref: si.workRequestId }] : []);
    if (!linked.length) return "—";
    const clientNames = [...new Set(linked.map((wr) => wr.client).filter(Boolean))].join(", ");
    return (
      <>
        {linked.map((wr) => (wr.title ? `${wr.ref} · ${wr.title}` : wr.ref)).join(", ")}
        {clientNames && <small>{clientNames}</small>}
      </>
    );
  };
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
        <div className="ad-tabs" role="group" aria-label="Inspection filter">
          {INSPECTION_FILTERS.map((f) => (
            <TabButton key={f} active={filter === f} layoutId={`admin-inspection-filter-${tabGroupId}`} onClick={() => setFilter(f)}>
              {f === "Awaiting engineer" ? `Bookings awaiting an engineer (${awaiting.length})` : `All (${inspList.length})`}
            </TabButton>
          ))}
        </div>
        <p className="ad-note">
          {awaiting.length
            ? `${awaiting.length} client ${awaiting.length === 1 ? "booking is" : "bookings are"} waiting for an engineer.${canConfirm ? "" : " A General or Super Admin assigns them."}`
            : "No client bookings are waiting for an engineer."}
        </p>
        <DataTable
          headers={["Inspection", "Project", "Description", "Work request / client", "Conductor", "Preferred / scheduled date", "Estimated cost", "Status", ...(canConfirm ? [""] : [])]}
          rowKeys={shown.map((si) => si.id)}
          rows={shown.map((si) => [
            si.id,
            si.project ? siteName(db, si.project) : "—",
            si.description,
            requestCell(si),
            si.engineer,
            si.dateTime ? formatDateTime(si.dateTime) : dateText(si.date),
            si.estimatedCost == null ? "—" : `EGP ${Number(si.estimatedCost).toLocaleString("en-GB")}`,
            <Badge>{si.status}</Badge>,
            ...(canConfirm
              ? [
                  si.status === "Requested" && si.numericId != null ? (
                    <button type="button" className="ad-secondary" onClick={() => setAssigning(si)}>
                      Assign engineer
                    </button>
                  ) : (
                    ""
                  ),
                ]
              : []),
          ])}
          empty={filter === "All" ? "No site inspections recorded yet." : "No client bookings are waiting for an engineer."}
        />
      </Panel>
      {scheduling && <ScheduleInspectionDialog db={db} command={command} close={() => setScheduling(false)} />}
      {assigning && <AssignInspectionEngineerDialog db={db} inspection={assigning} command={command} close={() => setAssigning(null)} />}
    </>
  );
}

function TasksAndAssignments({ db, live, command }) {
  const [assigning, setAssigning] = useState(false);
  const taskList = db.tasks ?? defaultTasks;
  return (
    <>
      <Panel
        title="Tasks & Assignments"
        extra={live && (
          <button type="button" className="ad-primary" onClick={() => setAssigning(true)}>
            Assign worker
          </button>
        )}
      >
        <DataTable
          headers={["Task", "Project", "Supervisor", "Worker", "Status", "Assigned", "Deadline"]}
          rows={taskList.map((t) => [
            `${t.id} · ${t.name}`,
            siteName(db, t.project),
            t.supervisor,
            // Server tasks list every assigned worker; demo tasks carry one.
            t.workers?.length ? t.workers.join(", ") : t.worker ?? "Unassigned",
            <Badge>{t.status}</Badge>,
            t.assigned ? dateText(t.assigned) : "—",
            dateText(t.due),
          ])}
        />
      </Panel>
      {assigning && <AssignWorkerDialog db={db} command={command} close={() => setAssigning(false)} />}
    </>
  );
}

/** Quotations; in live mode the admin can issue one and edit those the client has not decided. */
function Quotations({ db, open, live, command }) {
  // null: closed; "new": issuing; otherwise the quotation being edited.
  const [editing, setEditing] = useState(null);
  const [starting, setStarting] = useState(null);
  return (
    <>
      <Panel
        title="Quotations"
        extra={live && (
          <button type="button" className="ad-primary" onClick={() => setEditing("new")}>
            Issue quotation
          </button>
        )}
      >
        <DataTable
          headers={["Quotation", "Summary / Brief", "Client", "Valid until", "Status", "Project", ...(live ? [""] : [])]}
          rows={db.quotations.map((q) => [
            <OpenLink onClick={() => open("quotation", q.id)}>{q.id}</OpenLink>,
            q.name,
            q.client,
            dateText(q.end),
            <Badge>{q.status}</Badge>,
            q.project ?? "Awaiting creation",
            ...(live
              ? [
                  q.status === "Pending" ? (
                    <button type="button" className="ad-secondary" onClick={() => setEditing(q)}>
                      Edit
                    </button>
                  ) : q.status === "Accepted" && !q.project ? (
                    <button type="button" className="ad-secondary" onClick={() => setStarting(q)}>
                      Create project
                    </button>
                  ) : (
                    ""
                  ),
                ]
              : []),
          ])}
        />
      </Panel>
      {editing && (
        <QuotationDialog
          db={db}
          command={command}
          quotation={editing === "new" ? null : editing}
          close={() => setEditing(null)}
        />
      )}
      {starting && <CreateProjectDialog db={db} command={command} quotation={starting} close={() => setStarting(null)} />}
    </>
  );
}

/** Projects, with create and update forms when the page is connected to the server. */
function ProjectsModule({ db, open, live, command }) {
  const [form, setForm] = useState(null);
  const action = live && (
    <>
      <button type="button" className="ad-secondary" onClick={() => setForm("update")}>Update project</button>
      <button type="button" className="ad-primary" onClick={() => setForm("create")}>Create project</button>
    </>
  );
  return (
    <>
      <Projects db={db} open={open} action={action} />
      {form === "create" && <CreateProjectDialog db={db} command={command} close={() => setForm(null)} />}
      {form === "update" && <UpdateProjectDialog db={db} command={command} close={() => setForm(null)} />}
    </>
  );
}

function PaymentsModule({ db, open, profile, live, command }) {
  const [recording, setRecording] = useState(false);
  // Admins record supplier payments only, so only the types that pay suppliers get the button.
  const action = live && (profile?.paymentKinds ?? []).includes("supplier") && (
    <button type="button" className="ad-primary" onClick={() => setRecording(true)}>Record payment</button>
  );
  return (
    <>
      <Finance db={db} open={open} profile={profile} action={action} statusFilter />
      {recording && <PaymentDialog db={db} command={command} close={() => setRecording(false)} />}
    </>
  );
}

function TransfersModule({ db, open, live, command }) {
  const [creating, setCreating] = useState(false);
  return (
    <>
      {live && (
        <Panel
          title="Material transfers"
          extra={<button type="button" className="ad-primary" onClick={() => setCreating(true)}>New transfer</button>}
        >
          <p className="ad-note">Pending transfers wait for approval. Stock moves once an approved transfer is completed.</p>
        </Panel>
      )}
      <ReviewQueue records={db.records.filter((r) => r.kind === "transfer")} open={open} />
      {creating && <TransferDialog db={db} command={command} close={() => setCreating(false)} />}
    </>
  );
}

const REQUEST_NEXT = { Pending: [["Approve", "Approved"], ["Reject", "Rejected"]], Approved: [["Mark fulfilled", "Fulfilled"]] };
const REQUEST_CONFIRM = {
  Approved: "Approving it accepts the engineer’s request for these materials.",
  Rejected: "Rejecting it closes the request; the engineer will need to send a new one.",
  Fulfilled: "Mark it fulfilled only once the project has received all of its materials. This cannot be undone.",
};

/** The decision buttons for one project material request, each confirmed first, with its own busy state and error. */
function RequestDecision({ request, command }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(null);
  const choices = REQUEST_NEXT[request.status] ?? [];
  if (!choices.length || request.numericId == null) return "—";
  async function decide(status) {
    setConfirming(null);
    setBusy(true);
    setError("");
    try {
      await command({ action: "setRequestStatus", pmrId: request.numericId, status });
    } catch (problem) {
      setError(problem?.message || "The server could not save this.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <span className="ad-actions ad-applicant-actions">
      {choices.map(([label, status]) => (
        <button key={status} type="button" className={status === "Rejected" ? "ad-secondary" : "ad-primary"} disabled={busy} onClick={() => setConfirming([label, status])}>
          {label}
        </button>
      ))}
      {error && <span role="alert" className="cl-error">{error}</span>}
      {confirming && (
        <Dialog compact title={`${confirming[0]} ${request.id}?`} close={() => setConfirming(null)}>
          <div className="ad-detail-body">
            <p>{REQUEST_CONFIRM[confirming[1]]}</p>
            <div className="ad-actions">
              <button type="button" className="ad-secondary" onClick={() => setConfirming(null)}>
                Cancel
              </button>
              <button type="button" className="ad-primary" onClick={() => decide(confirming[1])}>
                Confirm
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </span>
  );
}

export function Module({ name, db, open, profile, command, live = false }) {
  if (name === "Job Applications") return <JobApplications />;
  const kind = {
    "Work Requests": "work",
    "Pending Accounts": "account",
  };
  if (name === "Material Transfers") return <TransfersModule db={db} open={open} live={live} command={command} />;
  if (kind[name])
    return <ReviewQueue key={name} records={db.records.filter((r) => r.kind === kind[name])} open={open} />;
  if (name === "Projects") return <ProjectsModule db={db} open={open} live={live} command={command} />;
  if (name === "Staff") return <StaffDirectory db={db} open={open} />;
  if (name === "Payments") return <PaymentsModule db={db} open={open} profile={profile} live={live} command={command} />;
  if (name === "Company Material Requests") return <CompanyRequests db={db} open={open} live={live} command={command} />;
  if (name === "Supplier Offers") return <SupplierOffers db={db} open={open} />;
  if (name === "Complaints") return <Complaints db={db} open={open} />;
  if (name === "Messages") return <MessageInbox db={db} open={open} profile={profile} command={command} />;
  if (name === "Reports") return <Reports db={db} profile={profile} />;
  if (name === "Project Material Requests")
    return (
      <Inventory
        key={name}
        db={db}
        open={open}
        initialTab="Material requests"
        requestAction={live ? (request) => <RequestDecision request={request} command={command} /> : null}
      />
    );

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
      rows = (db.materials ?? materials).map((m) => [
        <OpenLink onClick={() => open("material", m.code)}>{m.name}</OpenLink>,
        m.code,
        m.unit,
      ]);
      break;
    case "Warehouses": {
      const warRows = db.warehouses ?? defaultWarehouses;
      const stockRows = db.stocks.filter(isWarehouseStock);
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
        .filter((s) => !isWarehouseStock(s))
        .map((s) => [
          siteName(db, s.site),
          <OpenLink onClick={() => open("material", s.code)}>{s.code}</OpenLink>,
          s.allocated,
          s.consumed,
          available(s),
        ]);
      break;
    case "Site Inspections":
      return <SiteInspections db={db} profile={profile} live={live} command={command} />;
    case "Tasks & Assignments":
      return <TasksAndAssignments db={db} live={live} command={command} />;
    case "Quotations":
      return <Quotations db={db} open={open} live={live} command={command} />;
    case "User Accounts & Permissions":
      return <UserAccountsDirectory db={db} users={db.users ?? []} profile={profile} live={live} command={command} />;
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
