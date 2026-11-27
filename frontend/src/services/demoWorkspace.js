// This local service connects workspace screens to demo data and commands.
import { initialData, clients, staff, materials, suppliers, warehouse, day } from "../pages/admin/demoData.js";
import { applyAction, can, profiles } from "../pages/admin/operations.js";
import { clientAccounts, createClientDemo } from "../pages/client/demoData.js";
import { clientView, updateDemo } from "../pages/client/clientState.js";
import { createEngineerDemo } from "../pages/engineer/demoData.js";
import { engineerView, updateEngineerDemo, notificationTarget } from "../pages/engineer/engineerState.js";
import { createWorkerDemo } from "../pages/worker/demoData.js";
import { workerView, updateWorkerDemo, workerNotificationTarget, validWorkerConversation, validCompletionRequest } from "../pages/worker/workerState.js";

export function createDemoWorkspace(role) {
  if (role === "admin") return initialData();
  if (role === "client") return createClientDemo();
  if (role === "engineer") return createEngineerDemo();
  if (role === "worker") return createWorkerDemo();
  throw Error("This workspace is not implemented.");
}

export const viewClientWorkspace = clientView;
export const viewEngineerWorkspace = engineerView;
export const viewWorkerWorkspace = workerView;

export function executeDemoCommand(role, state, actor, command) {
  if (role === "client") return updateDemo(state, actor, command);
  if (role === "engineer") return updateEngineerDemo(state, actor, command);
  if (role === "worker") return updateWorkerDemo(state, actor, command);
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

export function auditDemoReferences(admin, client, engineer = null, worker = null) {
  const errors = [];
  const check = (valid, label) => { if (!valid) errors.push(label); };
  const adminUsers = [...clients, ...staff, ...suppliers, ...Object.values(profiles)].map(row => row.name);
  const clientUsers = [...clientAccounts.map(row => row.userId), ...staff.map((_, i) => i + 1), 1, 2, 3, 4];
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
  client.requests.forEach(row => check(clientAccounts.some(a => a.userId === row.clientId), "WR-" + row.id + ": client"));
  client.quotations.forEach(row => check(client.requests.some(r => r.id === row.workRequestId), "CQ-" + row.id + ": request"));
  client.projects.forEach(row => {
    const q = client.quotations.find(item => item.id === row.clientQuotationId);
    check(Boolean(q && q.decisionStatus === "Accepted"), "PR-" + row.id + ": accepted quote");
    check(Number.isInteger(row.leaderEngId) && row.leaderEngId > 0, "PR-" + row.id + ": engineer");
  });
  client.inspections.forEach(row => check(row.projectId != null && client.projects.some(p => p.id === row.projectId), "SI-" + row.id + ": project"));
  client.messages.forEach(row => check(clientUsers.includes(row.senderId) && clientUsers.includes(row.recipientId) && Boolean(row.subject?.trim()), "MSG-" + row.id + ": participants"));
  if (engineer) {
    const engineerNames = staff.filter(s => s.role === "Engineer").map(s => s.name);
    const workerNames = staff.filter(s => s.role === "Worker").map(s => s.name);
    const engineerUsers = [...adminUsers];
    engineer.projects.forEach(row => {
      check(admin.projects.some(p => p.id === row.id && p.name === row.name && p.status === row.status && p.engineer === row.engineer), "engineer " + row.id + ": project");
      check(engineerNames.includes(row.engineer), "engineer " + row.id + ": engineer");
    });
    engineer.tasks.forEach(row => {
      check(engineer.projects.some(p => p.id === row.project), "engineer " + row.id + ": task project");
      check(engineerNames.includes(row.supervisor) && workerNames.includes(row.worker), "engineer " + row.id + ": task crew");
    });
    engineer.stocks.forEach(row => check(materials.some(m => m.code === row.code) && engineer.projects.some(p => p.id === row.site), "engineer " + row.site + ": stock"));
    engineer.materialRequests.forEach(row => check(materials.some(m => m.code === row.code) && engineer.projects.some(p => p.id === row.project), "engineer " + row.id + ": material request"));
    engineer.surplusDeclarations.forEach(row => check(materials.some(m => m.code === row.code) && engineer.projects.some(p => p.id === row.project), "engineer " + row.id + ": surplus"));
    engineer.incomingTransfers.forEach(row => {
      const validSite = site => site === warehouse || engineer.projects.some(p => p.id === site);
      check(validSite(row.from) && validSite(row.to) && row.from !== row.to &&
        materials.some(m => m.code === row.code) &&
        engineer.materialRequests.some(r => r.id === row.request && r.project === row.to && r.code === row.code),
        "engineer " + row.id + ": transfer source, destination or request");
    });
    engineer.inspections.forEach(row => check(engineerNames.includes(row.engineer) && (row.projectId == null || engineer.projects.some(p => p.id === row.projectId)), "engineer " + row.id + ": inspection"));
    engineer.progressReports.forEach(row => check(engineerNames.includes(row.author) && engineer.projects.some(p => p.id === row.projectId), "engineer " + row.id + ": progress report"));
    engineer.conversations.forEach(row => check(row.participants.every(name => engineerUsers.includes(name)) && row.messages.every(m => engineerUsers.includes(m.author)), "engineer " + row.id + ": participants"));
    engineer.notifications.forEach(row => {
      try {
        const scoped = engineerView(engineer, row.engineerId);
        check(Boolean(notificationTarget(scoped, row)), "engineer " + row.id + ": scoped notification target");
      } catch {
        check(false, "engineer " + row.id + ": invalid actor or inventory");
      }
    });
  }
  if (worker) {
    const engineerNames = staff.filter(s => s.role === "Engineer").map(s => s.name);
    const workerNames = staff.filter(s => s.role === "Worker").map(s => s.name);
    worker.projects.forEach(row => {
      check(admin.projects.some(p => p.id === row.id && p.name === row.name && p.status === row.status && p.engineer === row.mainEngineer), "worker " + row.id + ": project");
    });
    worker.tasks.forEach(row => {
      check(worker.projects.some(p => p.id === row.project), "worker " + row.id + ": task project");
      check(engineerNames.includes(row.supervisor) && workerNames.includes(row.worker), "worker " + row.id + ": task crew");
    });
    worker.completionRequests.forEach(row => check(validCompletionRequest(worker, row), "worker " + row.id + ": completion request"));
    worker.workUpdates.forEach(row => check(worker.tasks.some(t => t.id === row.taskId && t.worker === row.worker && t.project === row.projectId), "worker " + row.id + ": work update"));
    worker.obstacles.forEach(row => check(worker.tasks.some(t => t.id === row.taskId && t.worker === row.worker && t.project === row.projectId), "worker " + row.id + ": obstacle"));
    worker.conversations.forEach(row => check(workerNames.some(name => validWorkerConversation(worker, row, name)), "worker " + row.id + ": conversation scope or participants"));
    worker.notifications.forEach(row => {
      try {
        const scoped = workerView(worker, row.workerId);
        check(Boolean(workerNotificationTarget(scoped, row)), "worker " + row.id + ": scoped notification target");
      } catch {
        check(false, "worker " + row.id + ": invalid actor");
      }
    });
  }
  return errors;
}
