import test from "node:test";
import assert from "node:assert/strict";
import { buildWarehouseGroups, filterAndSortWarehouses, warehouseStockStatus } from "./warehouseModel.js";

const sampleDb = {
  warehouses: [
    { id: 1, displayRef: "WAR-01", name: "Central warehouse", address: "East Cairo Gate 2", capacity: 5000, phone: "+20227001100" },
    { id: 2, displayRef: "WAR-02", name: "Delta depot", address: "10th of Ramadan", capacity: 3200, phone: "+20227002200" },
    { id: 3, displayRef: "WAR-03", name: "Alexandria yard", address: "Borg El Arab", capacity: 4100, phone: "+20345003300" },
  ],
  materials: [
    { code: "ST-016", name: "Reinforcing steel · 16 mm", unit: "t" },
    { code: "CM-042", name: "Portland cement", unit: "bags" },
    { code: "CB-008", name: "Copper wiring", unit: "m" },
  ],
  stocks: [
    { site: "Central warehouse", warehouseId: 1, code: "ST-016", availableQuantity: 45 },
    { site: "Central warehouse", warehouseId: 1, code: "CM-042", availableQuantity: 120 },
    { site: "Delta depot", warehouseId: 2, code: "CB-008", availableQuantity: 0 },
    { site: "Delta depot", warehouseId: 2, code: "ST-016", availableQuantity: 15 },
    // Project stock must be ignored
    { site: "PR-101", projectId: 101, code: "ST-016", allocated: 36, consumed: 14 },
  ],
};

test("groups warehouse stock under each warehouse once and excludes project stock", () => {
  const { groups, summary } = buildWarehouseGroups(sampleDb);
  assert.equal(groups.length, 3);

  const central = groups.find((g) => g.id === 1);
  assert.equal(central.materialCount, 2);
  assert.equal(central.outOfStockCount, 0);
  assert.deepEqual(central.items.map((i) => i.code), ["CM-042", "ST-016"]);

  const delta = groups.find((g) => g.id === 2);
  assert.equal(delta.materialCount, 2);
  assert.equal(delta.outOfStockCount, 1);
  // Out-of-stock item surfaces first
  assert.equal(delta.items[0].code, "CB-008");
  assert.equal(delta.items[0].status, "Out of stock");

  const alex = groups.find((g) => g.id === 3);
  assert.equal(alex.hasStock, false);

  assert.equal(summary.totalWarehouses, 3);
  assert.equal(summary.stockedWarehouses, 2);
  assert.equal(summary.emptyWarehouses, 1);
  assert.equal(summary.totalMaterialLines, 4);
  assert.equal(summary.outOfStockLines, 1);
  assert.equal(summary.totalCapacity, 12300);
});

test("preserves orphan warehouse stock when warehouse metadata is missing", () => {
  const orphanDb = {
    warehouses: [],
    materials: sampleDb.materials,
    stocks: [{ site: "Remote Yard", warehouseId: 99, code: "ST-016", availableQuantity: 8 }],
  };
  const { groups } = buildWarehouseGroups(orphanDb);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].displayRef, "WAR-99");
  assert.equal(groups[0].name, "Remote Yard");
  assert.equal(groups[0].items[0].available, 8);
});

test("filters warehouses by material query, stock status, and sort order", () => {
  const { groups } = buildWarehouseGroups(sampleDb);

  const byMaterial = filterAndSortWarehouses(groups, { query: "copper" });
  assert.deepEqual(byMaterial.map((g) => g.id), [2]);
  assert.deepEqual(byMaterial[0].matchedMaterialCodes, ["CB-008"]);
  assert.equal(byMaterial[0].matchedByMaterialOnly, true);

  const outOnly = filterAndSortWarehouses(groups, { stockFilter: "Out of stock" });
  assert.deepEqual(outOnly.map((g) => g.id), [2]);

  const emptyOnly = filterAndSortWarehouses(groups, { stockFilter: "Empty warehouses" });
  assert.deepEqual(emptyOnly.map((g) => g.id), [3]);

  const byCapacity = filterAndSortWarehouses(groups, { sort: "Highest capacity" });
  assert.deepEqual(byCapacity.map((g) => g.id), [1, 3, 2]);
});

test("classifies warehouse stock status cleanly", () => {
  assert.equal(warehouseStockStatus(0), "Out of stock");
  assert.equal(warehouseStockStatus(-1), "Out of stock");
  assert.equal(warehouseStockStatus(0.5), "In stock");
});
