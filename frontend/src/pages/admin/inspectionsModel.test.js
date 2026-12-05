import test from "node:test";
import assert from "node:assert/strict";
import {
  buildProjectInspectionGroups,
  filterAndSortProjectInspections,
} from "./inspectionsModel.js";

const sampleDb = {
  projects: [
    { id: "PR-101", name: "East Cairo Residences", status: "In progress", location: "East Cairo", engineer: "Omar Sami" },
    { id: "PR-102", name: "Delta Logistics Hub", status: "In progress", location: "10th of Ramadan", engineer: "Lina Ali" },
    { id: "PR-103", name: "Palm Court Villa", status: "On hold", location: "Sheikh Zayed", engineer: "Omar Sami" },
  ],
  inspections: [
    { id: "SI-1", project: "PR-101", description: "Podium structural check", workRequestId: "WR-10", engineer: "Omar Sami", date: "2026-12-10", estimatedCost: 4500, status: "Scheduled" },
    { id: "SI-2", project: "PR-101", description: "Foundation audit", workRequests: ["WR-08", "WR-09"], engineer: "Lina Ali", date: "2026-11-01", estimatedCost: 3000, status: "Completed" },
    { id: "SI-3", project: "PR-102", description: "Loading bay check", workRequestId: "WR-12", engineer: "Lina Ali", date: "2026-12-08", estimatedCost: 3800, status: "Scheduled" },
  ],
};

test("groups inspections by project without duplicate project rows and sums estimated costs", () => {
  const { groups, summary } = buildProjectInspectionGroups(sampleDb);
  assert.equal(groups.length, 2);

  const pr101 = groups.find((g) => g.site === "PR-101");
  assert.equal(pr101.inspectionCount, 2);
  assert.equal(pr101.scheduledCount, 1);
  assert.equal(pr101.totalEstimatedCost, 7500);
  // Scheduled surfaces first
  assert.equal(pr101.inspections[0].id, "SI-1");

  assert.equal(summary.projectsWithInspections, 2);
  assert.equal(summary.emptyProjectsCount, 1);
  assert.equal(summary.totalInspections, 3);
  assert.equal(summary.scheduledCount, 2);
  assert.equal(summary.totalEstimatedCost, 11300);
});

test("filters and sorts project inspections by work request, status, and schedule", () => {
  const { groups } = buildProjectInspectionGroups(sampleDb);

  const byWr = filterAndSortProjectInspections(groups, { query: "WR-09" });
  assert.deepEqual(byWr.map((g) => g.site), ["PR-101"]);
  assert.equal(byWr[0].matchedByChildOnly, true);

  const bySchedule = filterAndSortProjectInspections(groups, { sort: "Next scheduled date" });
  assert.deepEqual(bySchedule.map((g) => g.site), ["PR-102", "PR-101"]);
});
