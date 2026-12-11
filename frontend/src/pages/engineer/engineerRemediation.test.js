// These tests verify unsupported Engineer features reject honestly and inspections stay in the engineer's scope.
import test from "node:test";
import assert from "node:assert/strict";
import { createEngineerDemo } from "./demoData.js";
import { engineerPolicy, engineerView, updateEngineerDemo } from "./engineerState.js";

const OMAR = 3;
const LINA = 4;

test("unsupported Engineer commands (surplus, progress report logs, reschedule proposals) reject explicitly", () => {
  const state = createEngineerDemo();
  assert.throws(() => updateEngineerDemo(state, OMAR, { action: "declareSurplus", values: { projectId: 101, materialCode: "ST-016", qty: 1 } }), /not supported/);
  assert.throws(() => updateEngineerDemo(state, OMAR, { action: "submitProgressReport", values: { projectId: 101, proposedCompletion: 70 } }), /do not exist/);
  assert.throws(() => updateEngineerDemo(state, OMAR, { action: "requestInspectionReschedule", id: 14, values: { requestedDate: "2026-12-10" } }), /unsupported/);
});

test("the conducting engineer can complete a visit booked before any project exists", () => {
  const booked = { id: 30, projectId: null, condEngineerId: OMAR, status: "Scheduled" };
  assert.equal(engineerPolicy.canCompleteInspection(booked, OMAR, undefined), true);
  assert.equal(engineerPolicy.canCompleteInspection(booked, LINA, undefined), false);
  assert.equal(engineerPolicy.canCompleteInspection({ ...booked, status: "Requested" }, OMAR, undefined), false);
  assert.equal(engineerPolicy.canCompleteInspection({ ...booked, status: "Completed" }, OMAR, undefined), false);
  // A linked project still has to be active.
  const linked = { ...booked, projectId: 101 };
  assert.equal(engineerPolicy.canCompleteInspection(linked, OMAR, { id: 101, status: "On hold" }), false);
  assert.equal(engineerPolicy.canCompleteInspection(linked, OMAR, { id: 101, status: "In progress" }), true);
});

test("SiteInspection enforces cost >= 0 and assigned engineer scope", () => {
  const state = createEngineerDemo();
  assert.throws(() => updateEngineerDemo(state, LINA, { action: "completeInspection", id: 14, values: { estimatedCost: 5000 } }), /unavailable/);
  assert.throws(() => updateEngineerDemo(state, OMAR, { action: "completeInspection", id: 14, values: { estimatedCost: -10 } }), /0 or greater/);

  const completed = updateEngineerDemo(state, OMAR, { action: "completeInspection", id: 14, values: { notes: "All slab bars cleared.", estimatedCost: 4800 } });
  const si14 = engineerView(completed, OMAR).inspections.find((i) => i.id === 14);
  assert.equal(si14.status, "Completed");
  assert.equal(si14.estimatedCost, 4800);
  assert.equal(si14.projectId, 101);
});

test("direct message sending enforces required Msubject and official Project completion updates cleanly", () => {
  const state = createEngineerDemo();
  assert.throws(() => updateEngineerDemo(state, OMAR, { action: "message", id: "THREAD-1", values: { subject: " ", text: "Hello" } }), /subject is required/);

  const sent = updateEngineerDemo(state, OMAR, { action: "message", id: "THREAD-1", values: { subject: "Podium rebar", text: "Pour ready." } });
  assert.equal(engineerView(sent, OMAR).conversations.find((c) => c.counterpartyId === 1).messages.at(-1).subject, "Podium rebar");

  const updatedProj = updateEngineerDemo(sent, OMAR, { action: "updateProjectCompletion", id: 101, values: { completionPercent: 72 } });
  assert.equal(engineerView(updatedProj, OMAR).assignedProjects.find((p) => p.id === 101).completionPercent, 72);
});
