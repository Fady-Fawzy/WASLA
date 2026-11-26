// These helpers calculate balances and apply the demo review decisions.
import { day, kinds, materials, warehouse } from "./demoData.js";

export const profiles = {
  ceo: { name: "Nour Hassan", role: "CEO / Super Admin", initials: "NH", groups: null },
  finance: { name: "Dina Amin", role: "Finance administrator", initials: "DA", groups: ["Finance"] },
};
export const can = (profile, group) => profile.groups === null || profile.groups.includes(group);
export const pending = (item) => ["Pending", "Open"].includes(item.status);
export const reviewOrder = (a, b) =>
  Number(b.priority === "High") - Number(a.priority === "High") || a.date.localeCompare(b.date);
export const available = (s) => (s ? s.allocated - s.consumed - s.reserved : 0);
export const material = (code) => materials.find((m) => m.code === code);
export const money = (n) => "EGP " + Number(n).toLocaleString("en-GB");
export const dateText = (d) =>
  new Date(d.slice(0, 10) + "T12:00:00").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
export const siteName = (db, id) => db.projects.find((p) => p.id === id)?.name ?? id;
export const overdue = (task) => !task.done && task.due < day();
export function stockAt(db, site, code) {
  return db.stocks.find((s) => s.site === site && s.code === code);
}
export function shortage(db, request) {
  const outstanding = request.qty - request.fulfilled;
  const committed = db.records
    .filter((r) => r.request === request.id && ["Approved", "Dispatched"].includes(r.status))
    .reduce((n, r) => n + r.qty, 0);
  const needed = Math.max(0, outstanding - committed);
  const surplus = db.stocks
    .filter((s) => s.code === request.code && s.site !== warehouse && s.site !== request.project)
    .reduce((n, s) => n + Math.min(s.surplus, available(s)), 0);
  const central = available(stockAt(db, warehouse, request.code));
  const transfer = Math.min(needed, surplus);
  const fromWarehouse = Math.min(needed - transfer, central);
  return {
    outstanding,
    committed,
    surplus,
    central,
    transfer,
    fromWarehouse,
    procure: needed - transfer - fromWarehouse,
  };
}
export function actions(item) {
  if (item.kind === "transfer" && item.status === "Approved") return ["Dispatch"];
  if (item.kind === "transfer" && item.status === "Dispatched") return ["Confirm receipt"];
  if (!pending(item)) return [];
  if (item.kind === "complaint") return ["Resolve"];
  const positive = { job: "Accept", payment: "Verify", offer: "Select offer" };
  return [positive[item.kind] ?? "Approve", "Reject"];
}

export function applyAction(db, profile, id, action, offerId) {
  if (action === "Create project") {
    const q = db.quotations.find((q) => q.id === id);
    if (!can(profile, "Projects") || q?.status !== "Accepted" || q.project)
      throw Error("An unused accepted quotation is required.");
    const project = {
      ...q,
      id: "PR-" + db.nextProject,
      quotation: q.id,
      start: day(),
      completion: 0,
      status: "Planning",
    };
    return {
      ...db,
      nextProject: db.nextProject + 1,
      projects: [...db.projects, project],
      quotations: db.quotations.map((row) => (row === q ? { ...q, project: project.id } : row)),
    };
  }
  const item = db.records.find((r) => r.id === id);
  if (!item || !can(profile, kinds[item.kind][1]) || !actions(item).includes(action))
    throw Error("This action is unavailable.");
  const stocks = db.stocks.map((s) => ({ ...s }));
  const requests = db.requests.map((r) => ({ ...r }));
  const next = {
    ...item,
    reviewer: profile.name,
    updatedAt: new Date().toISOString(),
    history: [...(item.history ?? []), { action, by: profile.name, date: day(), at: Date.now() }],
  };
  const statuses = {
    Approve: "Approved",
    Reject: "Rejected",
    Verify: "Verified",
    Accept: "Accepted",
    Resolve: "Resolved",
    Dispatch: "Dispatched",
    "Confirm receipt": "Received",
    "Select offer": "Selected",
  };
  next.status = statuses[action];
  if (action === "Select offer") {
    const selected = db.supplierOffers.find((o) => o.id === offerId);
    const request = db.companyRequests.find(r => r.id === item.who && r.reviewId === item.id);
    if (!selected || !request || selected.requestId !== request.id || selected.code !== request.code || selected.valid < day())
      throw Error("Choose a valid supplier offer for this request.");
    next.offer = selected.id;
  }
  if (item.kind === "surplus" && action === "Approve") {
    const source = stocks.find((s) => s.site === item.project && s.code === item.code);
    if (!source || item.qty <= 0 || item.qty > available(source) - source.surplus)
      throw Error("Not enough undeclared stock at this project.");
    source.surplus += item.qty;
  }
  if (item.kind === "transfer" && action !== "Reject") {
    const source = stocks.find((s) => s.site === item.from && s.code === item.code);
    const request = requests.find((r) => r.id === item.request);
    if (
      !source ||
      !request ||
      item.from === item.to ||
      request.project !== item.to ||
      request.code !== item.code ||
      !Number.isFinite(item.qty) ||
      item.qty <= 0
    )
      throw Error("Check the material code, locations and quantity.");
    if (action === "Approve") {
      if (item.qty > available(source) || (source.site !== warehouse && item.qty > source.surplus))
        throw Error("The source has insufficient transferable stock.");
      const plan = shortage(db, request);
      if (item.qty > plan.outstanding - plan.committed)
        throw Error("This quantity exceeds the outstanding request.");
      source.reserved += item.qty;
      if (source.site !== warehouse) source.surplus -= item.qty;
    } else if (action === "Dispatch") {
      if (source.reserved < item.qty || source.allocated - source.consumed < item.qty)
        throw Error("Reserved stock is insufficient for dispatch.");
      source.reserved -= item.qty;
      source.allocated -= item.qty;
    } else {
      let dest = stocks.find((s) => s.site === item.to && s.code === item.code);
      if (!dest) {
        dest = { site: item.to, code: item.code, allocated: 0, consumed: 0, reserved: 0, surplus: 0 };
        stocks.push(dest);
      }
      dest.allocated += item.qty;
      request.fulfilled += item.qty;
    }
  }
  return { ...db, stocks, requests, records: db.records.map((r) => (r === item ? next : r)) };
}
