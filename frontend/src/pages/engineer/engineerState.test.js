// These tests verify Main Engineer vs Task Supervisor scope, single Worker.Task_ID assignment and stock limits.
import test from "node:test";
import assert from "node:assert/strict";
import { createEngineerDemo } from "./demoData.js";
import { engineerPolicy, engineerView, updateEngineerDemo } from "./engineerState.js";

const OMAR = 3; // Leads PR-101 (In progress) and PR-103 (On hold)
const LINA = 4; // Leads PR-102 (In progress) and PR-104 (Completed); supervises PT-101 in PR-101

test("Main Engineer vs Task Supervisor scopes stay strictly separated", () => {
  const state = createEngineerDemo();
  const omar = engineerView(state, OMAR);
  const lina = engineerView(state, LINA);

  assert.deepEqual(omar.assignedProjects.map((p) => p.id), [101, 103]);
  assert.deepEqual(lina.assignedProjects.map((p) => p.id), [102, 104]);

  const linaTask101 = lina.tasks.find((t) => t.id === 101);
  assert.equal(linaTask101.scopeRole, "Task supervisor");
  assert.ok(lina.taskContextProjects[101]);

  // Supervisor Lina can update PT-101 status, but cannot create tasks or reassign workers on PR-101.
  const updated = updateEngineerDemo(state, LINA, { action: "updateTask", id: 101, values: { taskStatus: "Completed" } });
  assert.equal(engineerView(updated, LINA).tasks.find((t) => t.id === 101).status, "Completed");
  assert.throws(() => updateEngineerDemo(state, LINA, { action: "createTask", values: { projectId: 101, name: "Extra", deadlineDate: "2026-12-10" } }), /Main Engineer/);
  assert.throws(() => updateEngineerDemo(state, LINA, { action: "assignWorkerTask", values: { workerUserId: 13, taskId: 101 } }), /Main Engineer/);
  assert.throws(() => updateEngineerDemo(state, LINA, { action: "logConsumption", values: { projectId: 101, materialCode: "ST-016", delta: 1 } }), /Main Engineer/);
});

test("On hold and Completed projects stay visible but enforce read-only locks", () => {
  const state = createEngineerDemo();
  const omar = engineerView(state, OMAR);
  const onHold = omar.assignedProjects.find((p) => p.id === 103);
  assert.equal(onHold.status, "On hold");
  assert.equal(engineerPolicy.isProjectActive(onHold), false);

  assert.throws(() => updateEngineerDemo(state, OMAR, { action: "updateTask", id: 104, values: { taskStatus: "Completed" } }), /read-only|scope/);
  assert.throws(() => updateEngineerDemo(state, OMAR, { action: "logConsumption", values: { projectId: 103, materialCode: "CM-042", delta: 2 } }), /On hold/);
  assert.throws(() => updateEngineerDemo(state, OMAR, { action: "updateProjectCompletion", id: 103, values: { completionPercent: 90 } }), /On hold/);
  assert.throws(() => updateEngineerDemo(state, LINA, { action: "updateProjectCompletion", id: 104, values: { completionPercent: 95 } }), /Completed/);
});

test("Workers enforce single nullable Task_ID and ProjectStock enforces Allocated - Consumed bounds", () => {
  const state = createEngineerDemo();

  // Busy worker 11 cannot be assigned to another task before release.
  assert.throws(() => updateEngineerDemo(state, OMAR, { action: "assignWorkerTask", values: { workerUserId: 11, taskId: 102 } }), /available/);

  // Available worker 13 (Karim Nabil) can be assigned to PT-102, flipping availability to false.
  const assigned = updateEngineerDemo(state, OMAR, { action: "assignWorkerTask", values: { workerUserId: 13, taskId: 102 } });
  assert.equal(engineerView(assigned, OMAR).crew.find((w) => w.userId === 13).taskId, 102);

  // Logging consumption supports decimals without exceeding Allocated_Quantity.
  const consumed = updateEngineerDemo(assigned, OMAR, { action: "logConsumption", values: { projectId: 101, materialCode: "ST-016", delta: 2.5 } });
  const stock = engineerView(consumed, OMAR).stocks.find((s) => s.projectId === 101 && s.materialCode === "ST-016");
  assert.equal(stock.consumedQuantity, 16.5);
  assert.equal(stock.remainingQuantity, 19.5);
  assert.throws(() => updateEngineerDemo(consumed, OMAR, { action: "logConsumption", values: { projectId: 101, materialCode: "ST-016", delta: 50 } }), /exceed allocated/);

  // Multi-line PMR requires neededByDate >= date and unique codes.
  const pmr = updateEngineerDemo(consumed, OMAR, {
    action: "submitMaterialRequest",
    values: { projectId: 101, priority: "Urgent", date: "2026-11-27", neededByDate: "2026-12-01", items: [{ materialCode: "CM-042", quantity: 40 }] },
  });
  assert.equal(engineerView(pmr, OMAR).materialRequests[0].priority, "Urgent");
});
