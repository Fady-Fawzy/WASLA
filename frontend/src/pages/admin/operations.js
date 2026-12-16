// These helpers enforce SQL-aligned stock balances, account lifecycle transitions and admin review decisions.
import { formatDate } from "../../utils/dateFormat.js";
import { clients, day, kinds, materials, staff, suppliers, warehouse } from "./demoData.js";
import { isOpenOffer, offerKeyOf } from "../../services/schema/offerStatus.js";

/**
 * Admin types, stored in Administrator.Atitle. The Super Admin sees everything and is the only one
 * who creates admins. The General Admin sees everything except material handling; the Material Admin
 * sees material handling plus messages and complaints. Payments split the same way: the General
 * Admin verifies client payments, the Material Admin pays suppliers. The server enforces the same.
 */
export const ADMIN_TYPES = {
  super: { title: "Super Admin", groups: null, paymentKinds: ["supplier", "client"], createsAdmins: true },
  general: {
    title: "General Admin",
    groups: ["Operations", "Projects", "People", "Finance", "Communication", "Management"],
    paymentKinds: ["client"],
    createsAdmins: false,
  },
  material: { title: "Material Admin", groups: ["Inventory", "Procurement", "Finance", "Communication"], paymentKinds: ["supplier"], createsAdmins: false },
};
export const ADMIN_TITLES = Object.values(ADMIN_TYPES).map((t) => t.title);
export const adminTypeForTitle = (title) => Object.keys(ADMIN_TYPES).find((type) => ADMIN_TYPES[type].title === title) ?? null;

/** What an admin of `type` may see; an unknown type sees nothing. */
export function adminAccess(type) {
  const access = ADMIN_TYPES[type];
  return access
    ? { type, groups: access.groups, paymentKinds: access.paymentKinds, createsAdmins: access.createsAdmins }
    : { type: null, groups: [], paymentKinds: [], createsAdmins: false };
}

// The preview's built-in admins, one per type.
export const profiles = {
  super: { name: "Nour Hassan", role: "Super Admin", initials: "NH", ...adminAccess("super") },
  general: { name: "Dina Amin", role: "General Admin", initials: "DA", ...adminAccess("general") },
  material: { name: "Karim Nabil", role: "Material Admin", initials: "KN", ...adminAccess("material") },
};
export const can = (profile, group) => profile.groups === null || profile.groups.includes(group);
/**
 * Complaints are sent to the Super Admin (the only type with every group), who sees and resolves
 * them all. Every other admin files complaints and sees only their own. The server enforces the same.
 */
export const receivesComplaints = (profile) => profile?.groups === null;
/** Whether the profile sees a review record: its group, for payments its payment kind, and complaints the Super Admin only. */
export const canSeeRecord = (profile, record) =>
  Boolean(kinds[record.kind]) &&
  can(profile, kinds[record.kind][1]) &&
  (record.kind !== "complaint" || receivesComplaints(profile)) &&
  (record.kind !== "payment" || (profile.paymentKinds ?? ADMIN_TYPES.super.paymentKinds).includes(record.paymentKind ?? "supplier"));
// A transfer an admin approved is not done: they still complete it (the preview dispatches and then
// receives it), and only then does the stock move.
const TRANSFER_IN_PROGRESS = ["Approved", "Dispatched"];
// Waiting for this admin's decision. A supplier payment waits for its supplier, not for an admin.
export const pending = (item) =>
  (["Pending", "Open"].includes(item.status) || (item.kind === "transfer" && TRANSFER_IN_PROGRESS.includes(item.status))) &&
  item.decider !== "supplier";
export const reviewOrder = (a, b) =>
  Number(b.priority === "High") - Number(a.priority === "High") || a.date.localeCompare(b.date);

export const available = (s) => {
  if (!s) return 0;
  if (s.availableQuantity != null) return s.availableQuantity;
  return Number((Number(s.allocated ?? 0) - Number(s.consumed ?? 0)).toFixed(3));
};

// The live admin page registers the server's catalog here (see buildAdminWorkspace), so every panel
// that looks a code up by name or unit sees real materials; preview mode keeps the demo catalog.
let liveCatalog = null;
export function setMaterialCatalog(list) {
  liveCatalog = list ?? null;
}
// Lookups by id run inside table cells, often several per row: index each list once (per array, so a
// new catalog or project list is indexed again) instead of scanning it every time.
const indexes = new WeakMap();
function indexBy(list, key) {
  let index = indexes.get(list);
  if (!index) {
    index = new Map();
    for (const item of list) if (!index.has(item[key])) index.set(item[key], item);
    indexes.set(list, index);
  }
  return index;
}
export const material = (code) => indexBy(liveCatalog ?? materials, "code").get(code);
/** The materials the page knows: the server's catalog when live, else the demo one. */
export const materialCatalog = () => liveCatalog ?? materials;
/** Stock rows are warehouse balances (warehouseId) or project allocations (projectId). */
export const isWarehouseStock = (s) => s.warehouseId != null;

/** The value as a URL to open, only when it is a well-formed http(s) address; otherwise null. */
export function safeExternalUrl(value) {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value.trim())) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

/** The Payments page's status filter. It opens on Pending while anything waits for a decision. */
export const PAYMENT_STATUS_FILTERS = ["All", "Pending", "Verified", "Rejected"];
export const defaultPaymentFilter = (rows) => (rows.some((r) => r.status === "Pending") ? "Pending" : "All");
export const paymentsWithStatus = (rows, filter) => (filter === "All" ? rows : rows.filter((r) => r.status === filter));

// A missing amount (an inspection nobody has costed yet) shows a dash, not "EGP 0".
const groupedNumber = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 3 });
// Whole pounds stay whole (EGP 29,260); anything else shows its piastres (EGP 30,060.10, not 30,060.1).
const groupedMoney = new Intl.NumberFormat("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const money = (n) => {
  if (n == null) return "—";
  const value = Number(n);
  return "EGP " + (Number.isInteger(value) ? groupedNumber.format(value) : groupedMoney.format(value));
};
export const dateText = (d, fallback = "—") => formatDate(d, fallback);
export const siteName = (db, id) => indexBy(db.projects, "id").get(id)?.name ?? id;

/**
 * A company request's materials as table lines: [name, "code · target / unit"]. Requests from the
 * server list every material in `items` and use the catalog the page loaded; demo requests carry a
 * single `code` and `target` and use the demo catalog.
 */
export function requestMaterialLines(db, request) {
  const lines = request.items ?? [{ code: request.code, target: request.target }];
  return lines.map(({ code, target }) => {
    const known = db.materials?.find((m) => m.code === code) ?? material(code);
    return [known?.name ?? code, `${code} · Target ${money(target)} / ${known?.unit ?? "unit"}`];
  });
}

export function workerAvailabilityLabel(user) {
  if (!user || user.role !== "Worker") return "—";
  if ((user.accStatus ?? "Active") !== "Active") return "Inactive";
  return user.available ? "Available" : "Assigned";
}

/**
 * Whether a staff member works on a task: its supervisor, the worker the task names, or (since a task can
 * have several workers but names only one) any worker whose own current task it is.
 */
export const staffOnTask = (s, t) => t.supervisor === s.name || t.worker === s.name || (s.role === "Worker" && s.taskId != null && s.taskId === t.id);

export function activeStaffList(db) {
  return (db?.users ?? staff).filter(
    (s) => ["Engineer", "Worker"].includes(s.role) && (s.accStatus ?? "Active") === "Active",
  );
}

export function buildAdminSearchRows(db, records, profile) {
  const userList = db?.users ?? [];
  const clientRows = userList.filter((u) => u.role === "Client");
  const staffRows = userList.filter((u) => ["Engineer", "Worker"].includes(u.role));
  const supplierRows = userList.filter((u) => u.role === "Supplier");
  const activeClients = db?.users ? clientRows : clients;
  const activeStaff = db?.users ? staffRows : staff;
  const activeSuppliers = db?.users ? supplierRows : suppliers;
  // `records` are the ones this admin decides on; an admin who doesn't receive complaints still finds the ones they sent.
  const ownComplaints = receivesComplaints(profile) ? [] : (db?.records ?? []).filter((r) => r.kind === "complaint" && r.mine);

  // [open type, id, detail, title (optional), what kind of thing it is — shown on the result and searchable]
  return [
    ...(can(profile, "Projects") ? (db?.projects ?? []).map((p) => ["project", p.id, p.name, undefined, "Project"]) : []),
    ...[...records, ...ownComplaints].map((r) => ["record", r.id, r.title + " · " + r.who, undefined, kinds[r.kind]?.[0] ?? "Request"]),
    ...(can(profile, "People")
      ? [
          ...activeClients.map((c) => ["client", c.name, `${c.address ?? ""} · ${c.accStatus ?? "Active"}`, undefined, "Client"]),
          ...activeStaff.map((s) => ["staff", s.name, `${s.role} · ${s.specialty ?? "General"} · ${s.accStatus ?? "Active"}`, undefined, s.role ?? "Staff"]),
          ...activeSuppliers.map((s) => ["supplier", s.name, `${s.taxRegNo ?? ""} · ${s.address ?? ""}`, undefined, "Supplier"]),
        ]
      : []),
    ...(can(profile, "Inventory") ? (db?.materials ?? materials).map((m) => ["material", m.code, m.name, undefined, "Material"]) : []),
  ];
}

export const overdue = (task) => {
  const isDone = task.taskStatus ? task.taskStatus === "Completed" : Boolean(task.done);
  const due = task.deadlineDate ?? task.due;
  return Boolean(!isDone && due && due < day());
};

export function stockAt(db, site, code) {
  return db.stocks.find((s) => s.site === site && s.code === code);
}

export function actions(item) {
  // Server transfers (they carry `mtId`) move their stock in one step; demo ones dispatch, then receive.
  if (item.kind === "transfer" && item.status === "Approved") return [item.mtId != null ? "Complete transfer" : "Dispatch"];
  if (item.kind === "transfer" && item.status === "Dispatched") return ["Confirm receipt"];
  if (!pending(item)) return [];
  if (item.kind === "complaint") return ["Resolve"];
  const positive = { account: "Activate", payment: "Verify", offer: "Select offer" };
  return [positive[item.kind] ?? "Approve", "Reject"];
}

export function applyAction(db, profile, id, action, option) {
  if (action === "Create project") {
    const q = db.quotations.find((q) => q.id === id);
    if (!can(profile, "Projects") || q?.status !== "Accepted" || q.project)
      throw Error("An unused accepted quotation is required.");
    const project = {
      ...q,
      id: "PR-" + db.nextProject,
      quotation: q.id,
      start: day(),
      assignmentDate: day(),
      actualEnd: null,
      completion: 0,
      status: "In progress",
    };
    return {
      ...db,
      nextProject: db.nextProject + 1,
      projects: [...db.projects, project],
      quotations: db.quotations.map((row) => (row === q ? { ...q, project: project.id } : row)),
    };
  }

  if (action === "Set account status") {
    if (!can(profile, "Management") && !can(profile, "People")) {
      throw Error("Account status updates require People or Management access.");
    }
    const nextStatus = option;
    if (!["Active", "Inactive"].includes(nextStatus)) {
      throw Error("Account status transition must target Active or Inactive.");
    }
    const targetUser = (db.users ?? []).find((u) => u.userId === Number(id));
    if (!targetUser) throw Error("User account not found.");
    const users = db.users.map((u) => {
      if (u.userId !== Number(id)) return u;
      if (u.role === "Worker" && nextStatus === "Inactive") {
        return { ...u, accStatus: "Inactive", available: false, taskId: null, assignmentDate: null };
      }
      if (u.role === "Worker" && nextStatus === "Active") {
        return { ...u, accStatus: "Active", available: !u.taskId };
      }
      return { ...u, accStatus: nextStatus };
    });
    const tasks =
      targetUser.role === "Worker" && nextStatus === "Inactive"
        ? (db.tasks ?? []).map((t) => (t.worker === targetUser.name ? { ...t, worker: null, assigned: null } : t))
        : db.tasks;
    const records = (db.records ?? []).map((r) => {
      if (r.kind !== "account" || !pending(r) || r.userId !== Number(id)) return r;
      const decisionAction = nextStatus === "Active" ? "Activate" : "Reject";
      return {
        ...r,
        status: nextStatus === "Active" ? "Approved" : "Rejected",
        reviewer: profile.name,
        updatedAt: new Date().toISOString(),
        history: [...(r.history ?? []), { action: decisionAction, by: profile.name, date: day(), at: Date.now() }],
      };
    });
    return { ...db, users, tasks, records };
  }

  const item = db.records.find((r) => r.id === id);
  if (!item || !canSeeRecord(profile, item) || !actions(item).includes(action))
    throw Error("This action is unavailable.");

  const stocks = db.stocks.map((s) => ({ ...s }));
  let users = db.users ? db.users.map((u) => ({ ...u })) : undefined;
  let supplierOffers = db.supplierOffers.map((o) => ({ ...o }));

  const next = {
    ...item,
    reviewer: profile.name,
    updatedAt: new Date().toISOString(),
    history: [...(item.history ?? []), { action, by: profile.name, date: day(), at: Date.now() }],
  };
  const statuses = {
    Approve: "Approved",
    Activate: "Approved",
    Reject: "Rejected",
    Verify: "Verified",
    Resolve: "Resolved",
    Dispatch: "Dispatched",
    "Confirm receipt": "Received",
    "Select offer": "Selected",
    "Complete transfer": "Completed",
  };
  next.status = statuses[action];

  if (item.kind === "account" && users && item.userId != null) {
    const targetStatus = action === "Activate" ? "Active" : "Inactive";
    users = users.map((u) => (u.userId === item.userId ? { ...u, accStatus: targetStatus } : u));
  }

  if (item.kind === "payment" && action === "Verify") {
    next.verificationDate = day();
  }

  if (action === "Select offer") {
    // `option` names a whole offer: every material line of it is accepted, and like the server the
    // request's other open offers are rejected.
    const selected = supplierOffers.find((o) => offerKeyOf(o) === option);
    const request = db.companyRequests.find((r) => r.id === item.who && r.reviewId === item.id);
    if (!selected || !request || selected.requestId !== request.id || selected.valid < day())
      throw Error("Choose a valid supplier offer for this request.");
    next.offer = option;
    supplierOffers = supplierOffers.map((o) => {
      if (o.requestId !== request.id) return o;
      if (offerKeyOf(o) === option) return { ...o, status: "Accepted" };
      return isOpenOffer(o, day()) ? { ...o, status: "Rejected" } : o;
    });
  }

  if (item.kind === "transfer" && action === "Complete transfer") {
    // A transfer recorded from a suggestion moves all its lines in one step, like the server's completion.
    for (const line of item.items ?? [{ code: item.code, qty: item.qty }]) {
      const source = stocks.find((s) => s.site === item.from && s.code === line.code);
      if (!source || !(line.qty > 0) || line.qty > available(source)) throw Error("The source has insufficient stock to complete this transfer.");
      if (source.availableQuantity != null) source.availableQuantity = Number((source.availableQuantity - line.qty).toFixed(3));
      else source.allocated = Number((source.allocated - line.qty).toFixed(3));
      let dest = stocks.find((s) => s.site === item.to && s.code === line.code);
      if (!dest) {
        dest = item.to === warehouse
          ? { site: warehouse, warehouseId: 1, code: line.code, availableQuantity: 0 }
          : { site: item.to, projectId: db.projects.find((p) => p.id === item.to)?.numericId, code: line.code, allocated: 0, consumed: 0 };
        stocks.push(dest);
      }
      if (dest.availableQuantity != null) dest.availableQuantity = Number((dest.availableQuantity + line.qty).toFixed(3));
      else dest.allocated = Number((dest.allocated + line.qty).toFixed(3));
    }
  } else if (item.kind === "transfer" && action !== "Reject") {
    const source = stocks.find((s) => s.site === item.from && s.code === item.code);
    if (
      !source ||
      item.from === item.to ||
      !Number.isFinite(item.qty) ||
      item.qty <= 0
    ) {
      throw Error("Check the material code, locations and quantity.");
    }
    if (action === "Approve") {
      if (item.qty > available(source)) {
        throw Error("The source has insufficient available stock.");
      }
    } else if (action === "Dispatch") {
      if (item.qty > available(source)) {
        throw Error("Source stock is insufficient for dispatch.");
      }
      if (source.availableQuantity != null) {
        source.availableQuantity = Number((source.availableQuantity - item.qty).toFixed(3));
      } else {
        source.allocated = Number((source.allocated - item.qty).toFixed(3));
      }
    } else {
      let dest = stocks.find((s) => s.site === item.to && s.code === item.code);
      if (!dest) {
        dest = item.to === warehouse
          ? { site: warehouse, warehouseId: 1, code: item.code, availableQuantity: 0 }
          : { site: item.to, code: item.code, allocated: 0, consumed: 0 };
        stocks.push(dest);
      }
      if (dest.availableQuantity != null) {
        dest.availableQuantity = Number((dest.availableQuantity + item.qty).toFixed(3));
      } else {
        dest.allocated = Number((dest.allocated + item.qty).toFixed(3));
      }
    }
  }

  return {
    ...db,
    stocks,
    supplierOffers,
    ...(users ? { users } : {}),
    records: db.records.map((r) => (r === item ? next : r)),
  };
}

export function resolveDetailTarget(selection, db) {
  if (!selection || !selection.type) {
    return { found: false, title: "Record unavailable", message: "This record is unavailable in the current workspace." };
  }
  const { type, id } = selection;
  switch (type) {
    case "record": {
      const item = db.records.find((r) => r.id === id);
      return item && kinds[item.kind]
        ? { found: true, type, item }
        : { found: false, title: "Record unavailable", message: "This record is unavailable in the current workspace." };
    }
    case "project": {
      const item = db.projects.find((p) => p.id === id);
      return item
        ? { found: true, type, item }
        : { found: false, title: "Project unavailable", message: "This project is unavailable in the current workspace." };
    }
    case "message": {
      const item = db.messages.find((m) => m.id === id);
      return item
        ? { found: true, type, item }
        : { found: false, title: "Message unavailable", message: "This conversation is unavailable in the current workspace." };
    }
    case "companyRequest": {
      const request = db.companyRequests.find((r) => r.id === id);
      if (!request) {
        return { found: false, title: "Company request unavailable", message: "This company request is unavailable in the current workspace." };
      }
      const review = db.records.find((r) => r.id === request.reviewId) ?? null;
      return { found: true, type, request, review };
    }
    case "supplierOffer": {
      const offer = db.supplierOffers.find((o) => o.id === id);
      const request = offer ? db.companyRequests.find((r) => r.id === offer.requestId) : null;
      if (!offer || !request) {
        return { found: false, title: "Supplier offer unavailable", message: "This supplier offer is unavailable in the current workspace." };
      }
      const review = db.records.find((r) => r.id === request.reviewId) ?? null;
      return { found: true, type, offer, request, review };
    }
    case "quotation": {
      const item = db.quotations.find((q) => q.id === id);
      return item
        ? { found: true, type, item }
        : { found: false, title: "Quotation unavailable", message: "This quotation is unavailable in the current workspace." };
    }
    case "client": {
      const fromUsers = (db.users ?? []).find((u) => u.role === "Client" && (u.name === id || u.displayRef === id));
      const item = fromUsers ?? clients.find((c) => c.name === id || c.id === id);
      return item
        ? { found: true, type, item }
        : { found: false, title: "Client unavailable", message: "This client is unavailable in the current workspace." };
    }
    case "supplier": {
      const fromUsers = (db.users ?? []).find((u) => u.role === "Supplier" && (u.name === id || u.displayRef === id));
      const item = fromUsers ?? suppliers.find((s) => s.name === id || s.id === id);
      return item
        ? { found: true, type, item }
        : { found: false, title: "Supplier unavailable", message: "This supplier is unavailable in the current workspace." };
    }
    case "material": {
      const item = material(id);
      return item
        ? { found: true, type, item }
        : { found: false, title: "Material unavailable", message: "This material is unavailable in the current workspace." };
    }
    case "staff": {
      const fromUsers = (db.users ?? []).find(
        (s) => ["Engineer", "Worker", "Administrator"].includes(s.role) && (s.name === id || s.displayRef === id),
      );
      const item = fromUsers ?? selection.person ?? staff.find((s) => s.name === id || s.id === id);
      return item
        ? { found: true, type, item }
        : { found: false, title: "Staff profile unavailable", message: "This staff profile is unavailable in the current workspace." };
    }
    default:
      return { found: false, title: "Record unavailable", message: "This record is unavailable in the current workspace." };
  }
}
