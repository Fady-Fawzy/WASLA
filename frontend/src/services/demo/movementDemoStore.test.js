// The demo store must behave like the server for automatic material movement (contract §4 and §5).
import assert from "node:assert/strict";
import test from "node:test";
import { inventoryService } from "../domains/index.js";
import { createSchemaDemoStore } from "./schemaDemoStore.js";

const DEV_ENV = { DEV: true, PROD: false };
const open = () => {
  const customStore = createSchemaDemoStore({ environment: DEV_ENV });
  return { customStore, opts: { mode: "dev-preview", environment: DEV_ENV, customStore } };
};
const keys = (queue) => queue.suggestions.map((s) => s.key);

test("the seed shows one card per request, a combined one among them, and a shortage", async () => {
  const { opts } = open();
  const queue = await inventoryService.listMovementSuggestions(opts);
  assert.deepEqual(new Set(queue.suggestions.map((s) => s.type)), new Set(["Combined to Project", "Project to Project", "Project to Warehouse"]));
  assert.deepEqual(keys(queue), ["RQ:pmr31", "RQ:pmr32", "RQ:pmr33", "PW:p104:w1"]);
  assert.deepEqual(queue.shortages, [{ pmrId: 33, projectId: 102, materialCode: "ST-016", quantity: 7 }]);
  assert.equal(queue.awaitingDecision.length, 0);
});

test("approving a combined suggestion records one Approved transfer per source with the acting admin", async () => {
  const { opts } = open();
  const queue = await inventoryService.listMovementSuggestions(opts);
  const combined = queue.suggestions.find((s) => s.key === "RQ:pmr31");
  const { transfers } = await inventoryService.decideMovementSuggestion({ key: combined.key, decision: "Approve", lines: combined.lines, sources: combined.sources }, { ...opts, adminId: 2 });
  assert.equal(transfers.length, 2);
  assert.ok(transfers.every((t) => t.status === "Approved" && t.adminId === 2 && t.destinationProjectId === 101));
  const [fromProject, fromWarehouse] = transfers;
  assert.equal(fromProject.type, "Project to Project");
  assert.deepEqual(fromProject.items, [{ materialCode: "ST-016", quantity: 6 }]);
  assert.equal(fromWarehouse.type, "Warehouse to Project");
  assert.deepEqual(fromWarehouse.items, [{ materialCode: "ST-016", quantity: 26 }]);
  assert.equal(fromWarehouse.involvedWarehouseId, 1);
  assert.ok(!keys(await inventoryService.listMovementSuggestions(opts)).includes(combined.key));
});

test("approve then complete moves stock once and refreshes the request status", async () => {
  const { opts } = open();
  const stock = async () => (await inventoryService.listWarehouseStock({ warehouseId: 1, materialCode: "ST-016", ...opts })).items[0].availableQuantity;
  const requestStatus = async (id) => (await inventoryService.listProjectMaterialRequests(opts)).items.find((r) => r.id === id);
  const s = (await inventoryService.listMovementSuggestions(opts)).suggestions.find((x) => x.key === "RQ:pmr31");
  const { transfers } = await inventoryService.decideMovementSuggestion({ key: s.key, decision: "Approve", lines: s.lines, sources: s.sources }, opts);
  // Both sources are recorded, so the request is covered (Approved) though nothing has moved yet.
  assert.equal((await requestStatus(31)).status, "Approved");
  assert.equal(await stock(), 45);
  for (const transfer of transfers) await inventoryService.updateMaterialTransferStatus(transfer.id, "Completed", opts);
  assert.equal(await stock(), 45 - 26);
  const request = await requestStatus(31);
  assert.equal(request.status, "Fulfilled");
  assert.deepEqual(request.items[0], { materialCode: "ST-016", quantity: 32, coveredQuantity: 32, deliveredQuantity: 32, shortageQuantity: 0 });
  // Completing again is refused: the stock moved exactly once.
  await assert.rejects(() => inventoryService.updateMaterialTransferStatus(transfers[0].id, "Completed", opts));
  assert.equal(await stock(), 45 - 26);
});

test("rejecting records a Rejected transfer and the planner moves on to the next source", async () => {
  const { opts } = open();
  const queue = await inventoryService.listMovementSuggestions(opts);
  const pw = queue.suggestions.find((s) => s.key === "PW:p104:w1");
  const rejected = (await inventoryService.decideMovementSuggestion({ key: pw.key, decision: "Reject", lines: pw.lines, sources: pw.sources }, opts)).transfers;
  assert.deepEqual(rejected.map((t) => t.status), ["Rejected"]);
  const after = await inventoryService.listMovementSuggestions(opts);
  assert.ok(!keys(after).includes("PW:p104:w1"));
  assert.deepEqual(after.awaitingDecision, [{ projectId: 104, materialCode: "CM-042", quantity: 15, reason: "rejected" }]);

  const pp = after.suggestions.find((s) => s.key === "RQ:pmr32");
  assert.equal(pp.type, "Project to Project");
  await inventoryService.decideMovementSuggestion({ key: pp.key, decision: "Reject", lines: pp.lines, sources: pp.sources }, opts);
  // The cement request now falls back to the warehouse, and the surplus is no longer offered to it.
  const next = (await inventoryService.listMovementSuggestions(opts)).suggestions.find((s) => s.key === "RQ:pmr32");
  assert.equal(next.type, "Warehouse to Project");
  assert.deepEqual(next.sources.map((x) => [x.sourceProjectId, x.warehouseId]), [[null, 1]]);
});

test("a stale or unknown suggestion is refused with SUGGESTION_CHANGED or SUGGESTION_NOT_FOUND", async () => {
  const { opts } = open();
  const queue = await inventoryService.listMovementSuggestions(opts);
  const wp = queue.suggestions.find((s) => s.key === "RQ:pmr31");
  await assert.rejects(
    () => inventoryService.decideMovementSuggestion({ key: wp.key, decision: "Approve", lines: [{ materialCode: "ST-016", quantity: 25 }], sources: wp.sources }, opts),
    (error) => error.status === 409 && error.code === "SUGGESTION_CHANGED",
  );
  // Right total, but a source the admin never saw.
  await assert.rejects(
    () => inventoryService.decideMovementSuggestion({ key: wp.key, decision: "Approve", lines: wp.lines, sources: [{ sourceProjectId: null, warehouseId: 1, lines: wp.lines }] }, opts),
    (error) => error.status === 409 && error.code === "SUGGESTION_CHANGED",
  );
  await inventoryService.decideMovementSuggestion({ key: wp.key, decision: "Approve", lines: wp.lines, sources: wp.sources }, opts);
  await assert.rejects(
    () => inventoryService.decideMovementSuggestion({ key: wp.key, decision: "Approve", lines: wp.lines, sources: wp.sources }, opts),
    (error) => error.status === 404 && error.code === "SUGGESTION_NOT_FOUND",
  );
});

test("a manual transfer needs free stock (409 INSUFFICIENT_STOCK) and requests can only be rejected by hand", async () => {
  const { opts } = open();
  // 45 in stock, 12 already committed on the Pending transfer: 34 cannot go.
  await assert.rejects(
    () => inventoryService.createMaterialTransfer({ type: "Warehouse to Project", adminId: 1, destinationProjectId: 101, involvedWarehouseId: 1, items: [{ materialCode: "ST-016", quantity: 34 }] }, opts),
    (error) => error.status === 409 && error.code === "INSUFFICIENT_STOCK",
  );
  const created = await inventoryService.createMaterialTransfer({ type: "Warehouse to Project", adminId: 1, destinationProjectId: 101, involvedWarehouseId: 1, items: [{ materialCode: "ST-016", quantity: 33 }] }, opts);
  assert.equal(created.status, "Pending");
  // Its committed quantity leaves nothing for the suggested warehouse movements.
  assert.ok(!(await inventoryService.listMovementSuggestions(opts)).suggestions.some((s) => s.sources.some((x) => x.type === "Warehouse to Project")));

  await assert.rejects(() => inventoryService.updateProjectMaterialRequestStatus(31, "Approved", opts));
  await assert.rejects(() => inventoryService.updateProjectMaterialRequestStatus(31, "Fulfilled", opts));
  const rejected = await inventoryService.updateProjectMaterialRequestStatus(31, "Rejected", opts);
  assert.equal(rejected.status, "Rejected");
  await assert.rejects(() => inventoryService.updateProjectMaterialRequestStatus(31, "Rejected", opts), (error) => error.code === "REQUEST_STATUS_CONFLICT");
});

test("a project that is no longer In progress cannot receive an approved transfer", async () => {
  const { customStore, opts } = open();
  const wp = (await inventoryService.listMovementSuggestions(opts)).suggestions.find((s) => s.key === "RQ:pmr31");
  customStore.updateProject(101, { status: "On hold" });
  // The request no longer counts as demand, so the suggestion has gone.
  await assert.rejects(
    () => inventoryService.decideMovementSuggestion({ key: wp.key, decision: "Approve", lines: wp.lines, sources: wp.sources }, opts),
    (error) => error.code === "SUGGESTION_NOT_FOUND",
  );
  await assert.rejects(
    () => inventoryService.updateMaterialTransferStatus(28, "Approved", opts),
    (error) => error.status === 409 && error.code === "TRANSFER_DESTINATION_INACTIVE",
  );
});

test("the request list carries coverage for every line", async () => {
  const { opts } = open();
  const { items } = await inventoryService.listProjectMaterialRequests(opts);
  const line = items.find((r) => r.id === 33).items[0];
  assert.deepEqual(line, { materialCode: "ST-016", quantity: 20, coveredQuantity: 0, deliveredQuantity: 0, shortageQuantity: 7 });
});

test("the demo store refuses to complete a project with open work and never reopens a completed one", () => {
  const { customStore } = open();
  // Project 101 has an open material request in the seed.
  assert.throws(
    () => customStore.updateProject(101, { status: "Completed" }),
    (error) => error.status === 409 && error.code === "PROJECT_HAS_OPEN_WORK" && /^Finish or close these first: .*material request/.test(error.message),
  );
  // Project 104 is Completed: its status is final.
  for (const status of ["In progress", "On hold"]) {
    assert.throws(
      () => customStore.updateProject(104, { status }),
      (error) => error.status === 409 && error.code === "PROJECT_COMPLETED" && error.message === "A completed project cannot be reopened or put on hold.",
    );
  }
  // Repeating Completed is harmless, and the percentage stays 100.
  assert.equal(customStore.updateProject(104, { status: "Completed" }).projects.find((p) => p.P_ID === 104).Pcompletion_percent, 100);
});
