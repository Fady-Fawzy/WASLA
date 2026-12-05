// This suite verifies schema parity, cross-dashboard invariants and production guards across all 6 frontend modules.
import test from "node:test";
import assert from "node:assert/strict";
import {
  engineerDemoEnabled,
  isDevPreviewEnabled,
  resolveRuntimeDataMode,
  supplierDemoEnabled,
  workerDemoEnabled,
} from "./demoConfig.js";
import { WASLA_TABLES } from "./schema/waslaSchema.js";
import { createSchemaSeed } from "./demo/schemaSeed.js";
import { auditSchemaStoreIntegrity, createSchemaDemoStore } from "./demo/schemaDemoStore.js";
import { authService } from "./domains/index.js";
import {
  auditDemoReferences,
  createDemoWorkspace,
  executeDemoCommand,
  viewClientWorkspace,
  viewEngineerWorkspace,
  viewSupplierWorkspace,
  viewWorkerWorkspace,
} from "./demoWorkspace.js";
import { profiles } from "../pages/admin/operations.js";

const DEV_ENV = { DEV: true, PROD: false };
const PROD_ENV = { DEV: false, PROD: true };

test("29-table SQL schema catalog and seeded workspace referential integrity pass across all 5 roles", () => {
  assert.equal(Object.keys(WASLA_TABLES).length, 29);

  const seed = createSchemaSeed({ environment: DEV_ENV });
  assert.deepEqual(auditSchemaStoreIntegrity(seed), []);

  const admin = createDemoWorkspace("admin");
  const client = createDemoWorkspace("client");
  const engineer = createDemoWorkspace("engineer");
  const worker = createDemoWorkspace("worker");
  const supplier = createDemoWorkspace("supplier");
  assert.deepEqual(auditDemoReferences(admin, client, engineer, worker, supplier), []);
});

test("project names, statuses, completion percentages and budgets match across seed and dashboards", () => {
  const seed = createSchemaSeed({ environment: DEV_ENV });
  const admin = createDemoWorkspace("admin");
  const northlineClient = viewClientWorkspace(createDemoWorkspace("client"), 5);
  const engState = createDemoWorkspace("engineer");
  const omarProjects = viewEngineerWorkspace(engState, 3).assignedProjects;
  const linaProjects = viewEngineerWorkspace(engState, 4).assignedProjects;
  const engProjectsById = Object.fromEntries([...omarProjects, ...linaProjects].map((p) => [p.id, p]));
  const workerProjectsById = Object.fromEntries(createDemoWorkspace("worker").projects.map((p) => [p.id, p]));

  for (const sqlProject of seed.projects) {
    const adminProj = admin.projects.find((p) => p.numericId === sqlProject.P_ID);
    const engProj = engProjectsById[sqlProject.P_ID];
    const workerProj = workerProjectsById[sqlProject.P_ID];

    assert.equal(adminProj.name, sqlProject.Pname);
    assert.equal(adminProj.status, sqlProject.Pstatus);
    assert.equal(adminProj.completion, sqlProject.Pcompletion_percent);
    assert.equal(adminProj.budget, sqlProject.Papproved_budget);

    assert.equal(engProj.name, sqlProject.Pname);
    assert.equal(engProj.status, sqlProject.Pstatus);
    assert.equal(engProj.completionPercent, sqlProject.Pcompletion_percent);
    assert.equal(engProj.approvedBudget, sqlProject.Papproved_budget);

    assert.equal(workerProj.name, sqlProject.Pname);
    assert.equal(workerProj.status, sqlProject.Pstatus);
  }

  for (const clientProj of northlineClient.projects) {
    const sqlProj = seed.projects.find((p) => p.P_ID === clientProj.id);
    assert.equal(clientProj.name, sqlProj.Pname);
    assert.equal(clientProj.status, sqlProj.Pstatus);
    assert.equal(clientProj.completionPercent, sqlProj.Pcompletion_percent);
    assert.equal(clientProj.approvedBudget, sqlProj.Papproved_budget);
  }
});

test("Worker.Task_ID single 0..1 assignment parity matches across schemaSeed, Admin, Engineer and Worker", () => {
  const seed = createSchemaSeed({ environment: DEV_ENV });
  const admin = createDemoWorkspace("admin");
  const engState = createDemoWorkspace("engineer");
  const workerState = createDemoWorkspace("worker");

  for (const sqlWorker of seed.workers) {
    const engWorker = engState.workers.find((w) => w.userId === sqlWorker.User_ID);
    assert.equal(engWorker.taskId, sqlWorker.Task_ID);
    assert.equal(engWorker.availability, sqlWorker.Wavailability);

    const adminUser = admin.users.find((u) => u.userId === sqlWorker.User_ID);
    const adminTaskNumeric = adminUser.taskId ? Number(String(adminUser.taskId).replace("PT-", "")) : null;
    assert.equal(adminTaskNumeric, sqlWorker.Task_ID);

    if (sqlWorker.Task_ID != null) {
      const wView = viewWorkerWorkspace({ ...workerState }, sqlWorker.User_ID);
      assert.equal(wView.assignedTask.id, sqlWorker.Task_ID);
    } else if (adminUser.accStatus === "Active") {
      const wView = viewWorkerWorkspace(workerState, sqlWorker.User_ID);
      assert.equal(wView.assignedTask, null);
    }
  }
});

test("Pending/Inactive gates and Worker termination preserve historical records while clearing Task_ID", async () => {
  const store = createSchemaDemoStore({ environment: DEV_ENV });
  const opts = { mode: "dev-preview", environment: DEV_ENV, customStore: store };

  await assert.rejects(() => authService.signIn({ email: "office@stoneworks.example", password: "Password123", ...opts }), /Pending/);
  await assert.rejects(() => authService.signIn({ email: "hany.samir@wasla.example", password: "Password123", ...opts }), /Inactive/);

  const snap = store.setAccountStatus(11, "Inactive");
  const inactivatedSqlWorker = snap.workers.find((w) => w.User_ID === 11);
  assert.equal(snap.userAccounts.find((u) => u.User_ID === 11).Uacc_status, "Inactive");
  assert.equal(inactivatedSqlWorker.Task_ID, null);
  assert.equal(inactivatedSqlWorker.Assignment_date, null);
  assert.equal(inactivatedSqlWorker.Wavailability, false);

  const admin = createDemoWorkspace("admin");
  const updatedAdmin = executeDemoCommand("admin", admin, profiles.super, { action: "setAccountStatus", id: 11, status: "Inactive" });
  const tarekAdmin = updatedAdmin.users.find((u) => u.userId === 11);
  assert.equal(tarekAdmin.accStatus, "Inactive");
  assert.equal(tarekAdmin.taskId, null);
  assert.equal(tarekAdmin.available, false);
  assert.equal(updatedAdmin.tasks.find((t) => t.id === "PT-101").worker, null);
});

test("Procurement CMR target-price-only and Supplier-only Payment invariants hold across dashboards", () => {
  const seed = createSchemaSeed({ environment: DEV_ENV });
  const admin = createDemoWorkspace("admin");
  const supplier = viewSupplierWorkspace(createDemoWorkspace("supplier"), 8);
  const clientState = createDemoWorkspace("client");

  for (const line of seed.companyRequestContainsMaterials) {
    assert.equal(line.Qty, undefined);
    assert.equal(line.Quantity, undefined);
  }
  assert.equal(admin.companyRequests[0].qty, undefined);
  for (const cmr of supplier.companyRequests) {
    assert.equal(cmr.qty, undefined);
    for (const line of cmr.items) assert.equal(line.qty, undefined);
  }

  for (const pay of seed.payments) {
    assert.ok(pay.Supplier_offer_id > 0 && pay.Admin_id > 0);
    const adminPay = admin.records.find((r) => r.fields?.["Transaction reference"] === pay.PAY_ref);
    assert.ok(adminPay && adminPay.kind === "payment" && adminPay.supplierOfferId);
  }
  assert.throws(() => executeDemoCommand("client", clientState, 5, { action: "payment", values: { amount: 100 } }));
});

test("Stock records omit reserved/surplus and SiteInspections always carry non-null projectId", () => {
  const seed = createSchemaSeed({ environment: DEV_ENV });
  const admin = createDemoWorkspace("admin");
  const engineer = createDemoWorkspace("engineer");
  const client = createDemoWorkspace("client");

  const clientProjectStocks = client.projects.flatMap((p) => p.stocks ?? []);
  for (const row of [...seed.warehouseMaterials, ...seed.projectStocks, ...admin.stocks, ...engineer.stocks, ...clientProjectStocks]) {
    assert.equal("reserved" in row || "Reserved_Quantity" in row, false);
    assert.equal("surplus" in row || "Surplus" in row, false);
  }

  for (const si of seed.siteInspections) {
    assert.ok(Number.isInteger(si.P_ID) && si.P_ID > 0 && si.SIestimated_cost >= 0);
  }
  for (const si of [...engineer.inspections, ...client.inspections]) {
    assert.ok(Number.isInteger(si.projectId) && si.projectId > 0 && si.estimatedCost >= 0);
  }
});

test("Production mode fails closed and forbids every dev preview switcher flag", () => {
  assert.equal(resolveRuntimeDataMode("", PROD_ENV), "api");
  assert.equal(resolveRuntimeDataMode("?mode=dev-preview", PROD_ENV), "api");
  assert.equal(isDevPreviewEnabled(PROD_ENV), false);
  assert.equal(engineerDemoEnabled({ ...PROD_ENV, VITE_DEMO_ENGINEER_SWITCHER: "true" }), false);
  assert.equal(workerDemoEnabled({ ...PROD_ENV, VITE_DEMO_WORKER_SWITCHER: "true" }), false);
  assert.equal(supplierDemoEnabled({ ...PROD_ENV, VITE_DEMO_SUPPLIER_SWITCHER: "true" }), false);
});
