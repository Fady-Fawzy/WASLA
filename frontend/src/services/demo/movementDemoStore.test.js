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

test("the seed shows one suggestion of each type and a shortage", async () => {
  const { opts } = open();
  const queue = await inventoryService.listMovementSuggestions(opts);
  assert.deepEqual(new Set(queue.suggestions.map((s) => s.type)), new Set(["Warehouse to Project", "Project to Project", "Project to Warehouse"]));
  assert.deepEqual(keys(queue), ["PP:p104:p101", "WP:w1:p101:pmr31", "PP:p104:p102", "WP:w1:p102:pmr33", "PW:p104:w1"]);
  assert.deepEqual(queue.shortages, [{ pmrId: 33, projectId: 102, materialCode: "ST-016", quantity: 13 }]);
  assert.equal(queue.awaitingDecision.length, 0);
});

test("approving records an Approved transfer with the acting admin and removes the suggestion", async () => {
  const { opts } = open();
  const queue = await inventoryService.listMovementSuggestions(opts);
  const wp = queue.suggestions.find((s) => s.key === "WP:w1:p101:pmr31");
  const transfer = await inventoryService.decideMovementSuggestion({ key: wp.key, decision: "Approve", lines: wp.lines }, { ...opts, adminId: 2 });
  assert.equal(transfer.status, "Approved");
  assert.equal(transfer.adminId, 2);
  assert.equal(transfer.type, "Warehouse to Project");
  assert.deepEqual(transfer.items, [{ materialCode: "ST-016", quantity: 26 }]);
  assert.equal(transfer.destinationProjectId, 101);
  assert.equal(transfer.involvedWarehouseId, 1);
  assert.ok(!keys(await inventoryService.listMovementSuggestions(opts)).includes(wp.key));
});

test("approve then complete moves stock once and refreshes the request status", async () => {
  const { opts } = open();
  const stock = async () => (await inventoryService.listWarehouseStock({ warehouseId: 1, materialCode: "ST-016", ...opts })).items[0].availableQuantity;
  const requestStatus = async (id) => (await inventoryService.listProjectMaterialRequests(opts)).items.find((r) => r.id === id);
  // Approve every suggestion that serves request 31 (the closed project's steel and the warehouse's).
  let firstId = null;
  for (const key of ["PP:p104:p101", "WP:w1:p101:pmr31"]) {
    const queue = await inventoryService.listMovementSuggestions(opts);
    const s = queue.suggestions.find((x) => x.key === key);
    const transfer = await inventoryService.decideMovementSuggestion({ key, decision: "Approve", lines: s.lines }, opts);
    // Covered, so the request is Approved once the last one is in; nothing has moved yet.
    assert.equal(transfer.status, "Approved");
    await inventoryService.updateMaterialTransferStatus(transfer.id, "Completed", opts);
    firstId ??= transfer.id;
  }
  assert.equal(await stock(), 45 - 26);
  const request = await requestStatus(31);
  assert.equal(request.status, "Fulfilled");
  assert.deepEqual(request.items[0], { materialCode: "ST-016", quantity: 32, coveredQuantity: 32, deliveredQuantity: 32, shortageQuantity: 0 });
  // Completing again is refused: the stock moved exactly once.
  await assert.rejects(() => inventoryService.updateMaterialTransferStatus(firstId, "Completed", opts));
  assert.equal(await stock(), 45 - 26);
});

test("approved but not completed transfers make the request Approved only when every line is covered", async () => {
  const { opts } = open();
  const wp = (await inventoryService.listMovementSuggestions(opts)).suggestions.find((s) => s.key === "WP:w1:p101:pmr31");
  await inventoryService.decideMovementSuggestion({ key: wp.key, decision: "Approve", lines: wp.lines }, opts);
  // Request 31 is now covered 26 of 32 (the 12 manual Pending transfer does not count), so it stays Pending.
  const partial = (await inventoryService.listProjectMaterialRequests(opts)).items.find((r) => r.id === 31);
  assert.equal(partial.status, "Pending");
  assert.equal(partial.items[0].coveredQuantity, 26);
  assert.equal(partial.items[0].shortageQuantity, 0);
  const pp = (await inventoryService.listMovementSuggestions(opts)).suggestions.find((s) => s.key === "PP:p104:p101");
  await inventoryService.decideMovementSuggestion({ key: pp.key, decision: "Approve", lines: pp.lines }, opts);
  const covered = (await inventoryService.listProjectMaterialRequests(opts)).items.find((r) => r.id === 31);
  assert.equal(covered.status, "Approved");
});

test("rejecting records a Rejected transfer and the planner moves on to the next source", async () => {
  const { opts } = open();
  const queue = await inventoryService.listMovementSuggestions(opts);
  const pw = queue.suggestions.find((s) => s.key === "PW:p104:w1");
  const rejected = await inventoryService.decideMovementSuggestion({ key: pw.key, decision: "Reject", lines: pw.lines }, opts);
  assert.equal(rejected.status, "Rejected");
  const after = await inventoryService.listMovementSuggestions(opts);
  assert.ok(!keys(after).includes("PW:p104:w1"));
  assert.deepEqual(after.awaitingDecision, [{ projectId: 104, materialCode: "CM-042", quantity: 15, reason: "rejected" }]);

  const pp = after.suggestions.find((s) => s.key === "PP:p104:p102");
  await inventoryService.decideMovementSuggestion({ key: pp.key, decision: "Reject", lines: pp.lines }, opts);
  // The cement request now falls back to the warehouse, and the surplus is no longer offered to it.
  const next = await inventoryService.listMovementSuggestions(opts);
  assert.ok(keys(next).includes("WP:w1:p102:pmr32"));
  assert.ok(!keys(next).includes("PP:p104:p102"));
});

test("a stale or unknown suggestion is refused with SUGGESTION_CHANGED or SUGGESTION_NOT_FOUND", async () => {
  const { opts } = open();
  const queue = await inventoryService.listMovementSuggestions(opts);
  const wp = queue.suggestions.find((s) => s.key === "WP:w1:p101:pmr31");
  await assert.rejects(
    () => inventoryService.decideMovementSuggestion({ key: wp.key, decision: "Approve", lines: [{ materialCode: "ST-016", quantity: 25 }] }, opts),
    (error) => error.status === 409 && error.code === "SUGGESTION_CHANGED",
  );
  await inventoryService.decideMovementSuggestion({ key: wp.key, decision: "Approve", lines: wp.lines }, opts);
  await assert.rejects(
    () => inventoryService.decideMovementSuggestion({ key: wp.key, decision: "Approve", lines: wp.lines }, opts),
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
  assert.ok(!keys(await inventoryService.listMovementSuggestions(opts)).some((key) => key.startsWith("WP:")));

  await assert.rejects(() => inventoryService.updateProjectMaterialRequestStatus(31, "Approved", opts));
  await assert.rejects(() => inventoryService.updateProjectMaterialRequestStatus(31, "Fulfilled", opts));
  const rejected = await inventoryService.updateProjectMaterialRequestStatus(31, "Rejected", opts);
  assert.equal(rejected.status, "Rejected");
  await assert.rejects(() => inventoryService.updateProjectMaterialRequestStatus(31, "Rejected", opts), (error) => error.code === "REQUEST_STATUS_CONFLICT");
});

test("a project that is no longer In progress cannot receive an approved transfer", async () => {
  const { customStore, opts } = open();
  const wp = (await inventoryService.listMovementSuggestions(opts)).suggestions.find((s) => s.key === "WP:w1:p101:pmr31");
  customStore.updateProject(101, { status: "On hold" });
  // The request no longer counts as demand, so the suggestion has gone.
  await assert.rejects(
    () => inventoryService.decideMovementSuggestion({ key: wp.key, decision: "Approve", lines: wp.lines }, opts),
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
  assert.deepEqual(line, { materialCode: "ST-016", quantity: 20, coveredQuantity: 0, deliveredQuantity: 0, shortageQuantity: 13 });
});
