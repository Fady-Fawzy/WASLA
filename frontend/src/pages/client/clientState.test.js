// These tests enforce schema-aligned Client permissions, work request bounds and quotation rules.
import test from "node:test";
import assert from "node:assert/strict";
import { clientAccounts, createClientDemo } from "./demoData.js";
import { clientView, updateDemo } from "./clientState.js";

const NORTHLINE = clientAccounts[0].userId; // 5
const DELTA = clientAccounts[1].userId; // 6

test("client state keeps work request creation, edits and cancellation scoped to the owning client", () => {
  const state = createClientDemo();
  const created = updateDemo(state, NORTHLINE, {
    action: "saveRequest",
    values: { title: "West gate house", description: "Build a guard room.", siteAddress: "Giza" },
  });
  const newReq = clientView(created, NORTHLINE).requests[0];
  assert.equal(newReq.status, "Pending");
  assert.equal(newReq.editable, true);

  assert.throws(() => updateDemo(created, DELTA, { action: "cancelRequest", id: newReq.id }));
  const edited = updateDemo(created, NORTHLINE, {
    action: "saveRequest",
    id: newReq.id,
    values: { title: "North gate renovation", description: "Updated guard room.", siteAddress: "6th of October" },
  });
  assert.equal(clientView(edited, NORTHLINE).requests[0].title, "North gate renovation");

  const cancelled = updateDemo(edited, NORTHLINE, { action: "cancelRequest", id: newReq.id });
  assert.equal(clientView(cancelled, NORTHLINE).requests[0].status, "Cancelled");
  assert.throws(() => updateDemo(cancelled, NORTHLINE, {
    action: "saveRequest",
    id: newReq.id,
    values: { title: "Too late", description: "Edit after cancel", siteAddress: "Cairo" },
  }));
});

test("accepting a quotation disables competing quotations for the same request without creating a project", () => {
  const state = createClientDemo();
  const projectsBefore = clientView(state, NORTHLINE).projects.length;

  const rejected = updateDemo(state, NORTHLINE, { action: "quote", id: 5, decision: "Rejected" });
  const acceptedAfterReject = updateDemo(rejected, NORTHLINE, { action: "quote", id: 6, decision: "Accepted" });
  assert.equal(clientView(acceptedAfterReject, NORTHLINE).quotations.find((q) => q.id === 6).decisionStatus, "Accepted");
  assert.equal(clientView(acceptedAfterReject, NORTHLINE).projects.length, projectsBefore);

  const accepted = updateDemo(state, NORTHLINE, { action: "quote", id: 5, decision: "Accepted" });
  const sibling = clientView(accepted, NORTHLINE).quotations.find((q) => q.id === 6);
  assert.equal(sibling.decisionStatus, "Pending");
  assert.equal(sibling.canRespond, false);
  assert.throws(() => updateDemo(accepted, NORTHLINE, { action: "quote", id: 6, decision: "Accepted" }));
  assert.throws(() => updateDemo(accepted, NORTHLINE, { action: "quote", id: 6, decision: "Rejected" }));
  assert.throws(() => updateDemo(state, NORTHLINE, { action: "quote", id: 5, decision: "Changes requested", note: "Lower price" }));
});

test("a client records Pending payments only for their own projects", () => {
  const state = createClientDemo();
  const own = clientView(state, NORTHLINE).projects[0];
  const other = clientView(state, DELTA).projects.find((p) => p.id !== own.id);
  const payment = { payRef: "PAY-DEMO-1", amount: "2500", date: "2026-01-15", projectId: String(own.id), validationLink: "" };
  const paid = updateDemo(state, NORTHLINE, { action: "payment", values: payment });
  assert.deepEqual(
    clientView(paid, NORTHLINE).payments.map((p) => [p.payRef, p.status, p.amount, p.projectId, p.adminId]),
    [["PAY-DEMO-1", "Pending", 2500, own.id, null]],
  );
  assert.deepEqual(clientView(paid, DELTA).payments, []);
  assert.throws(() => updateDemo(paid, NORTHLINE, { action: "payment", values: payment }), /already exists/);
  assert.throws(() => updateDemo(state, NORTHLINE, { action: "payment", values: { ...payment, projectId: "" } }), /Choose the project/);
  if (other) assert.throws(() => updateDemo(state, NORTHLINE, { action: "payment", values: { ...payment, projectId: String(other.id) } }), /no project/);
});

test("pre-project inspection creation and invalid message subject reject explicitly", () => {
  const state = createClientDemo();
  assert.throws(() => updateDemo(state, NORTHLINE, { action: "inspection", values: { desiredDate: "2026-12-10" } }), /existing projects only/);
  assert.throws(() => updateDemo(state, NORTHLINE, { action: "confirmInspection", id: 14 }), /existing projects only/);

  assert.throws(
    () => updateDemo(state, NORTHLINE, { action: "message", id: "THREAD-3", values: { subject: " ", text: "Hello" } }),
    /subject is required/,
  );
  const messaged = updateDemo(state, NORTHLINE, {
    action: "message",
    id: "THREAD-3",
    values: { subject: "Slab check follow-up", text: "Thanks for the update." },
  });
  const thread = clientView(messaged, NORTHLINE).conversations.find((t) => t.counterpartyId === 3);
  assert.equal(thread.messages.at(-1).subject, "Slab check follow-up");

  const cmp = updateDemo(state, NORTHLINE, { action: "complaint", values: { subject: "Access delay", body: "Gate locked." } });
  assert.equal(clientView(cmp, NORTHLINE).complaints[0].status, "Open");
});

test("ISS-08: quotation expiry uses explicit local ISO calendar date boundary", () => {
  const state = createClientDemo();
  const quote5 = state.quotations.find((q) => q.id === 5);
  assert.ok(quote5);
  const validDay = quote5.validUntilDate;
  const viewOnValidDay = clientView(state, NORTHLINE, validDay);
  assert.equal(viewOnValidDay.quotations.find((q) => q.id === 5).canRespond, true);

  const viewAfterExpiry = clientView(state, NORTHLINE, "2099-01-01");
  assert.equal(viewAfterExpiry.quotations.find((q) => q.id === 5).canRespond, false);
});
