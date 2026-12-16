// These tests cover local module data, messaging and integration references.
import test from "node:test";
import assert from "node:assert/strict";
import { createDemoWorkspace, executeDemoCommand, procurementView, filterModuleRows, auditDemoReferences, viewEngineerWorkspace, viewSupplierWorkspace, viewWorkerWorkspace } from "./demoWorkspace.js";
import { adminAccess, dateText, profiles } from "../pages/admin/operations.js";

test("procurement keeps company requests and supplier offers linked and independently searchable", () => {
  const db = createDemoWorkspace("admin");
  const { requests, offers } = procurementView(db);
  assert.equal(requests[0].id, "CMR-036");
  assert.equal(offers.length, 2);
  assert.ok(offers.every(row => row.requestId === requests[0].id));
  assert.equal(filterModuleRows(offers, { query: "nile", fields: ["supplier"] })[0].supplier, "Nile Metals");
  assert.equal(filterModuleRows(offers, { status: "Selected" }).length, 0);
  assert.equal(filterModuleRows(offers, { sort: "Price: low first" })[0].supplier, "Nile Metals");
});

test("messages mark only the selected thread read and send only for its recipient", () => {
  const db = createDemoWorkspace("admin"), id = db.messages[0].id;
  const read = executeDemoCommand("admin", db, profiles.super, { action: "readMessage", id });
  assert.equal(read.messages[0].unread, false);
  assert.deepEqual(read.messages[1], db.messages[1]);
  const sent = executeDemoCommand("admin", read, profiles.super, { action: "sendMessage", id, text: "Confirmed." });
  assert.equal(sent.messages[0].thread.at(-1).text, "Confirmed.");
  assert.equal(sent.messages[0].thread.at(-1).from, profiles.super.name);
  assert.throws(() => executeDemoCommand("admin", db, { name: "Untyped", ...adminAccess(null) }, { action: "sendMessage", id, text: "No" }));
  assert.throws(() => executeDemoCommand("admin", db, profiles.super, { action: "sendMessage", id, text: " " }));
  assert.throws(() => executeDemoCommand("admin", db, profiles.super, { action: "readMessage", id: "missing" }));
  assert.equal(db.messages[0].thread.length, 1);
});

test("selection validates offer request and validity and updates only its review", () => {
  const db = createDemoWorkspace("admin");
  const bad = { ...db, supplierOffers: db.supplierOffers.map(o => ({ ...o, requestId: "OTHER" })) };
  assert.throws(() => executeDemoCommand("admin", bad, profiles.super, { id: "OFR-036", action: "Select offer", offer: "OF-041" }));
  const expired = { ...db, supplierOffers: db.supplierOffers.map(o => ({ ...o, valid: "2000-01-01" })) };
  assert.throws(() => executeDemoCommand("admin", expired, profiles.super, { id: "OFR-036", action: "Select offer", offer: "OF-041" }));
  const next = executeDemoCommand("admin", db, profiles.super, { id: "OFR-036", action: "Select offer", offer: "OF-042" });
  assert.equal(procurementView(next).offers.find(o => o.id === "OF-042").status, "Selected");
  // Like the server, choosing one offer rejects the request's other open offers.
  assert.equal(next.supplierOffers.find(o => o.id === "OF-041").status, "Rejected");
  assert.equal(next.records.find(r => r.id === "CMP-008").status, "Open");
  const resolved = executeDemoCommand("admin", next, profiles.super, { id: "CMP-008", action: "Resolve" });
  assert.equal(resolved.records.find(r => r.id === "CMP-008").status, "Resolved");
  assert.ok(resolved.records.find(r => r.id === "CMP-008").updatedAt);
});

test("all role demo workspaces contain valid required references", () => {
  const admin = createDemoWorkspace("admin"), client = createDemoWorkspace("client"), engineer = createDemoWorkspace("engineer"), worker = createDemoWorkspace("worker"), supplier = createDemoWorkspace("supplier");
  assert.deepEqual(auditDemoReferences(admin, client, engineer, worker, supplier), []);
  const broken = { ...admin, quotations: admin.quotations.map(q => ({ ...q, requestId: "missing" })) };
  assert.ok(auditDemoReferences(broken, client).length > 0);
  for (const project of client.projects) {
    const shared = admin.projects.find(p => p.name === project.name);
    if (!shared) continue;
    assert.equal(project.completionPercent, shared.completion);
    assert.equal(project.status, shared.status);
    assert.equal(client.quotations.find(q => q.id === project.clientQuotationId).proposedTotalAmount, shared.budget);
  }
});

test("supplier demo workspace exposes CMR target unit pricing and validates multi-line offers", () => {
  const state = createDemoWorkspace("supplier");
  const view = viewSupplierWorkspace(state, 8);
  assert.equal(view.supplier.name, "Atlas Steel");
  assert.equal(view.companyRequests[0].items[0].qty, undefined);
  const next = executeDemoCommand("supplier", state, 8, {
    action: "submitOffer",
    values: { companyMaterialRequestId: 37, validityDays: 10, items: [{ materialCode: "CM-042", qty: 50, unitPrice: 242 }] },
  });
  assert.equal(viewSupplierWorkspace(next, 8).offers.length, view.offers.length + 1);
});

test("engineer demo workspace exposes scoped view and routes commands cleanly", () => {
  const state = createDemoWorkspace("engineer");
  const view = viewEngineerWorkspace(state, 3);
  assert.equal(view.engineer.name, "Omar Sami");
  assert.equal(view.assignedProjects.length, 2);
  const next = executeDemoCommand("engineer", state, 3, {
    action: "updateProjectCompletion",
    id: 101,
    values: { completionPercent: 70 },
  });
  assert.equal(viewEngineerWorkspace(next, 3).assignedProjects.find(p => p.id === 101).completionPercent, 70);
});

test("worker demo workspace exposes single-task scope and validates supervisor messages cleanly", () => {
  const state = createDemoWorkspace("worker");
  const view = viewWorkerWorkspace(state, 11);
  assert.equal(view.worker.name, "Tarek Zaki");
  assert.equal(view.assignedTask.id, 101);
  assert.equal(view.tasks.length, 1);
  const next = executeDemoCommand("worker", state, 11, {
    action: "message",
    values: { recipientId: 4, subject: "Rebar ties check", text: "Bays B2-B4 ready." },
  });
  assert.ok(viewWorkerWorkspace(next, 11).conversations.some(c => c.counterpartyId === 4 && c.title === "Rebar ties check"));
});

test("message timestamps format in summary views without producing Invalid Date", () => {
  assert.equal(dateText("2026-11-26T10:00:00Z"), dateText("2026-11-26"));
});
