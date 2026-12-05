import test from "node:test";
import assert from "node:assert/strict";
import {
  buildEngineerSiteStockGroups,
  filterEngineerSiteStockGroups,
} from "./engineerSiteStockModel.js";

test("groups engineer site stocks by project without duplicates and orders active projects first", () => {
  const groups = buildEngineerSiteStockGroups({
    assignedProjects: [
      { id: 101, name: "East Cairo Residences", status: "In progress", location: "East Cairo" },
      { id: 103, name: "Palm Court Villa", status: "On hold", location: "Sheikh Zayed" },
    ],
    materials: [
      { code: "ST-016", name: "Reinforcing steel · 16 mm", unitOfMeasure: "t" },
      { code: "CM-042", name: "Portland cement", unitOfMeasure: "bags" },
    ],
    stocks: [
      { projectId: 103, materialCode: "CM-042", allocatedQuantity: 100, consumedQuantity: 90, remainingQuantity: 10 },
      { projectId: 101, materialCode: "ST-016", allocatedQuantity: 36, consumedQuantity: 14, remainingQuantity: 22 },
      { projectId: 101, materialCode: "CM-042", allocatedQuantity: 200, consumedQuantity: 200, remainingQuantity: 0 },
    ],
  });

  assert.equal(groups.length, 2);
  assert.equal(groups[0].projectId, 101);
  assert.equal(groups[0].active, true);
  assert.equal(groups[0].materialCount, 2);
  assert.equal(groups[0].depletedCount, 1);
  // Depleted material ordered first inside project
  assert.equal(groups[0].items[0].code, "CM-042");

  assert.equal(groups[1].projectId, 103);
  assert.equal(groups[1].active, false);
  assert.equal(groups[1].lowCount, 1);
});

test("filters engineer site stock groups by material search and health", () => {
  const groups = buildEngineerSiteStockGroups({
    assignedProjects: [
      { id: 101, name: "East Cairo Residences", status: "In progress" },
      { id: 102, name: "Delta Logistics Hub", status: "In progress" },
    ],
    materials: [
      { code: "ST-016", name: "Reinforcing steel", unitOfMeasure: "t" },
      { code: "CM-042", name: "Portland cement", unitOfMeasure: "bags" },
    ],
    stocks: [
      { projectId: 101, materialCode: "ST-016", allocatedQuantity: 40, consumedQuantity: 10, remainingQuantity: 30 },
      { projectId: 102, materialCode: "CM-042", allocatedQuantity: 100, consumedQuantity: 90, remainingQuantity: 10 },
    ],
  });

  const byMat = filterEngineerSiteStockGroups(groups, { query: "cement" });
  assert.deepEqual(byMat.map((g) => g.projectId), [102]);
  assert.equal(byMat[0].matchedByMaterialOnly, true);

  const attention = filterEngineerSiteStockGroups(groups, { health: "Low or depleted" });
  assert.deepEqual(attention.map((g) => g.projectId), [102]);
});
