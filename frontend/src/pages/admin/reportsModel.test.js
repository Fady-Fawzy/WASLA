import test from "node:test";
import assert from "node:assert/strict";
import { DETAILED_REPORTS, directionLabels, formatValue, groupReportRows, STATISTIC_REPORTS, statisticTopics } from "./reportsModel.js";

const figures = { records: 1, minimum: 1, average: 1, maximum: 1, total: 1 };

test("the Super Admin's reports include at least eight managerial and three detailed ones", () => {
  assert.ok(Object.keys(STATISTIC_REPORTS).length >= 8);
  assert.ok(Object.keys(DETAILED_REPORTS).length >= 3);
});

test("statistics are filed under their topics, and a topic with no report is left out", () => {
  const topics = statisticTopics([
    { key: "projectBudgets", overall: figures, groups: [] },
    { key: "clientPayments", overall: null, groups: [] },
    { key: "projectCompletion", overall: figures, groups: [] },
    { key: "somethingNewer", overall: figures, groups: [] },
  ]);
  assert.deepEqual(topics.map((t) => [t.name, t.reports.map((r) => r.title)]), [
    ["Projects", ["Project budgets", "Project completion"]],
    ["Finance", ["Client payments"]],
  ]);
});

test("rows are grouped by name, sorted inside each group, and summed per group", () => {
  const rows = [
    { projectName: "B", status: "On hold", budget: 5, tasks: 1 },
    { projectName: "C", status: "In progress", budget: 10, tasks: 2 },
    { projectName: "A", status: "In progress", budget: 30, tasks: 3 },
  ];
  const groups = groupReportRows(DETAILED_REPORTS.projects, rows, { groupBy: "status", sortBy: "budget", descending: true });
  assert.deepEqual(groups.map((g) => [g.name, g.rows.map((r) => r.projectName)]), [["In progress", ["A", "C"]], ["On hold", ["B"]]]);
  assert.equal(groups[0].sums.find((s) => s.label === "Budget").value, "EGP 40");
  assert.equal(groups[0].sums.find((s) => s.label === "Tasks").value, "5");
});

test("missing values stay last in both directions", () => {
  const rows = [{ supplierName: "None", averageOffer: null }, { supplierName: "Low", averageOffer: 1 }, { supplierName: "High", averageOffer: 9 }];
  const order = (descending) =>
    groupReportRows(DETAILED_REPORTS.suppliers, rows, { groupBy: "accountStatus", sortBy: "averageOffer", descending })[0].rows.map((r) => r.supplierName);
  assert.deepEqual(order(true), ["High", "Low", "None"]);
  assert.deepEqual(order(false), ["Low", "High", "None"]);
});

test("values read in their own unit, and a missing one as a dash", () => {
  assert.equal(formatValue(1, "days"), "1 day");
  assert.equal(formatValue(12.5, "percent"), "12.5%");
  assert.equal(formatValue(null, "percent"), "—");
  assert.equal(directionLabels("date").desc, "Latest first");
});
