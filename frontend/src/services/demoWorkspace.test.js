// These tests cover local module data, messaging and integration references.
import test from "node:test";
import assert from "node:assert/strict";
import { createDemoWorkspace, executeDemoCommand, procurementView, filterModuleRows, auditDemoReferences, viewEngineerWorkspace, viewWorkerWorkspace } from "./demoWorkspace.js";
import { dateText, profiles } from "../pages/admin/operations.js";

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
  const read = executeDemoCommand("admin", db, profiles.ceo, { action: "readMessage", id });
  assert.equal(read.messages[0].unread, false);
  assert.deepEqual(read.messages[1], db.messages[1]);
  const sent = executeDemoCommand("admin", read, profiles.ceo, { action: "sendMessage", id, text: "Confirmed." });
  assert.equal(sent.messages[0].thread.at(-1).text, "Confirmed.");
  assert.equal(sent.messages[0].thread.at(-1).from, profiles.ceo.name);
  assert.throws(() => executeDemoCommand("admin", db, profiles.finance, { action: "sendMessage", id, text: "No" }));
  assert.throws(() => executeDemoCommand("admin", db, profiles.ceo, { action: "sendMessage", id, text: " " }));
  assert.throws(() => executeDemoCommand("admin", db, profiles.ceo, { action: "readMessage", id: "missing" }));
  assert.equal(db.messages[0].thread.length, 1);
});

test("selection validates offer request and validity and updates only its review", () => {
  const db = createDemoWorkspace("admin");
  const bad = { ...db, supplierOffers: db.supplierOffers.map(o => ({ ...o, requestId: "OTHER" })) };
  assert.throws(() => executeDemoCommand("admin", bad, profiles.ceo, { id: "OFR-036", action: "Select offer", offer: "OF-041" }));
  const expired = { ...db, supplierOffers: db.supplierOffers.map(o => ({ ...o, valid: "2000-01-01" })) };
  assert.throws(() => executeDemoCommand("admin", expired, profiles.ceo, { id: "OFR-036", action: "Select offer", offer: "OF-041" }));
  const next = executeDemoCommand("admin", db, profiles.ceo, { id: "OFR-036", action: "Select offer", offer: "OF-042" });
  assert.equal(procurementView(next).offers.find(o => o.id === "OF-042").status, "Selected");
  assert.equal(next.records.find(r => r.id === "CMP-008").status, "Open");
  const resolved = executeDemoCommand("admin", next, profiles.ceo, { id: "CMP-008", action: "Resolve" });
  assert.equal(resolved.records.find(r => r.id === "CMP-008").status, "Resolved");
  assert.ok(resolved.records.find(r => r.id === "CMP-008").updatedAt);
});

test("both demo workspaces contain valid required references", () => {
  const admin = createDemoWorkspace("admin"), client = createDemoWorkspace("client"), engineer = createDemoWorkspace("engineer"), worker = createDemoWorkspace("worker");
  assert.deepEqual(auditDemoReferences(admin, client, engineer, worker), []);
  const broken = { ...admin, quotations: admin.quotations.map(q => ({ ...q, requestId: "missing" })) };
  assert.ok(auditDemoReferences(broken, client).length > 0);
  for (const project of client.projects) {
    const shared = admin.projects.find(p => p.name === project.title);
    if (!shared) continue;
    assert.equal(project.engineer, shared.engineer);
    assert.equal(project.completion, shared.completion);
    assert.equal(project.status, shared.status);
    assert.equal(client.quotes.find(q => q.id === project.quoteId).amount, shared.budget);
  }
});

test("engineer demo workspace exposes scoped view and routes commands cleanly", () => {
  const state = createDemoWorkspace("engineer");
  const view = viewEngineerWorkspace(state, "ENG-01");
  assert.equal(view.engineer.name, "Omar Sami");
  assert.equal(view.assignedProjects.length, 2);
  const next = executeDemoCommand("engineer", state, "ENG-01", {
    action: "submitProgressReport",
    values: { projectId: "PR-101", date: "2026-11-27", summary: "Slab check", proposedCompletion: 70, crewCount: 3 },
  });
  assert.equal(viewEngineerWorkspace(next, "ENG-01").assignedProjects.find(p => p.id === "PR-101").officialCompletion, 64);
  assert.equal(viewEngineerWorkspace(next, "ENG-01").progressReports[0].proposedCompletion, 70);
});

test("worker demo workspace exposes scoped view and routes completion requests cleanly", () => {
  const state = createDemoWorkspace("worker");
  const view = viewWorkerWorkspace(state, "WRK-01");
  assert.equal(view.worker.name, "Tarek Zaki");
  assert.deepEqual(view.tasks.map((t) => t.id), ["TSK-101", "TSK-102"]);
  const next = executeDemoCommand("worker", state, "WRK-01", {
    action: "submitCompletionRequest",
    id: "TSK-101",
    values: { summary: "Slab ties checked." },
  });
  assert.equal(viewWorkerWorkspace(next, "WRK-01").tasks.find((t) => t.id === "TSK-101").status, "In progress");
  assert.equal(viewWorkerWorkspace(next, "WRK-01").completionRequests[0].status, "Pending review");
});

test("message timestamps format in summary views without producing Invalid Date", () => {
  assert.equal(dateText("2026-11-26T10:00:00Z"), dateText("2026-11-26"));
});
