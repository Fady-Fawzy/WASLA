import test from "node:test";
import assert from "node:assert/strict";
import { buildProjectTaskGroups, filterAndSortProjectTasks } from "./tasksModel.js";

const sampleDb = {
  projects: [
    { id: "PR-101", name: "East Cairo Residences", status: "In progress", location: "East Cairo", engineer: "Omar Sami" },
    { id: "PR-102", name: "Delta Logistics Hub", status: "In progress", location: "10th of Ramadan", engineer: "Lina Ali" },
    { id: "PR-104", name: "Northline Site Office", status: "Completed", location: "East Cairo", engineer: "Lina Ali" },
  ],
  tasks: [
    { id: "PT-1", project: "PR-101", name: "Inspect slab", supervisor: "Lina Ali", worker: "Tarek Zaki", status: "In progress", assigned: "2025-01-01", due: "2020-01-01", done: false },
    { id: "PT-2", project: "PR-101", name: "Pour podium", supervisor: "Omar Sami", worker: null, status: "Pending", assigned: null, due: "2099-01-01", done: false },
    { id: "PT-3", project: "PR-102", name: "Loading bay seal", supervisor: "Lina Ali", workers: ["Mona Galal"], status: "Completed", assigned: "2025-02-01", due: "2025-02-10", done: true },
  ],
};

test("groups tasks by project without duplicating project rows and computes counts", () => {
  const { groups, summary } = buildProjectTaskGroups(sampleDb);
  assert.equal(groups.length, 2);

  const pr101 = groups.find((g) => g.site === "PR-101");
  assert.equal(pr101.taskCount, 2);
  assert.equal(pr101.overdueCount, 1);
  assert.equal(pr101.unassignedCount, 1);
  assert.equal(pr101.tasks[0].id, "PT-1"); // overdue surfaced first

  assert.equal(summary.projectsWithTasks, 2);
  assert.equal(summary.emptyProjectsCount, 1);
  assert.equal(summary.overdueTasks, 1);
  assert.equal(summary.unassignedTasks, 1);
  assert.equal(summary.completedTasks, 1);
});

test("filters tasks by overdue, unassigned, and worker/task search", () => {
  const { groups } = buildProjectTaskGroups(sampleDb);

  const overdueOnly = filterAndSortProjectTasks(groups, { filter: "Overdue" });
  assert.deepEqual(overdueOnly.map((g) => g.site), ["PR-101"]);
  assert.deepEqual(overdueOnly[0].tasks.map((t) => t.id), ["PT-1"]);

  const byWorker = filterAndSortProjectTasks(groups, { query: "Mona" });
  assert.deepEqual(byWorker.map((g) => g.site), ["PR-102"]);
  assert.equal(byWorker[0].matchedByTaskOnly, true);
});
