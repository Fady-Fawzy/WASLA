// These tests verify Engineer permissions, progress approval separation, stock rules and data isolation.
import test from "node:test";
import assert from "node:assert/strict";
import { projects as adminProjects, staff as adminStaff, tasks as adminTasks } from "../admin/demoData.js";
import { createDemoWorkspace } from "../../services/demoWorkspace.js";
import { createEngineerDemo, engineers } from "./demoData.js";
import { engineerPolicy, engineerView, updateEngineerDemo } from "./engineerState.js";

const OMAR = engineers.find((e) => e.name === "Omar Sami").id;
const LINA = engineers.find((e) => e.name === "Lina Ali").id;

test("PR-103 On hold and PR-104 Completed stay visible in assigned projects but remain read-only and inactive", () => {
  const state = createEngineerDemo();
  const omar = engineerView(state, OMAR);
  const lina = engineerView(state, LINA);

  assert.deepEqual(
    omar.assignedProjects.map((p) => p.id),
    ["PR-101", "PR-103"],
  );
  assert.equal(omar.assignedProjects.filter(engineerPolicy.isProjectActive).length, 1);
  assert.equal(omar.assignedProjects.find((p) => p.id === "PR-103").status, "On hold");

  assert.deepEqual(
    lina.assignedProjects.map((p) => p.id),
    ["PR-102", "PR-104"],
  );
  assert.equal(lina.assignedProjects.filter(engineerPolicy.isProjectActive).length, 1);

  assert.throws(() => updateEngineerDemo(state, OMAR, { action: "createTask", values: { project: "PR-103", name: "Test", worker: "Mona Galal", due: "2026-12-10" } }));
  assert.throws(() => updateEngineerDemo(state, OMAR, { action: "updateTask", id: "TSK-104", values: { status: "Completed" } }));
  assert.throws(() => updateEngineerDemo(state, OMAR, { action: "logConsumption", values: { project: "PR-103", code: "CM-042", qty: 5 } }));
  assert.throws(() => updateEngineerDemo(state, OMAR, { action: "submitMaterialRequest", values: { project: "PR-103", code: "CM-042", qty: 10, neededBy: "2026-12-10", reason: "Resuming" } }));
  assert.throws(() => updateEngineerDemo(state, OMAR, { action: "declareSurplus", values: { project: "PR-103", code: "CM-042", qty: 5 } }));
  assert.throws(() => updateEngineerDemo(state, OMAR, { action: "submitProgressReport", values: { projectId: "PR-103", date: "2026-11-27", summary: "Hold check", proposedCompletion: 85, crewCount: 0 } }));

  assert.throws(() => updateEngineerDemo(state, LINA, { action: "createTask", values: { project: "PR-104", name: "Extra", worker: "Mona Galal", due: "2026-12-10" } }));
  assert.throws(() => updateEngineerDemo(state, LINA, { action: "submitProgressReport", values: { projectId: "PR-104", date: "2026-11-27", summary: "Late note", proposedCompletion: 100, crewCount: 0 } }));
});

test("submitting a progress report records proposedCompletion for review without changing officialCompletion", () => {
  const state = createEngineerDemo();
  const next = updateEngineerDemo(state, OMAR, {
    action: "submitProgressReport",
    values: { projectId: "PR-101", date: "2026-11-27", summary: "Podium rebar checked.", proposedCompletion: 72, crewCount: 4, notes: "Awaiting pour" },
  });
  const omar = engineerView(next, OMAR);
  const pr101 = omar.assignedProjects.find((p) => p.id === "PR-101");
  const latestReport = omar.progressReports[0];

  assert.equal(pr101.officialCompletion, 64);
  assert.equal(latestReport.proposedCompletion, 72);
  assert.equal(latestReport.status, "Pending review");
  assert.equal(latestReport.isDemoSample, false);
  assert.throws(() =>
    updateEngineerDemo(state, OMAR, {
      action: "submitProgressReport",
      values: { projectId: "PR-101", date: "2026-11-27", summary: "Invalid pct", proposedCompletion: 120, crewCount: 2 },
    }),
  );
});

test("Task Supervisor scope strictly isolates Lina on PR-101 and keeps Omar out of PR-102/PR-104", () => {
  const state = createEngineerDemo();
  const lina = engineerView(state, LINA);

  assert.equal(lina.assignedProjects.some((p) => p.id === "PR-101"), false);
  assert.equal(lina.stocks.some((s) => s.site === "PR-101"), false);
  assert.equal(lina.materialRequests.some((r) => r.project === "PR-101"), false);
  assert.equal(lina.progressReports.some((r) => r.projectId === "PR-101"), false);
  assert.equal(lina.taskContextProjects["PR-101"].mainEngineer, "Omar Sami");

  const tsk101 = lina.tasks.find((t) => t.id === "TSK-101");
  assert.equal(tsk101.scopeRole, "Task supervisor");

  // Lina can update status and notes on her assigned task TSK-101
  const updatedTaskState = updateEngineerDemo(state, LINA, {
    action: "updateTask",
    id: "TSK-101",
    values: { status: "Completed", notes: "Slab reinforcement verified." },
  });
  const updatedTask = engineerView(updatedTaskState, LINA).tasks.find((t) => t.id === "TSK-101");
  assert.equal(updatedTask.status, "Completed");
  assert.equal(updatedTask.notes, "Slab reinforcement verified.");

  // Lina cannot reassign worker or perform project-wide actions on PR-101
  assert.throws(() => updateEngineerDemo(state, LINA, { action: "updateTask", id: "TSK-101", values: { status: "In progress", worker: "Mona Galal" } }));
  assert.throws(() => updateEngineerDemo(state, LINA, { action: "createTask", values: { project: "PR-101", name: "Unauthorized", worker: "Tarek Zaki", due: "2026-12-01" } }));
  assert.throws(() => updateEngineerDemo(state, LINA, { action: "logConsumption", values: { project: "PR-101", code: "ST-016", qty: 1 } }));
  assert.throws(() => updateEngineerDemo(state, LINA, { action: "submitMaterialRequest", values: { project: "PR-101", code: "ST-016", qty: 2, neededBy: "2026-12-05", reason: "Need steel" } }));
  assert.throws(() => updateEngineerDemo(state, LINA, { action: "declareSurplus", values: { project: "PR-101", code: "ST-016", qty: 1 } }));
  assert.throws(() => updateEngineerDemo(state, LINA, { action: "submitProgressReport", values: { projectId: "PR-101", date: "2026-11-27", summary: "Unauthorized", proposedCompletion: 70, crewCount: 1 } }));

  // Omar cannot access Lina's projects or inspections
  assert.throws(() => updateEngineerDemo(state, OMAR, { action: "submitInspectionReport", id: "SI-017", values: { result: "Suitable", summary: "No access" } }));
  assert.throws(() => updateEngineerDemo(state, OMAR, { action: "createTask", values: { project: "PR-102", name: "No access", worker: "Mona Galal", due: "2026-12-05" } }));
});

test("stock consumption validates available balances and pending requests do not mutate confirmed stock", () => {
  const state = createEngineerDemo();
  // PR-101 ST-016: allocated 28, consumed 22, reserved 0 => available 6
  const consumed = updateEngineerDemo(state, OMAR, {
    action: "logConsumption",
    values: { project: "PR-101", code: "ST-016", qty: 4 },
  });
  const pr101Stock = engineerView(consumed, OMAR).stocks.find((s) => s.site === "PR-101" && s.code === "ST-016");
  assert.equal(pr101Stock.consumed, 26);
  assert.throws(() => updateEngineerDemo(consumed, OMAR, { action: "logConsumption", values: { project: "PR-101", code: "ST-016", qty: 3 } }));
  assert.throws(() => updateEngineerDemo(consumed, OMAR, { action: "logConsumption", values: { project: "PR-101", code: "ST-016", qty: 0 } }));

  const requested = updateEngineerDemo(consumed, OMAR, {
    action: "submitMaterialRequest",
    values: { project: "PR-101", code: "ST-016", qty: 10, neededBy: "2026-12-08", reason: "Next slab phase" },
  });
  const newReq = engineerView(requested, OMAR).materialRequests[0];
  assert.equal(newReq.status, "Pending review");
  assert.equal(newReq.fulfilled, 0);
  assert.deepEqual(
    engineerView(requested, OMAR).stocks.find((s) => s.site === "PR-101" && s.code === "ST-016"),
    pr101Stock,
  );

  // PR-102 ST-016: allocated 33, consumed 12, reserved 0 => available 21, surplus 8 => max undeclared = 13
  const surplusState = updateEngineerDemo(state, LINA, {
    action: "declareSurplus",
    values: { project: "PR-102", code: "ST-016", qty: 5 },
  });
  assert.equal(engineerView(surplusState, LINA).surplusDeclarations[0].status, "Pending review");
  assert.equal(engineerView(surplusState, LINA).stocks.find((s) => s.site === "PR-102" && s.code === "ST-016").surplus, 8);
  assert.throws(() => updateEngineerDemo(state, LINA, { action: "declareSurplus", values: { project: "PR-102", code: "ST-016", qty: 14 } }));
});

test("inspections, messages and shared admin/client source immutability hold across mutations", () => {
  const adminBefore = structuredClone(createDemoWorkspace("admin"));
  const clientBefore = structuredClone(createDemoWorkspace("client"));
  const staffBefore = structuredClone(adminStaff);
  const projectsBefore = structuredClone(adminProjects);
  const tasksBefore = structuredClone(adminTasks);

  let state = createEngineerDemo();
  state = updateEngineerDemo(state, OMAR, {
    action: "requestInspectionReschedule",
    id: "SI-014",
    values: { requestedDate: "2026-12-12" },
  });
  const rescheduled = engineerView(state, OMAR).inspections.find((i) => i.id === "SI-014");
  assert.equal(rescheduled.requestedDate, "2026-12-12");
  assert.equal(rescheduled.status, "Scheduled");

  state = updateEngineerDemo(state, OMAR, {
    action: "submitInspectionReport",
    id: "SI-014",
    values: { result: "Suitable", summary: "Rebar spacing verified." },
  });
  assert.equal(engineerView(state, OMAR).inspections.find((i) => i.id === "SI-014").status, "Completed");
  assert.throws(() => updateEngineerDemo(state, OMAR, { action: "submitInspectionReport", id: "SI-014", values: { result: "Hold", summary: "Retry" } }));

  state = updateEngineerDemo(state, OMAR, { action: "message", id: "MSG-018", values: { text: "Steel check ready." } });
  assert.equal(engineerView(state, OMAR).conversations.find((c) => c.id === "MSG-018").messages.at(-1).text, "Steel check ready.");
  assert.throws(() => updateEngineerDemo(state, LINA, { action: "message", id: "MSG-018", values: { text: "Blocked" } }));

  assert.deepEqual(createDemoWorkspace("admin"), adminBefore);
  assert.deepEqual(createDemoWorkspace("client"), clientBefore);
  assert.deepEqual(adminStaff, staffBefore);
  assert.deepEqual(adminProjects, projectsBefore);
  assert.deepEqual(adminTasks, tasksBefore);
});
