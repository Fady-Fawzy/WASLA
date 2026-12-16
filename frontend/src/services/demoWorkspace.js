// This local service connects workspace screens to demo data and commands.
import { initialData, clients, staff, materials, suppliers, warehouse, day } from "../pages/admin/demoData.js";
import { applyAction, can, profiles, receivesComplaints } from "../pages/admin/operations.js";
import { offerKeyOf } from "./schema/offerStatus.js";
import { decidePreviewSuggestion, refreshPreviewRequests } from "../pages/admin/movementPreview.js";
import { clientAccounts, createClientDemo } from "../pages/client/demoData.js";
import { clientView, updateDemo } from "../pages/client/clientState.js";
import { createEngineerDemo, engineerAccounts, materialsCatalog } from "../pages/engineer/demoData.js";
import { engineerView, updateEngineerDemo } from "../pages/engineer/engineerState.js";
import { createWorkerDemo, staffDirectory as workerEngDirectory, workerAccounts } from "../pages/worker/demoData.js";
import { workerView, updateWorkerDemo } from "../pages/worker/workerState.js";
import { adminContacts as supplierAdmins, createSupplierDemo, materialsCatalog as supplierMaterials, supplierAccounts } from "../pages/supplier/demoData.js";
import { supplierView, updateSupplierDemo } from "../pages/supplier/supplierState.js";

export function createDemoWorkspace(role) {
  if (role === "admin") return initialData();
  if (role === "client") return createClientDemo();
  if (role === "engineer") return createEngineerDemo();
  if (role === "supplier") return createSupplierDemo();
  if (role === "worker") return createWorkerDemo();
  throw Error("This workspace is not implemented.");
}

export const viewClientWorkspace = clientView;
export const viewEngineerWorkspace = engineerView;
export const viewSupplierWorkspace = supplierView;
export const viewWorkerWorkspace = workerView;

export function executeDemoCommand(role, state, actor, command) {
  if (role === "client") return updateDemo(state, actor, command);
  if (role === "engineer") return updateEngineerDemo(state, actor, command);
  if (role === "supplier") return updateSupplierDemo(state, actor, command);
  if (role === "worker") return updateWorkerDemo(state, actor, command);
  if (role !== "admin") throw Error("This workspace is not implemented.");
  const { id, action, text, subject, offer, status } = command;
  if (action === "setAccountStatus") return applyAction(state, actor, id, "Set account status", status);
  if (action === "fileComplaint") return fileAdminComplaint(state, actor, command);
  if (action === "decideSuggestion") {
    // Suggested material movements are for the admins who handle inventory only.
    if (!can(actor, "Inventory")) throw Error("Material movements are unavailable for your current permissions.");
    return decidePreviewSuggestion(state, actor, command);
  }
  if (!["readMessage", "sendMessage"].includes(action)) {
    const next = applyAction(state, actor, id, action, offer);
    // Completing a transfer re-derives the destination's request statuses, as the server does.
    const completed = action === "Complete transfer" ? next.records.find((r) => r.id === id) : null;
    const destination = completed && next.projects.find((p) => p.id === completed.to)?.numericId;
    return destination == null ? next : { ...next, requests: refreshPreviewRequests(next, [destination]) };
  }
  const message = state.messages.find(row => row.id === id);
  if (!can(actor, "Communication") || !message || ![message.from, message.to].includes(actor.name))
    throw Error("This conversation is unavailable for your current permissions.");
  const body = typeof text === "string" ? text.trim() : "";
  const cleanSubject = typeof subject === "string" && subject.trim() ? subject.trim().slice(0, 255) : (message.subject ?? message.name);
  if (action === "sendMessage" && (!cleanSubject || !body || body.length > 2000)) throw Error("Enter a subject and message of 1–2000 characters.");
  const recipient = actor.name === message.to ? message.from : message.to;
  const date = new Date().toISOString();
  return { ...state, messages: state.messages.map(row => row !== message ? row : {
    ...row, unread: false,
    ...(action === "sendMessage" ? { subject: cleanSubject, body, date, thread: [...row.thread,
      { id: row.id + "-" + row.thread.length, from: actor.name, to: recipient, subject: cleanSubject, date, text: body }] } : {}),
  }) };
}

export function procurementView(db) {
  const requests = db.companyRequests.map(request => ({ ...request,
    status: db.records.find(row => row.id === request.reviewId)?.status ?? request.status ?? "Unavailable" }));
  const offers = db.supplierOffers.map(offer => {
    const request = requests.find(row => row.id === offer.requestId);
    const review = db.records.find(row => row.id === request?.reviewId);
    const expired = offer.valid < day();
    // Server offers carry their stored status; demo offers derive it from the review record.
    return { ...offer, status: review?.offer && review.offer === offerKeyOf(offer) ? "Selected" : offer.status ?? (expired ? "Expired" : "Submitted") };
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

export function auditDemoReferences(admin, client, engineer = null, worker = null, supplier = null) {
  const errors = [];
  const check = (valid, label) => { if (!valid) errors.push(label); };
  const adminUsers = [...clients, ...staff, ...suppliers, ...Object.values(profiles)].map(row => row.name);
  const clientUsers = [...clientAccounts.map(row => row.userId), ...staff.map((_, i) => i + 1), 1, 2, 3, 4];
  admin.records.filter(row => row.kind === "work").forEach(row => check(clients.some(c => c.name === row.who), row.id + ": client"));
  admin.quotations.forEach(row => check((row.requestId.startsWith("WR-QT") || admin.records.some(r => r.id === row.requestId && r.kind === "work" && r.who === row.client)), row.id + ": request"));
  admin.projects.forEach(row => {
    check(admin.quotations.some(q => q.id === row.quotation && q.status === "Accepted" && q.project === row.id && q.client === row.client), row.id + ": accepted quote");
    check(staff.some(s => s.name === row.engineer && s.role === "Engineer"), row.id + ": engineer");
  });
  admin.records.filter(r => r.kind === "payment").forEach(row => check(suppliers.some(s => s.name === row.who) && admin.supplierOffers.some(o => o.id === row.supplierOfferId) && (!row.project || admin.projects.some(p => p.id === row.project)), row.id + ": supplier payment"));
  admin.supplierOffers.forEach(row => check(admin.companyRequests.some(r => r.id === row.requestId && r.code === row.code) && suppliers.some(s => s.name === row.supplier), row.id + ": company request"));
  admin.stocks.forEach(row => check(materials.some(m => m.code === row.code) && (row.site === warehouse || admin.projects.some(p => p.id === row.site)), row.site + ": stock"));
  admin.records.filter(r => r.kind === "transfer").forEach(row => check([row.from, row.to].every(site => site === warehouse || admin.projects.some(p => p.id === site)) && row.from !== row.to && row.qty > 0, row.id + ": locations"));
  admin.messages.forEach(row => check(Boolean(row.subject?.trim()) && row.thread.every(m => adminUsers.includes(m.from) && adminUsers.includes(m.to)), row.id + ": participants"));
  client.requests.forEach(row => check(clientAccounts.some(a => a.userId === row.clientId), "WR-" + row.id + ": client"));
  client.quotations.forEach(row => check(client.requests.some(r => r.id === row.workRequestId), "CQ-" + row.id + ": request"));
  client.projects.forEach(row => {
    const q = client.quotations.find(item => item.id === row.clientQuotationId);
    check(Boolean(q && q.decisionStatus === "Accepted"), "PR-" + row.id + ": accepted quote");
    check(Number.isInteger(row.leaderEngId) && row.leaderEngId > 0, "PR-" + row.id + ": engineer");
  });
  client.inspections.forEach(row => check(row.projectId == null || client.projects.some(p => p.id === row.projectId), "SI-" + row.id + ": project"));
  client.messages.forEach(row => check(clientUsers.includes(row.senderId) && clientUsers.includes(row.recipientId) && Boolean(row.subject?.trim()), "MSG-" + row.id + ": participants"));
  if (engineer) {
    const engineerIds = engineerAccounts.map(e => e.userId);
    const workerIds = engineer.workers.map(w => w.userId);
    const validUsers = new Set([...engineerIds, ...workerIds, 1, 2]);
    engineer.projects.forEach(row => {
      check(admin.projects.some(p => p.id === "PR-" + row.id && p.name === row.name && p.status === row.status), "engineer PR-" + row.id + ": project");
      check(engineerIds.includes(row.leaderEngId), "engineer PR-" + row.id + ": leader");
    });
    engineer.tasks.forEach(row => {
      check(engineer.projects.some(p => p.id === row.projectId), "engineer PT-" + row.id + ": task project");
      check(engineerIds.includes(row.supervisorEngId), "engineer PT-" + row.id + ": supervisor");
    });
    engineer.workers.forEach(w => {
      check(w.taskId == null || engineer.tasks.some(t => t.id === w.taskId), "engineer WRK-" + w.userId + ": single task");
    });
    engineer.stocks.forEach(row => check(materialsCatalog.some(m => m.code === row.materialCode) && engineer.projects.some(p => p.id === row.projectId), "engineer PR-" + row.projectId + ": stock"));
    engineer.materialRequests.forEach(row => check(engineer.projects.some(p => p.id === row.projectId) && row.items.every(i => materialsCatalog.some(m => m.code === i.materialCode)), "engineer PMR-" + row.id + ": material request"));
    engineer.inspections.forEach(row => check(engineerIds.includes(row.condEngineerId) && row.projectId != null && engineer.projects.some(p => p.id === row.projectId), "engineer SI-" + row.id + ": inspection"));
    engineer.messages.forEach(m => check(validUsers.has(m.senderId) && validUsers.has(m.recipientId) && Boolean(m.subject?.trim()), "engineer MSG-" + m.id + ": message"));
  }
  if (worker) {
    const engineerIds = workerEngDirectory.map(s => s.userId);
    const workerIds = workerAccounts.map(w => w.userId);
    const validUsers = new Set([...engineerIds, ...workerIds]);
    worker.projects.forEach(row => {
      check(admin.projects.some(p => p.id === row.displayRef && p.name === row.name && p.status === row.status), "worker " + row.displayRef + ": project");
    });
    worker.tasks.forEach(row => {
      check(worker.projects.some(p => p.id === row.projectId), "worker " + row.displayRef + ": task project");
      check(engineerIds.includes(row.supervisorEngId), "worker " + row.displayRef + ": supervisor");
    });
    worker.workers.forEach(w => {
      check(w.taskId == null || worker.tasks.some(t => t.id === w.taskId), "worker WRK-" + w.userId + ": single task");
    });
    worker.messages.forEach(m => {
      check(validUsers.has(m.senderId) && validUsers.has(m.recipientId) && Boolean(m.subject?.trim()), "worker MSG-" + m.id + ": message");
    });
  }
  if (supplier) {
    const supplierIds = supplierAccounts.map(s => s.userId);
    const adminIds = supplierAdmins.map(a => a.userId);
    const validUsers = new Set([...supplierIds, ...adminIds]);
    const matCodes = new Set(supplierMaterials.map(m => m.code));
    supplier.companyRequests.forEach(cmr => {
      cmr.items.forEach(line => {
        check(matCodes.has(line.materialCode) && line.qty === undefined && line.quantity === undefined, "supplier CMR-" + cmr.id + ": request line");
      });
    });
    supplier.supplierOffers.forEach(o => {
      check(supplierIds.includes(o.supplierId) && supplier.companyRequests.some(cmr => cmr.id === o.companyMaterialRequestId), "supplier SO-" + o.id + ": offer");
      o.items.forEach(line => check(matCodes.has(line.materialCode) && line.qty > 0, "supplier SO-" + o.id + ": line"));
    });
    supplier.payments.forEach(p => {
      check(supplier.supplierOffers.some(o => o.id === p.supplierOfferId) && adminIds.includes(p.adminId), "supplier " + p.payRef + ": payment");
    });
    supplier.messages.forEach(m => check(validUsers.has(m.senderId) && validUsers.has(m.recipientId) && Boolean(m.subject?.trim()), "supplier MSG-" + m.id + ": message"));
    supplier.complaints.forEach(c => check(supplierIds.includes(c.compUserId) && Boolean(c.subject?.trim()), "supplier CMP-" + c.id + ": complaint"));
  }
  return errors;
}

/** Preview of COMM-004 for admins: a General or Material Admin sends a complaint to the Super Admin. */
function fileAdminComplaint(state, actor, { subject, body }) {
  if (receivesComplaints(actor)) throw Error("Complaints are sent to the Super Admin, so the Super Admin does not file them.");
  const cleanSubject = typeof subject === "string" ? subject.trim() : "";
  const cleanBody = typeof body === "string" ? body.trim() : "";
  if (!cleanSubject || cleanSubject.length > 255 || !cleanBody || cleanBody.length > 2000)
    throw Error("Enter a subject of up to 255 characters and details of up to 2000.");
  const next = 1 + Math.max(0, ...state.records.filter((r) => r.kind === "complaint").map((r) => Number(r.id.replace(/\D/g, "")) || 0));
  const complaint = {
    id: "CMP-" + String(next).padStart(3, "0"),
    kind: "complaint",
    title: cleanSubject,
    who: actor.name,
    date: day(),
    priority: "Normal",
    status: "Open",
    fields: { Contact: actor.name, Details: cleanBody },
    mine: true,
  };
  return { ...state, records: [complaint, ...state.records] };
}
