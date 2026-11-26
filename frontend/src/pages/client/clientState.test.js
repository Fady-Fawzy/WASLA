// These tests cover the client demo rules that must survive repeated actions and profile switches.
import test from "node:test";
import assert from "node:assert/strict";
import { createClientDemo } from "./demoData.js";
import { clientView, updateDemo } from "./clientState.js";

test("request changes stay with their owner and cancellation ends editing", () => {
  const state = createClientDemo();
  const action = { action: "saveRequest", values: { type: "Construction", description: "New annex", location: "New Cairo" } };
  const created = updateDemo(state, "CL-01", action);
  const record = clientView(created, "CL-01").requests[0];
  assert.equal(record.description, "New annex");
  assert.equal(clientView(created, "CL-02").requests.some((r) => r.id === record.id), false);
  assert.equal(clientView(created, "CL-01").notifications[0].recordId, record.id);
  assert.equal(clientView(created, "CL-02").notifications.some((item) => item.recordId === record.id), false);
  assert.throws(() => updateDemo(created, "CL-02", { ...action, id: record.id }));
  const edited = updateDemo(created, "CL-01", { ...action, id: record.id, values: { ...action.values, location: "Giza" } });
  assert.equal(clientView(edited, "CL-01").requests[0].location, "Giza");
  const cancelled = updateDemo(edited, "CL-01", { action: "cancelRequest", id: record.id });
  assert.throws(() => updateDemo(cancelled, "CL-01", { ...action, id: record.id }));
});

test("quotation decisions require eligibility and acceptance leaves project creation with WASLA", () => {
  const state = createClientDemo();
  const accepted = updateDemo(state, "CL-01", { action: "quote", id: "CQ-102", decision: "Accepted" });
  assert.equal(clientView(accepted, "CL-01").quotes.find((q) => q.id === "CQ-102").status, "Accepted");
  assert.deepEqual(accepted.projects, state.projects);
  assert.throws(() => updateDemo(accepted, "CL-01", { action: "quote", id: "CQ-102", decision: "Accepted" }));
  assert.throws(() => updateDemo(state, "CL-01", { action: "quote", id: "CQ-104", decision: "Accepted" }));
});

test("payment submissions require project ownership, positive amounts and proof", () => {
  const state = createClientDemo();
  const values = { projectId: "CP-101", amount: 15000, date: "2026-11-25", reference: "DEMO-7", attachment: "receipt.pdf" };
  const next = updateDemo(state, "CL-01", { action: "payment", values });
  assert.equal(clientView(next, "CL-01").payments[0].status, "Pending");
  assert.throws(() => updateDemo(state, "CL-02", { action: "payment", values }));
  assert.throws(() => updateDemo(state, "CL-01", { action: "payment", values: { ...values, amount: 0 } }));
  assert.throws(() => updateDemo(state, "CL-01", { action: "payment", values: { ...values, attachment: "" } }));
});
