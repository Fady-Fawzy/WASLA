import test from "node:test";
import assert from "node:assert/strict";
import {
  buildProjectStockGroups,
  filterAndSortProjectStock,
  formatQty,
  stockHealthOf,
} from "./projectStockModel.js";

const sampleDb = {
  projects: [
    { id: "PR-101", numericId: 101, name: "East Cairo Residences", status: "In progress", location: "East Cairo", engineer: "Omar Sami", client: "Northline" },
    { id: "PR-102", numericId: 102, name: "Delta Logistics Hub", status: "In progress", location: "10th of Ramadan", engineer: "Lina Ali", client: "Delta" },
    { id: "PR-103", numericId: 103, name: "Palm Court Villa", status: "On hold", location: "Sheikh Zayed", engineer: "Omar Sami", client: "Rana Adel" },
    { id: "PR-104", numericId: 104, name: "Northline Site Office", status: "Completed", location: "East Cairo", engineer: "Lina Ali", client: "Northline" },
  ],
  materials: [
    { code: "ST-016", name: "Reinforcing steel · 16 mm", unit: "t" },
    { code: "CM-042", name: "Portland cement", unit: "bags" },
    { code: "CB-008", name: "Copper wiring", unit: "m" },
  ],
  stocks: [
    { site: "Central warehouse", warehouseId: 1, code: "ST-016", availableQuantity: 45 },
    { site: "PR-101", projectId: 101, code: "ST-016", allocated: 36, consumed: 14 },
    { site: "PR-102", projectId: 102, code: "ST-016", allocated: 22, consumed: 22 },
    { site: "PR-101", projectId: 101, code: "CM-042", allocated: 280, consumed: 150 },
    { site: "PR-103", projectId: 103, code: "CM-042", allocated: 100, consumed: 85 },
  ],
};

test("groups flat project stock rows without duplicating projects and excludes warehouse stock", () => {
  const { groups, summary } = buildProjectStockGroups(sampleDb);
  assert.equal(groups.length, 3);
  assert.deepEqual(groups.map((g) => g.site).sort(), ["PR-101", "PR-102", "PR-103"]);

  const pr101 = groups.find((g) => g.site === "PR-101");
  assert.equal(pr101.name, "East Cairo Residences");
  assert.equal(pr101.materialCount, 2);
  assert.deepEqual(pr101.items.map((i) => i.code), ["CM-042", "ST-016"]);

  assert.equal(summary.stockedProjects, 3);
  assert.equal(summary.totalProjects, 4);
  assert.equal(summary.emptyProjectsCount, 1);
  assert.equal(summary.totalMaterialLines, 4);
  assert.equal(summary.depletedLines, 1);
  assert.equal(summary.lowLines, 1);
  assert.equal(summary.attentionLines, 2);
});

test("optionally includes projects with no allocated stock", () => {
  const { groups } = buildProjectStockGroups(sampleDb, { includeEmptyProjects: true });
  assert.equal(groups.length, 4);
  const pr104 = groups.find((g) => g.site === "PR-104");
  assert.equal(pr104.hasStock, false);
  assert.equal(pr104.materialCount, 0);
});

test("classifies stock health accurately and orders depleted before low before healthy", () => {
  assert.equal(stockHealthOf(22, 0), "Depleted");
  assert.equal(stockHealthOf(100, 15), "Low");
  assert.equal(stockHealthOf(100, 20), "Low");
  assert.equal(stockHealthOf(100, 21), "Healthy");

  const dbMulti = {
    ...sampleDb,
    stocks: [
      { site: "PR-101", projectId: 101, code: "ST-016", allocated: 100, consumed: 10 }, // Healthy
      { site: "PR-101", projectId: 101, code: "CM-042", allocated: 100, consumed: 85 }, // Low
      { site: "PR-101", projectId: 101, code: "CB-008", allocated: 50, consumed: 50 },  // Depleted
    ],
  };
  const { groups } = buildProjectStockGroups(dbMulti);
  assert.deepEqual(
    groups[0].items.map((i) => i.health),
    ["Depleted", "Low", "Healthy"],
  );
});

test("preserves stock rows whose project is missing from db.projects", () => {
  const dbOrphan = {
    projects: [],
    materials: sampleDb.materials,
    stocks: [{ site: "PR-999", projectId: 999, code: "ST-016", allocated: 10, consumed: 4 }],
  };
  const { groups } = buildProjectStockGroups(dbOrphan);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].site, "PR-999");
  assert.equal(groups[0].name, "PR-999");
  assert.equal(groups[0].hasProjectRecord, false);
});

test("filters by material query, status, and stock health and sorts accurately", () => {
  const { groups } = buildProjectStockGroups(sampleDb);

  // Searching by material name matches only projects carrying that material
  const byMaterial = filterAndSortProjectStock(groups, { query: "cement" });
  assert.deepEqual(byMaterial.map((g) => g.site), ["PR-101", "PR-103"]);
  assert.deepEqual(byMaterial[0].matchedMaterialCodes, ["CM-042"]);
  assert.equal(byMaterial[0].matchedByMaterialOnly, true);

  // Filtering by Low or depleted
  const lowOrDepleted = filterAndSortProjectStock(groups, { health: "Low or depleted", sort: "Lowest remaining %" });
  assert.deepEqual(lowOrDepleted.map((g) => g.site), ["PR-102", "PR-103"]);

  // Sorting by most materials
  const byCount = filterAndSortProjectStock(groups, { sort: "Most materials" });
  assert.equal(byCount[0].site, "PR-101");
});

test("formats stock quantities cleanly with optional units", () => {
  assert.equal(formatQty(150, "bags"), "150 bags");
  assert.equal(formatQty(12.5, "t"), "12.5 t");
  assert.equal(formatQty(0), "0");
});
