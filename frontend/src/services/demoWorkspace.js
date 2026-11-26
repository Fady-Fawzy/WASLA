// This local service connects workspace screens to demo data and commands.
import { initialData, clients, staff, materials, suppliers, warehouse, day } from "../pages/admin/demoData.js";
import { applyAction, can, profiles } from "../pages/admin/operations.js";
import { accounts, createClientDemo } from "../pages/client/demoData.js";
import { clientView, updateDemo } from "../pages/client/clientState.js";

export function createDemoWorkspace(role) {
  if (role === "admin") return initialData();
  if (role === "client") return createClientDemo();
  throw Error("This workspace is not implemented.");
}

export const viewClientWorkspace = clientView;

export function executeDemoCommand(role, state, actor, command) {
  if (role === "client") return updateDemo(state, actor, command);
  if (role !== "admin") throw Error("This workspace is not implemented.");
  const { id, action, text, offer } = command;
  if (!["readMessage", "sendMessage"].includes(action)) return applyAction(state, actor, id, action, offer);
  const message = state.messages.find(row => row.id === id);
  if (!can(actor, "Communication") || !message || ![message.from, message.to].includes(actor.name))
    throw Error("This conversation is unavailable for this demo profile.");
  const body = typeof text === "string" ? text.trim() : "";
  if (action === "sendMessage" && (!body || body.length > 2000)) throw Error("Write a message of 1–2000 characters.");
  const recipient = actor.name === message.to ? message.from : message.to;
  const date = new Date().toISOString();
  return { ...state, messages: state.messages.map(row => row !== message ? row : {
    ...row, unread: false,
    ...(action === "sendMessage" ? { body, date, thread: [...row.thread,
      { id: row.id + "-" + row.thread.length, from: actor.name, to: recipient, date, text: body }] } : {}),
  }) };
}

export function procurementView(db) {
  const requests = db.companyRequests.map(request => ({ ...request,
    status: db.records.find(row => row.id === request.reviewId)?.status ?? "Unavailable" }));
  const offers = db.supplierOffers.map(offer => {
    const request = requests.find(row => row.id === offer.requestId);
    const review = db.records.find(row => row.id === request?.reviewId);
    const expired = offer.valid < day();
    return { ...offer, status: review?.offer === offer.id ? "Selected" : expired ? "Expired" : "Submitted" };
  });
  return { requests, offers };
}

export function filterModuleRows(rows, { query = "", status = "All statuses", sort = "Newest first", fields = [] } = {}) {
  const term = query.trim().toLowerCase();
  return rows.filter(row => (status === "All statuses" || row.status === status) &&
    (!term || fields.map(key => row[key] ?? "").join(" ").toLowerCase().includes(term)))
    .sort((a, b) => sort === "Price: low first" ? a.price - b.price : sort === "Reference" ? a.id.localeCompare(b.id) :
      (sort === "Oldest first" ? 1 : -1) * String(a.date ?? a.issued).localeCompare(String(b.date ?? b.issued)));
}

export function auditDemoReferences(admin, client) {
  const errors = [];
  const check = (valid, label) => { if (!valid) errors.push(label); };
  const adminUsers = [...clients, ...staff, ...suppliers, ...Object.values(profiles)].map(row => row.name);
  const clientUsers = [...accounts.map(row => row.name), ...staff.map(row => row.name), "WASLA support", "You"];
  admin.records.filter(row => row.kind === "work").forEach(row => check(clients.some(c => c.name === row.who), row.id + ": client"));
  admin.quotations.forEach(row => check(admin.records.some(r => r.id === row.requestId && r.kind === "work" && r.who === row.client), row.id + ": request"));
  admin.projects.forEach(row => {
    check(admin.quotations.some(q => q.id === row.quotation && q.status === "Accepted" && q.project === row.id && q.client === row.client), row.id + ": accepted quote");
    check(staff.some(s => s.name === row.engineer && s.role === "Engineer"), row.id + ": engineer");
  });
  admin.records.filter(r => r.kind === "payment").forEach(row => check(admin.projects.some(p => p.id === row.project && p.client === row.who), row.id + ": payment project"));
  admin.supplierOffers.forEach(row => check(admin.companyRequests.some(r => r.id === row.requestId && r.code === row.code) && suppliers.some(s => s.name === row.supplier), row.id + ": company request"));
  admin.stocks.forEach(row => check(materials.some(m => m.code === row.code) && (row.site === warehouse || admin.projects.some(p => p.id === row.site)), row.site + ": stock"));
  admin.records.filter(r => r.kind === "transfer").forEach(row => check([row.from, row.to].every(site => site === warehouse || admin.projects.some(p => p.id === site)) && admin.requests.some(r => r.id === row.request && r.project === row.to && r.code === row.code), row.id + ": locations"));
  admin.messages.forEach(row => row.thread.forEach(m => check(adminUsers.includes(m.from) && adminUsers.includes(m.to), row.id + ": participants")));
  client.requests.forEach(row => check(accounts.some(a => a.id === row.clientId), row.id + ": client"));
  client.quotes.forEach(row => check(client.requests.some(r => r.id === row.requestId && r.clientId === row.clientId), row.id + ": request"));
  client.projects.forEach(row => {
    check(client.quotes.some(q => q.id === row.quoteId && q.status === "Accepted" && q.clientId === row.clientId), row.id + ": accepted quote");
    check(staff.some(s => s.name === row.engineer && s.role === "Engineer"), row.id + ": engineer");
  });
  client.payments.forEach(row => check(client.projects.some(p => p.id === row.projectId && p.clientId === row.clientId), row.id + ": payment project"));
  client.conversations.forEach(row => check(clientUsers.includes(row.contact) && row.messages.every(m => clientUsers.includes(m.author)), row.id + ": participants"));
  return errors;
}
