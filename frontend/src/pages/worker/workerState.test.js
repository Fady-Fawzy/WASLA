// These tests enforce schema-aligned 0..1 Worker task scope, supervisor messaging and read-only rules.
import test from "node:test";
import assert from "node:assert/strict";
import { workerDemoEnabled } from "../../services/demoConfig.js";
import { createWorkerDemo, staffDirectory, workerAccounts } from "./demoData.js";
import { updateWorkerDemo, workerPolicy, workerView } from "./workerState.js";

const TAREK = 11;
const MONA = 12;
const KARIM = 13;

test("workers hold strictly 0..1 assigned task matching Worker.Task_ID", () => {
  const state = createWorkerDemo();
  const tarek = workerView(state, TAREK);
  const mona = workerView(state, MONA);
  const karim = workerView(state, KARIM);

  assert.equal(tarek.assignedTask.id, 101);
  assert.equal(tarek.tasks.length, 1);
  assert.equal(mona.assignedTask.id, 103);
  assert.equal(mona.tasks.length, 1);
  assert.equal(karim.assignedTask, null);
  assert.equal(karim.tasks.length, 0);
  assert.equal("years" in tarek.worker, false);
});

test("Mona availability=false does not block her assigned active task while On hold and Completed stay read-only", () => {
  const state = createWorkerDemo();
  const mona = workerView(state, MONA);
  assert.equal(mona.worker.availability, false);
  assert.equal(workerPolicy.isTaskOperational(mona.assignedTask, mona.projectContext, mona.worker), true);

  const onHoldState = {
    ...state,
    workers: state.workers.map((w) => (w.userId === KARIM ? { ...w, taskId: 104, availability: false } : w)),
  };
  const onHoldView = workerView(onHoldState, KARIM);
  assert.equal(workerPolicy.isTaskOperational(onHoldView.assignedTask, onHoldView.projectContext, onHoldView.worker), false);

  const completedState = {
    ...state,
    workers: state.workers.map((w) => (w.userId === KARIM ? { ...w, taskId: 105, availability: false } : w)),
  };
  const completedView = workerView(completedState, KARIM);
  assert.equal(completedView.isReadOnly, true);
});

test("workers cannot change task status or submit fake logs", () => {
  const state = createWorkerDemo();
  // Tasks are In progress or Completed only, so there is nothing for a worker to start.
  assert.throws(() => updateWorkerDemo(state, TAREK, { action: "startTask", id: 101 }), /unavailable for worker accounts/);
  assert.throws(() => updateWorkerDemo(state, TAREK, { action: "completeTask", id: 101 }), /Supervisor|Main Engineer/);
  for (const unsupported of ["submitWorkUpdate", "reportObstacle", "submitCompletionRequest"]) {
    assert.throws(() => updateWorkerDemo(state, TAREK, { action: unsupported, id: 101, values: {} }), /approved schema/);
  }
});

test("worker messaging requires Msubject and restricts recipients to assigned supervisor or main engineer", () => {
  const state = createWorkerDemo();
  assert.throws(
    () => updateWorkerDemo(state, TAREK, { action: "message", values: { recipientId: 4, subject: " ", text: "Hello" } }),
    /subject/i,
  );
  // Tarek (PT-101 on PR-101) can message Lina (4) and Omar (3); Mona (PT-103 on PR-102) has only Lina (4).
  assert.throws(
    () => updateWorkerDemo(state, MONA, { action: "message", values: { recipientId: 3, subject: "Re: task", text: "Hello" } }),
    /Task Supervisor/,
  );
  const sent = updateWorkerDemo(state, TAREK, {
    action: "message",
    values: { recipientId: 3, subject: "Slab pour check", text: "Bracing bolts inspected." },
  });
  const view = workerView(sent, TAREK);
  assert.ok(view.conversations.some((c) => c.counterpartyId === 3 && c.title === "Slab pour check"));
  assert.equal(Object.isFrozen(view.assignedTask), true);
  assert.equal(staffDirectory.length >= 2 && workerAccounts.length >= 3, true);
});

test("workerDemoEnabled strictly fails closed in production", () => {
  assert.equal(workerDemoEnabled({ DEV: true, PROD: false }), true);
  assert.equal(workerDemoEnabled({ DEV: false, PROD: true, VITE_DEMO_WORKER_SWITCHER: "true" }), false);
  assert.equal(workerDemoEnabled({ DEV: true, PROD: false, VITE_DEMO_WORKER_SWITCHER: "false" }), false);
});

test("preview: a worker reports on their own task and files complaints", () => {
  const state = createWorkerDemo();
  const sent = updateWorkerDemo(state, TAREK, { action: "reportTask", values: { taskId: 101, kind: "problem", details: "The scaffold is unsafe." } });
  const fresh = sent.messages.slice(state.messages.length);
  assert.ok(fresh.length >= 1);
  assert.ok(fresh.every((m) => m.senderId === TAREK && /Task problem/.test(m.subject)));
  assert.ok(workerView(sent, TAREK).conversations.some((t) => t.messages.some((m) => !m.receive && /Task problem/.test(m.subject))));
  // Someone else's task, a missing task, a blank report and an unknown kind are all refused.
  assert.throws(() => updateWorkerDemo(state, TAREK, { action: "reportTask", values: { taskId: 103, kind: "completed", details: "Done" } }), /current task/);
  assert.throws(() => updateWorkerDemo(state, KARIM, { action: "reportTask", values: { taskId: 101, kind: "completed", details: "Done" } }), /current task/);
  assert.throws(() => updateWorkerDemo(state, TAREK, { action: "reportTask", values: { taskId: 101, kind: "completed", details: "  " } }), /Describe/);
  assert.throws(() => updateWorkerDemo(state, TAREK, { action: "reportTask", values: { taskId: 101, kind: "oops", details: "x" } }), /done or there is a problem/);

  const filed = updateWorkerDemo(state, KARIM, { action: "complaint", values: { subject: "Late pay", body: "Pay was late." } });
  assert.equal(workerView(filed, KARIM).complaints.length, 1);
  assert.equal(workerView(filed, TAREK).complaints.length, 0);
});
