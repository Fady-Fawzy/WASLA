// These checks cover SQL-aligned stock transfers, account lifecycle, project creation and detail resolution.
import test from "node:test";
import assert from "node:assert/strict";
import { initialData, warehouse } from "./demoData.js";
import {
  actions,
  activeStaffList,
  applyAction,
  available,
  requestMaterialLines,
  buildAdminSearchRows,
  canSeeRecord,
  pending,
  profiles,
  resolveDetailTarget,
  stockAt,
  workerAvailabilityLabel,
} from "./operations.js";

const move = (db, action) => applyAction(db, profiles.super, "MT-028", action);

test("transfer approval, dispatch and receipt update exact source and destination balances without reservations", () => {
  const db = initialData();
  const initialWarehouse = available(stockAt(db, warehouse, "ST-016"));
  const initialProject = available(stockAt(db, "PR-101", "ST-016"));

  const approved = move(db, "Approve");
  assert.equal(available(stockAt(approved, warehouse, "ST-016")), initialWarehouse);

  const sent = move(approved, "Dispatch");
  assert.equal(available(stockAt(sent, warehouse, "ST-016")), initialWarehouse - 12);

  const received = move(sent, "Confirm receipt");
  assert.equal(available(stockAt(received, "PR-101", "ST-016")), initialProject + 12);
  assert.equal("reserved" in stockAt(received, "PR-101", "ST-016"), false);
  assert.equal("surplus" in stockAt(received, "PR-101", "ST-016"), false);
  assert.throws(() => move(received, "Confirm receipt"));
});

test("invalid quantities, stock deficits, stages and finance role boundaries reject cleanly", () => {
  for (const patch of [{ qty: 0 }, { qty: 500 }, { to: warehouse }]) {
    const db = initialData();
    db.records[0] = { ...db.records[0], ...patch };
    assert.throws(() => move(db, "Approve"));
  }
  const db = initialData();
  assert.throws(() => move(db, "Dispatch"));
  assert.throws(() => applyAction(db, profiles.general, "MT-028", "Approve"));
  assert.equal(available(stockAt(db, warehouse, "CM-042")), 120);
});

test("account lifecycle activates Pending users and clears Worker Task_ID on deactivation", () => {
  const db = initialData();
  const activated = applyAction(db, profiles.super, "ACC-010", "Activate");
  assert.equal(activated.users.find((u) => u.userId === 10).accStatus, "Active");

  const deactivated = applyAction(activated, profiles.super, 11, "Set account status", "Inactive");
  const tarek = deactivated.users.find((u) => u.userId === 11);
  assert.equal(tarek.accStatus, "Inactive");
  assert.equal(tarek.taskId, null);
  assert.equal(tarek.available, false);
  assert.equal(deactivated.tasks.find((t) => t.id === "PT-101").worker, null);
  assert.throws(() => applyAction(db, profiles.material, 11, "Set account status", "Inactive"));
});

test("a new project needs an accepted quotation that has not already been used", () => {
  const db = initialData();
  const create = (state) => applyAction(state, profiles.super, "QT-019", "Create project");
  assert.throws(() => create({ ...db, quotations: [{ ...db.quotations[0], status: "Pending" }] }));
  const next = create(db);
  assert.equal(next.projects.at(-1).id, next.quotations[0].project);
  assert.throws(() => create(next));
});

test("resolveDetailTarget handles valid and missing or invalid IDs gracefully", () => {
  const db = initialData();
  assert.equal(resolveDetailTarget(null, db).found, false);
  assert.equal(resolveDetailTarget({ type: "unknown", id: "X" }, db).found, false);
  for (const type of ["record", "project", "message", "companyRequest", "supplierOffer", "quotation", "client", "supplier", "material", "staff"]) {
    assert.equal(resolveDetailTarget({ type, id: "DOES-NOT-EXIST" }, db).found, false);
  }
  assert.equal(resolveDetailTarget({ type: "record", id: "MT-028" }, db).found, true);
  assert.equal(resolveDetailTarget({ type: "record", id: "ACC-010" }, db).found, true);
  assert.equal(resolveDetailTarget({ type: "project", id: "PR-101" }, db).found, true);
  assert.equal(resolveDetailTarget({ type: "supplierOffer", id: "OF-041" }, db).found, true);
  assert.equal(resolveDetailTarget({ type: "material", id: "ST-016" }, db).found, true);
  assert.equal(resolveDetailTarget({ type: "staff", id: "Omar Sami" }, db).found, true);
});

test("ISS-01: client deactivation syncs to live Users, Clients detail lookup and global search", () => {
  const db = initialData();
  const northline = db.users.find((u) => u.role === "Client" && u.name === "Northline Developments");
  assert.ok(northline);
  assert.equal(northline.accStatus, "Active");

  const deactivated = applyAction(db, profiles.super, northline.userId, "Set account status", "Inactive");
  const updatedClient = deactivated.users.find((u) => u.userId === northline.userId);
  assert.equal(updatedClient.accStatus, "Inactive");

  const clientDetail = resolveDetailTarget({ type: "client", id: northline.name }, deactivated);
  assert.equal(clientDetail.found, true);
  assert.equal(clientDetail.item.accStatus, "Inactive");

  const searchRows = buildAdminSearchRows(deactivated, deactivated.records, profiles.super);
  const clientSearchRow = searchRows.find(([type, id]) => type === "client" && id === northline.name);
  assert.ok(clientSearchRow);
  assert.match(clientSearchRow[2], /Inactive/);
});

test("ISS-01: worker deactivation and reactivation sync staff directory, active reports, search and pending account records", () => {
  const db = initialData();

  // Pending supplier ACC-010 (userId 10) updated via User Accounts syncs the Pending account record too.
  const viaUserAccounts = applyAction(db, profiles.super, 10, "Set account status", "Active");
  assert.equal(viaUserAccounts.users.find((u) => u.userId === 10).accStatus, "Active");
  assert.equal(viaUserAccounts.records.find((r) => r.id === "ACC-010").status, "Approved");

  // Deactivating worker Tarek Zaki (11) removes him from active staff reports and marks availability as Inactive.
  const deactivated = applyAction(viaUserAccounts, profiles.super, 11, "Set account status", "Inactive");
  const tarekInactive = deactivated.users.find((u) => u.userId === 11);
  assert.equal(workerAvailabilityLabel(tarekInactive), "Inactive");
  assert.equal(activeStaffList(deactivated).some((s) => s.name === "Tarek Zaki"), false);
  assert.equal(resolveDetailTarget({ type: "staff", id: "Tarek Zaki" }, deactivated).item.accStatus, "Inactive");

  // Reactivating unassigned worker restores available = true and returns them to active staff reports.
  const reactivated = applyAction(deactivated, profiles.super, 11, "Set account status", "Active");
  const tarekActive = reactivated.users.find((u) => u.userId === 11);
  assert.equal(tarekActive.available, true);
  assert.equal(workerAvailabilityLabel(tarekActive), "Available");
  assert.equal(activeStaffList(reactivated).some((s) => s.name === "Tarek Zaki"), true);

  // Global search includes Hany Samir and live staff statuses.
  const searchRows = buildAdminSearchRows(deactivated, deactivated.records, profiles.super);
  assert.ok(searchRows.some(([type, id]) => type === "staff" && id === "Hany Samir"));
  const tarekRow = searchRows.find(([type, id]) => type === "staff" && id === "Tarek Zaki");
  assert.match(tarekRow[2], /Inactive/);
});

test("lists every material of a server request and the single material of a demo request", () => {
  const db = { materials: [{ code: "ST-016", name: "Steel", unit: "t" }, { code: "CM-042", name: "Cement", unit: "bags" }] };
  const server = { items: [{ code: "CM-042", target: 95 }, { code: "ST-016", target: 39500 }] };
  assert.deepEqual(requestMaterialLines(db, server), [
    ["Cement", "CM-042 · Target EGP 95 / bags"],
    ["Steel", "ST-016 · Target EGP 39,500 / t"],
  ]);
  assert.equal(requestMaterialLines({}, { code: "XX-1", target: 5 })[0][1], "XX-1 · Target EGP 5 / unit");
});

test("money keeps whole pounds whole and always shows two decimals otherwise", async () => {
  const { money } = await import("./operations.js");
  assert.equal(money(29260), "EGP 29,260");
  assert.equal(money(30060.1), "EGP 30,060.10");
  assert.equal(money("415.25"), "EGP 415.25");
  assert.equal(money(null), "—");
});

test("staffOnTask counts every worker on a task, not only the one the task names", async () => {
  const { staffOnTask } = await import("./operations.js");
  const task = { id: "PT-01", supervisor: "eng", worker: "worker" };
  assert.equal(staffOnTask({ name: "eng", role: "Engineer" }, task), true);
  assert.equal(staffOnTask({ name: "worker", role: "Worker", taskId: "PT-01" }, task), true);
  assert.equal(staffOnTask({ name: "worker2", role: "Worker", taskId: "PT-01" }, task), true);
  assert.equal(staffOnTask({ name: "worker3", role: "Worker", taskId: null }, task), false);
  assert.equal(staffOnTask({ name: "eng2", role: "Engineer" }, task), false);
});

test("in preview, General and Material Admins send complaints to the Super Admin, who alone resolves them", async () => {
  const { executeDemoCommand } = await import("../../services/demoWorkspace.js");
  let db = initialData();
  db = executeDemoCommand("admin", db, profiles.material, { action: "fileComplaint", subject: " Dock gate ", body: "Closed again" });
  const sent = db.records[0];
  assert.deepEqual([sent.kind, sent.title, sent.who, sent.status, sent.mine], ["complaint", "Dock gate", "Karim Nabil", "Open", true]);
  assert.throws(() => executeDemoCommand("admin", db, profiles.super, { action: "fileComplaint", subject: "S", body: "b" }), /Super Admin does not file/);
  assert.throws(() => executeDemoCommand("admin", db, profiles.material, { action: "fileComplaint", subject: " ", body: "b" }), /Enter a subject/);
  assert.throws(() => applyAction(db, profiles.material, sent.id, "Resolve"), /unavailable/);
  assert.equal(applyAction(db, profiles.super, sent.id, "Resolve").records.find((r) => r.id === sent.id).status, "Resolved");
});

test("an admin who doesn't receive complaints finds the ones they sent in search", async () => {
  const { executeDemoCommand } = await import("../../services/demoWorkspace.js");
  const db = executeDemoCommand("admin", initialData(), profiles.material, { action: "fileComplaint", subject: "Forklift broken", body: "Down two days" });
  const visible = db.records.filter((r) => canSeeRecord(profiles.material, r));
  const found = buildAdminSearchRows(db, visible, profiles.material).filter(([, , detail]) => /Forklift|Loading dock/.test(detail));
  assert.deepEqual(found.map(([, , detail]) => detail), ["Forklift broken · Karim Nabil"]);
});

test("an approved transfer still waits on the admin until it is completed", () => {
  const transfer = { kind: "transfer", status: "Approved", mtId: 1 };
  assert.equal(pending({ ...transfer, status: "Pending" }), true);
  assert.equal(pending(transfer), true);
  assert.deepEqual(actions(transfer), ["Complete transfer"]);
  assert.equal(pending({ ...transfer, status: "Dispatched", mtId: undefined }), true);
  for (const status of ["Completed", "Rejected"]) assert.equal(pending({ ...transfer, status }), false, status);
  // Approved means nothing more for other kinds of records.
  assert.equal(pending({ kind: "work", status: "Approved" }), false);
});
