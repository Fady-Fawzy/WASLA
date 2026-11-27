// These tests enforce Worker task scope, completion request approval rules and read-only safeguards.
import test from "node:test";
import assert from "node:assert/strict";
import { projects as adminProjects, staff as adminStaff, tasks as adminTasks } from "../admin/demoData.js";
import { createDemoWorkspace } from "../../services/demoWorkspace.js";
import { createWorkerDemo, workers } from "./demoData.js";
import { updateWorkerDemo, workerPolicy, workerView } from "./workerState.js";
import * as workerState from "./workerState.js";
import * as config from "../../services/demoConfig.js";
import { demoStaffId, demoTaskId } from "../../services/demoIdentities.js";
import { auditDemoReferences } from "../../services/demoWorkspace.js";

const TAREK = workers.find((w) => w.name === "Tarek Zaki").id;
const MONA = workers.find((w) => w.name === "Mona Galal").id;

const run = (state, actor, action, values = {}, id) => updateWorkerDemo(state, actor, { action, values, id });

function assertUnchanged(state, fn) {
  const before = structuredClone(state);
  assert.throws(fn);
  assert.deepEqual(state, before);
}

test("workers see only their assigned tasks, supervisors and empty initial updates/obstacles", () => {
  const state = createWorkerDemo();
  assert.deepEqual(state.workUpdates, []);
  assert.deepEqual(state.obstacles, []);
  assert.deepEqual(state.completionRequests, []);

  const tarek = workerView(state, TAREK);
  const mona = workerView(state, MONA);

  assert.deepEqual(tarek.tasks.map((t) => t.id), ["TSK-101", "TSK-102"]);
  assert.deepEqual(mona.tasks.map((t) => t.id), ["TSK-103", "TSK-104", "TSK-105"]);
  assert.deepEqual(tarek.conversations.map((c) => c.contact), ["Omar Sami", "Lina Ali"]);
  assert.deepEqual(mona.conversations.map((c) => c.contact), ["Lina Ali", "Omar Sami"]);

  // Verify no invented instructions or personal contact info
  assert.equal("instructions" in tarek.tasks[0], false);
  assert.equal("email" in tarek.worker, false);
  assert.equal("phone" in mona.worker, false);
});

const submitInspection = (state = createWorkerDemo(), task = "TSK-101", actor = TAREK) =>
  run(state, actor, "submitCompletionRequest", { summary: "Ready for inspection." }, task);
const review = (state, actor, action = "approveCompletionRequest", reason = "") =>
  workerState.reviewWorkerCompletion(state, actor, { action, id: state.completionRequests[0].id, values: { reason } });

test("assigned supervisor and project main engineer can approve atomically; unrelated engineers and workers cannot", () => {
  for (const engineer of ["ENG-01", "ENG-02"]) {
    const pending = submitInspection();
    const before = structuredClone(pending);
    const approved = review(pending, engineer);
    assert.equal(approved.completionRequests[0].status, "Approved");
    assert.equal(approved.completionRequests[0].reviewerId, engineer);
    assert.ok(Number.isFinite(Date.parse(approved.completionRequests[0].reviewedDate)));
    assert.equal(approved.tasks[0].status, "Completed");
    assert.equal(approved.tasks[0].done, true);
    assert.deepEqual(pending, before);
    assertUnchanged(approved, () => review(approved, engineer));
  }
  const pending = submitInspection(createWorkerDemo(), "TSK-102");
  for (const actor of ["ENG-02", TAREK, MONA, "ENG-invalid", { id: "ENG-01", role: "Engineer" }]) {
    assertUnchanged(pending, () => review(pending, actor));
    assertUnchanged(pending, () => review(pending, actor, "rejectCompletionRequest", "Reason"));
  }
});

test("real rejection requires trimmed reason, preserves history and supports resubmission followed by approval", () => {
  const pending = submitInspection();
  for (const reason of ["", "   \n\t", null, {}]) {
    assertUnchanged(pending, () => review(pending, "ENG-02", "rejectCompletionRequest", reason));
  }
  const rejected = review(pending, "ENG-02", "rejectCompletionRequest", "  Add spacer chairs.  ");
  assert.equal(rejected.completionRequests[0].rejectionReason, "Add spacer chairs.");
  assert.equal(rejected.tasks[0].status, "In progress");
  assertUnchanged(rejected, () => review(rejected, "ENG-01"));
  const resubmitted = submitInspection(rejected);
  assert.equal(resubmitted.completionRequests.length, 2);
  assert.deepEqual(resubmitted.completionRequests[1], rejected.completionRequests[0]);
  assert.equal(resubmitted.tasks[0].status, "In progress");
  assertUnchanged(resubmitted, () => submitInspection(resubmitted));
  const approved = review(resubmitted, "ENG-01");
  assert.equal(approved.tasks[0].status, "Completed");
  assert.equal(approved.completionRequests[1].status, "Rejected");
  assertUnchanged(approved, () => submitInspection(approved));
});

test("corrupt review history and restricted projects cannot bypass submission or reviewer guards", () => {
  const pending = submitInspection();
  for (const change of [
    { status: "Rejected", rejectionReason: "  ", reviewedBy: "Lina Ali", reviewerId: "ENG-02", reviewedDate: new Date().toISOString() },
    { worker: "Mona Galal" }, { projectId: "PR-102" }, { supervisor: "Omar Sami" },
  ]) {
    const corrupt = { ...pending, completionRequests: [{ ...pending.completionRequests[0], ...change }] };
    assertUnchanged(corrupt, () => submitInspection(corrupt));
    assertUnchanged(corrupt, () => review(corrupt, "ENG-01"));
  }
  for (const status of ["On hold", "Completed"]) {
    const blocked = { ...pending, projects: pending.projects.map(p => p.id === "PR-101" ? { ...p, status } : p) };
    assertUnchanged(blocked, () => review(blocked, "ENG-01"));
  }
});

test("worker views detach nested references without freezing source records", () => {
  const state = createWorkerDemo();
  const view = workerView(state, TAREK);
  assert.equal(Object.isFrozen(state.tasks[0]), false);
  assert.equal(Object.isFrozen(state.conversations[0].unreadBy), false);
  assert.equal(Object.isFrozen(view.tasks[0]), true);
  assert.equal(Object.isFrozen(view.conversations[0].messages[0]), true);
  state.tasks[0].notes = "Source remains mutable";
  state.conversations[0].unreadBy["Tarek Zaki"] = false;
  assert.notEqual(view.tasks[0].notes, state.tasks[0].notes);
  assert.equal(view.conversations[0].unreadBy["Tarek Zaki"], true);
});

test("preferences copy only intended booleans and reject objects and non-booleans", () => {
  const values = { home: false, activity: true, extra: { nested: true } };
  const saved = run(createWorkerDemo(), TAREK, "preferences", values);
  values.home = true;
  values.extra.nested = false;
  assert.deepEqual(saved.preferences[TAREK], { home: false, activity: true });
  for (const bad of [{ home: {} }, { activity: "false" }, { home: null }]) {
    assertUnchanged(saved, () => run(saved, TAREK, "preferences", bad));
  }
});

test("only detached supported image File/Blob attachments are stored for local previews", () => {
  for (const attachment of [{ name: "fake.png", type: "image/png" }, "fake.png", new Blob(["text"], { type: "text/plain" }), new Blob(["svg"], { type: "image/svg+xml" })]) {
    assertUnchanged(createWorkerDemo(), () => run(createWorkerDemo(), TAREK, "submitWorkUpdate", { taskId: "TSK-101", date: "2026-11-27", summary: "Work", attachment }));
    assert.throws(() => run(createWorkerDemo(), TAREK, "reportObstacle", { taskId: "TSK-101", date: "2026-11-27", category: "Safety", severity: "High", description: "Blocked", attachment }));
  }
  for (const attachment of [new File(["image"], "site.png", { type: "image/png" }), new Blob(["image"], { type: "image/jpeg" })]) {
    const saved = run(createWorkerDemo(), TAREK, "submitWorkUpdate", { taskId: "TSK-101", date: "2026-11-27", summary: "Work", attachment });
    attachment.extra = { changed: true };
    assert.notEqual(saved.workUpdates[0].attachment, attachment);
    assert.equal(saved.workUpdates[0].attachment.extra, undefined);
    assert.equal(saved.workUpdates[0].attachment.type, attachment.type);
    const view = workerView(saved, TAREK);
    assert.equal(Object.isFrozen(view.workUpdates[0].attachment), true);
    assert.equal(Object.isFrozen(saved.workUpdates[0].attachment), false);
  }
});

test("corrupted conversation relationships never appear in reads or accept direct mutations", () => {
  const mutations = [
    t => { t.taskId = "TSK-103"; t.projectId = "PR-102"; },
    t => { t.projectId = "PR-102"; },
    t => { t.messages[0].author = "Mona Galal"; },
    t => { t.participants.push("Mona Galal"); },
    t => { t.participants = ["Tarek Zaki", "Lina Ali"]; t.messages[0].author = "Lina Ali"; },
  ];
  for (const mutate of mutations) {
    const state = createWorkerDemo();
    mutate(state.conversations[0]);
    assert.equal(workerView(state, TAREK).conversations.some(t => t.id === "WRK-CM-1"), false);
    for (const action of ["message", "readConversation"]) {
      assertUnchanged(state, () => run(state, TAREK, action, { text: "Bypass" }, "WRK-CM-1"));
    }
    assert.equal(workerView(state, TAREK).notifications.some(n => n.recordId === "WRK-CM-1"), false);
  }
});

test("stable Worker and task IDs survive reordered source arrays and preserve all ownership references", () => {
  const reordered = createWorkerDemo({ staff: [...adminStaff].reverse(), tasks: [...adminTasks].reverse(), projects: [...adminProjects].reverse() });
  const original = createWorkerDemo();
  assert.equal(reordered.tasks[0].id, "TSK-105");
  for (const task of original.tasks) assert.deepEqual(reordered.tasks.find(t => t.id === task.id), task);
  assert.deepEqual(workerView(reordered, TAREK).tasks.map(t => t.id).sort(), ["TSK-101", "TSK-102"]);
  assert.deepEqual(workerView(reordered, MONA).tasks.map(t => t.id).sort(), ["TSK-103", "TSK-104", "TSK-105"]);
  assert.deepEqual(workerView(reordered, TAREK).conversations, workerView(original, TAREK).conversations);
  assert.deepEqual([...adminStaff].reverse().map(demoStaffId).sort(), adminStaff.map(demoStaffId).sort());
  assert.deepEqual([...adminTasks].reverse().map(demoTaskId).sort(), adminTasks.map(demoTaskId).sort());
  assert.deepEqual(auditDemoReferences(createDemoWorkspace("admin"), createDemoWorkspace("client"), createDemoWorkspace("engineer"), reordered), []);
});

test("reference audit rejects corrupt conversation ownership and invalid review history", () => {
  const admin = createDemoWorkspace("admin"), client = createDemoWorkspace("client");
  const state = createWorkerDemo();
  state.conversations[0].messages[0].author = "Mona Galal";
  assert.ok(auditDemoReferences(admin, client, null, state).some(error => error.includes("conversation scope")));
  const corrupt = submitInspection();
  Object.assign(corrupt.completionRequests[0], { status: "Rejected", rejectionReason: "   ", reviewedBy: "Tarek Zaki" });
  assert.ok(auditDemoReferences(admin, client, null, corrupt).some(error => error.includes("completion request")));
  const rejected = review(submitInspection(), "ENG-02", "rejectCompletionRequest", "Needs bracing.");
  const approved = review(submitInspection(rejected), "ENG-01");
  assert.deepEqual(auditDemoReferences(admin, client, null, approved), []);
});

test("full foreign-task matrix and obstacle notification ownership remain enforced", () => {
  const state = createWorkerDemo();
  for (const actor of [TAREK, MONA]) {
    const name = workers.find(worker => worker.id === actor).name;
    for (const task of state.tasks.filter(task => task.worker !== name)) {
      for (const action of ["startTask", "submitCompletionRequest", "submitWorkUpdate", "reportObstacle"]) {
        assertUnchanged(state, () => run(state, actor, action, { taskId: task.id, summary: "Bypass", date: "2026-11-27", category: "Safety", severity: "Normal", description: "Bypass" }, task.id));
      }
    }
  }
  const obstacle = run(state, TAREK, "reportObstacle", { taskId: "TSK-101", date: "2026-11-27", category: "Safety", severity: "High", description: "Blocked" });
  assert.equal(obstacle.notifications[0].workerId, TAREK);
  assert.equal(workerView(obstacle, MONA).notifications.some(notice => notice.recordId === obstacle.obstacles[0].id), false);
  assert.equal(workerView(obstacle, TAREK).obstacles[0].supervisor, "Lina Ali");
});

test("production cannot enable Worker demo identities through flags, supplied IDs or claimed account statuses", () => {
  for (const VITE_DEMO_WORKER_SWITCHER of [undefined, "true", "false"]) {
    for (const status of ["Active", "Inactive", "Pending"]) {
      assert.equal(config.workerDemoEnabled({ PROD: true, DEV: false, VITE_DEMO_WORKER_SWITCHER, workerId: TAREK, status }), false);
      assert.equal(config.workerDemoEnabled({ PROD: true, DEV: false, VITE_DEMO_WORKER_SWITCHER, workerId: MONA, status }), false);
    }
  }
  assert.equal(config.workerDemoEnabled({ DEV: true, PROD: false }), true);
  assert.equal(config.workerDemoEnabled({ DEV: true, PROD: false, VITE_DEMO_WORKER_SWITCHER: "false" }), false);
  assert.equal(config.workerDemoEnabled({}), false);
});

test("Mona available=false does not disable TSK-103 while TSK-104 (On hold) and TSK-105 (Completed) remain read-only", () => {
  const state = createWorkerDemo();
  const mona = workerView(state, MONA);
  assert.equal(mona.worker.available, false);

  // TSK-103 is operational despite available=false
  const afterUpdate = run(state, MONA, "submitWorkUpdate", {
    taskId: "TSK-103",
    date: "2026-11-27",
    summary: "Aligned loading bay wall trim.",
    progressNote: "50% of west bay trim done.",
  });
  assert.equal(workerView(afterUpdate, MONA).workUpdates.length, 1);

  const afterObstacle = run(afterUpdate, MONA, "reportObstacle", {
    taskId: "TSK-103",
    date: "2026-11-27",
    category: "Material shortage",
    severity: "High",
    description: "Need corner bead trim delivered.",
  });
  assert.equal(workerView(afterObstacle, MONA).obstacles.length, 1);
  assert.equal(workerView(afterObstacle, MONA).workUpdates.length, 1);

  // TSK-104 (PR-103 On hold) and TSK-105 (PR-104 Completed) reject all mutations
  for (const blockedTask of ["TSK-104", "TSK-105"]) {
    assertUnchanged(state, () => run(state, MONA, "startTask", {}, blockedTask));
    assertUnchanged(state, () => run(state, MONA, "submitCompletionRequest", { summary: "Done" }, blockedTask));
    assertUnchanged(state, () => run(state, MONA, "submitWorkUpdate", { taskId: blockedTask, date: "2026-11-27", summary: "Blocked" }));
    assertUnchanged(state, () =>
      run(state, MONA, "reportObstacle", { taskId: blockedTask, date: "2026-11-27", category: "Safety", severity: "Normal", description: "Blocked" }),
    );
  }
});

test("completion requests stay Pending review without mutating official status and support rejection re-submission", () => {
  let state = createWorkerDemo();
  // TSK-101 official status is In progress; Submit for Inspection creates Pending review request without closing task
  state = run(state, TAREK, "submitCompletionRequest", { summary: "Slab rebar ties inspected and cleaned." }, "TSK-101");
  const view1 = workerView(state, TAREK);
  assert.equal(view1.tasks.find((t) => t.id === "TSK-101").status, "In progress");
  assert.equal(view1.completionRequests[0].status, "Pending review");

  // Duplicate pending completion request is rejected
  assertUnchanged(state, () => run(state, TAREK, "submitCompletionRequest", { summary: "Duplicate" }, "TSK-101"));

  // Simulate rejected review from supervisor/backend: task stays In progress, worker can resubmit
  const rejectedState = review(state, "ENG-02", "rejectCompletionRequest", "Add extra spacer chairs on east grid.");
  const resubmitted = run(rejectedState, TAREK, "submitCompletionRequest", { summary: "Spacer chairs added on east grid." }, "TSK-101");
  assert.equal(workerView(resubmitted, TAREK).completionRequests.filter((r) => r.taskId === "TSK-101").length, 2);
  assert.equal(workerView(resubmitted, TAREK).tasks.find((t) => t.id === "TSK-101").status, "In progress");

  // Pending task can start -> In progress, and cannot jump backward or directly to Completed
  const pendingSeed = {
    ...createWorkerDemo(),
    tasks: createWorkerDemo().tasks.map((t) => (t.id === "TSK-102" ? { ...t, status: "Pending", done: false } : t)),
  };
  assertUnchanged(pendingSeed, () => run(pendingSeed, TAREK, "submitCompletionRequest", { summary: "Too early" }, "TSK-102"));
  const started = run(pendingSeed, TAREK, "startTask", {}, "TSK-102");
  assert.equal(workerView(started, TAREK).tasks.find((t) => t.id === "TSK-102").status, "In progress");
  assertUnchanged(started, () => run(started, TAREK, "startTask", {}, "TSK-102"));
});

test("direct state-function bypasses, unauthorized actions and invalid inputs reject without mutation", () => {
  const state = createWorkerDemo();
  // Cross-worker task, conversation and notification access
  assertUnchanged(state, () => run(state, TAREK, "submitCompletionRequest", { summary: "Bypass" }, "TSK-103"));
  assertUnchanged(state, () => run(state, TAREK, "submitWorkUpdate", { taskId: "TSK-103", date: "2026-11-27", summary: "Bypass" }));
  assertUnchanged(state, () => run(state, MONA, "submitWorkUpdate", { taskId: "TSK-101", date: "2026-11-27", summary: "Bypass" }));
  assertUnchanged(state, () => run(state, TAREK, "message", { text: "Bypass" }, "WRK-CM-3"));
  assertUnchanged(state, () => run(state, TAREK, "readConversation", {}, "WRK-CM-3"));
  assertUnchanged(state, () => run(state, TAREK, "notification", {}, "WN-103"));

  // Disallowed direct status/approval/admin actions
  for (const illegalAction of ["updateTaskStatus", "completeTask", "approveCompletionRequest", "rejectCompletionRequest", "createTask", "logConsumption"]) {
    assertUnchanged(state, () => run(state, TAREK, illegalAction, { status: "Completed" }, "TSK-101"));
  }

  // Invalid dates, categories, severities and empty messages
  assertUnchanged(state, () => run(state, TAREK, "submitWorkUpdate", { taskId: "TSK-101", date: "2026-02-30", summary: "Bad date" }));
  assertUnchanged(state, () =>
    run(state, TAREK, "reportObstacle", { taskId: "TSK-101", date: "2026-11-27", category: "Invalid", severity: "Normal", description: "X" }),
  );
  assertUnchanged(state, () =>
    run(state, TAREK, "reportObstacle", { taskId: "TSK-101", date: "2026-11-27", category: "Safety", severity: "Critical", description: "X" }),
  );
  assertUnchanged(state, () => run(state, TAREK, "message", { text: "   " }, "WRK-CM-1"));
});

test("frozen worker views and isolated commands never mutate shared Admin, Client or Engineer data", () => {
  const adminBefore = structuredClone(createDemoWorkspace("admin"));
  const clientBefore = structuredClone(createDemoWorkspace("client"));
  const engineerBefore = structuredClone(createDemoWorkspace("engineer"));
  const staffBefore = structuredClone(adminStaff);
  const projectsBefore = structuredClone(adminProjects);
  const tasksBefore = structuredClone(adminTasks);

  let state = createWorkerDemo();
  state = run(state, TAREK, "submitWorkUpdate", { taskId: "TSK-101", date: "2026-11-27", summary: "Placed chairs." });
  state = run(state, TAREK, "message", { text: "Ready for check." }, "WRK-CM-1");

  const view = workerView(state, TAREK);
  for (const mutate of [
    () => (view.worker.name = "Changed"),
    () => (view.tasks[0].status = "Completed"),
    () => (view.workUpdates[0].summary = "Tampered"),
    () => (view.conversations[0].unreadBy["Tarek Zaki"] = true),
  ]) {
    assert.throws(mutate, TypeError);
  }

  assert.equal(workerPolicy.isTaskOperational(view.tasks[0], view.projectContexts["PR-101"], "Tarek Zaki"), true);
  assert.deepEqual(createDemoWorkspace("admin"), adminBefore);
  assert.deepEqual(createDemoWorkspace("client"), clientBefore);
  assert.deepEqual(createDemoWorkspace("engineer"), engineerBefore);
  assert.deepEqual(adminStaff, staffBefore);
  assert.deepEqual(adminProjects, projectsBefore);
  assert.deepEqual(adminTasks, tasksBefore);
});
