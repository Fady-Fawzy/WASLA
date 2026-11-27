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
  assert.throws(
    () => updateWorkerDemo(onHoldState, KARIM, { action: "startTask", id: 104 }),
    /active project/,
  );

  const completedState = {
    ...state,
    workers: state.workers.map((w) => (w.userId === KARIM ? { ...w, taskId: 105, availability: false } : w)),
  };
  const completedView = workerView(completedState, KARIM);
  assert.equal(completedView.isReadOnly, true);
  assert.throws(
    () => updateWorkerDemo(completedState, KARIM, { action: "startTask", id: 105 }),
    /active project/,
  );
});

test("worker can start Pending task on In progress project but cannot mark Completed or submit fake logs", () => {
  const base = createWorkerDemo();
  const assignedPending = {
    ...base,
    workers: base.workers.map((w) => (w.userId === KARIM ? { ...w, taskId: 102, availability: false, assignmentDate: "2026-11-20" } : w)),
  };
  const started = updateWorkerDemo(assignedPending, KARIM, { action: "startTask", id: 102 });
  assert.equal(workerView(started, KARIM).assignedTask.taskStatus, "In progress");

  assert.throws(() => updateWorkerDemo(started, TAREK, { action: "completeTask", id: 101 }), /Supervisor|Main Engineer/);
  for (const unsupported of ["submitWorkUpdate", "reportObstacle", "submitCompletionRequest"]) {
    assert.throws(() => updateWorkerDemo(started, TAREK, { action: unsupported, id: 101, values: {} }), /approved schema/);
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
