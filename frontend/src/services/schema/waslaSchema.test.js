// These tests verify the 29-table schema catalog, constraints and validators.
import test from "node:test";
import assert from "node:assert/strict";
import {
  ACCOUNT_STATUSES,
  ROLE_SUBTYPES,
  WASLA_TABLES,
  canAccountAccessOperationalDashboard,
  canAccountAuthenticate,
  validateClientQuotationInput,
  validateClientSignUp,
  validateCompanyMaterialRequestInput,
  validateComplaintInput,
  validateInspectionConfirmation,
  validateMaterialTransferInput,
  validateMessageInput,
  validateClientPaymentInput,
  validateStaffInput,
  validatePaymentInput,
  validateProjectInput,
  validateProjectMaterialRequestInput,
  validateProjectStockConsumption,
  validateProjectTaskInput,
  validateSiteInspectionInput,
  validateSupplierOfferInput,
  validateSupplierSignUp,
  validateWarehouseInput,
} from "./waslaSchema.js";
import { createSchemaSeed } from "../demo/schemaSeed.js";
import { auditSchemaStoreIntegrity, createSchemaDemoStore, resolveAccountRole } from "../demo/schemaDemoStore.js";
import { groupMessagesIntoThreads, mapProjectDto, mapSupplierOfferDto, mapWorkerAssignmentView } from "../api/mappers.js";
import { buildDirectoryMap } from "../domains/serviceRuntime.js";

const DEV_ENV = { DEV: true, PROD: false };
const PROD_ENV = { DEV: false, PROD: true, VITE_DEMO_ENGINEER_SWITCHER: "true", VITE_DEMO_WORKER_SWITCHER: "true" };

test("WASLA_TABLES covers all 29 SQL tables and seeded store passes referential audit", () => {
  assert.equal(Object.keys(WASLA_TABLES).length, 29);
  assert.deepEqual(ACCOUNT_STATUSES, ["Active", "Inactive", "Pending"]);
  assert.deepEqual(ROLE_SUBTYPES, ["Administrator", "Engineer", "Client", "Supplier", "Worker"]);

  const store = createSchemaDemoStore({ environment: DEV_ENV });
  assert.deepEqual(auditSchemaStoreIntegrity(store.snapshot()), []);
  assert.equal(resolveAccountRole(store.snapshot(), 3), "Engineer");
  assert.equal(resolveAccountRole(store.snapshot(), 11), "Worker");
});

test("schema preview seed and store fail closed outside verified local dev", () => {
  assert.throws(() => createSchemaSeed({ environment: PROD_ENV }), /restricted to local development/);
  assert.throws(() => createSchemaDemoStore({ environment: PROD_ENV }), /restricted to local development/);
  assert.throws(() => createSchemaDemoStore({}), /restricted to local development/);
});

test("account lifecycle enforces Active/Pending/Inactive and termination preserves historical records", () => {
  const store = createSchemaDemoStore({ environment: DEV_ENV });
  const before = buildDirectoryMap(store.snapshot());
  assert.equal(canAccountAuthenticate(before.get(11)), true);
  assert.equal(canAccountAccessOperationalDashboard(before.get(10), "Supplier"), false); // Pending
  assert.equal(canAccountAccessOperationalDashboard(before.get(14), "Worker"), false); // Inactive

  // Terminate active worker Tarek Zaki (User_ID = 11): status -> Inactive, Task_ID cleared, task & project preserved.
  const after = store.setAccountStatus(11, "Inactive");
  const directoryAfter = buildDirectoryMap(after);
  assert.equal(directoryAfter.get(11).accStatus, "Inactive");
  assert.equal(directoryAfter.get(11).worker.taskId, null);
  assert.equal(directoryAfter.get(11).worker.availability, false);
  assert.ok(after.projectTasks.some((t) => t.PT_ID === 101));
  assert.ok(after.projects.some((p) => p.P_ID === 101));
  assert.deepEqual(auditSchemaStoreIntegrity(after), []);

  // Reactivating unassigned Inactive worker restores Wavailability so engineers can assign them again.
  const reactivated = store.setAccountStatus(11, "Active");
  const directoryReactivated = buildDirectoryMap(reactivated);
  assert.equal(directoryReactivated.get(11).accStatus, "Active");
  assert.equal(directoryReactivated.get(11).worker.taskId, null);
  assert.equal(directoryReactivated.get(11).worker.availability, true);
  assert.doesNotThrow(() => store.assignWorkerTask(11, { taskId: 102, assignmentDate: "2026-11-27" }));
  assert.deepEqual(auditSchemaStoreIntegrity(store.snapshot()), []);
});

test("client and supplier registration reject Applicant and enforce Caddress / Stax_reg_no", () => {
  assert.throws(() => validateClientSignUp({ name: "Applicant User", email: "a@b.com", password: "Password12", type: "Applicant" }), /unsupported/);
  assert.throws(() => validateClientSignUp({ name: "Client", email: "c@b.com", password: "Password12", clientType: "Corporate", address: "Cairo" }), /Client type/);
  assert.throws(() => validateClientSignUp({ name: "Client", email: "c@b.com", password: "Password12", address: "" }), /Address is required/);
  assert.equal(validateClientSignUp({ name: "Nadia", email: "nadia@example.com", password: "Password12", address: "Maadi, Cairo" }).address, "Maadi, Cairo");

  assert.throws(() => validateSupplierSignUp({ name: "Steel Co", email: "s@b.com", password: "Password12", address: "Helwan" }), /Tax registration number/);
  assert.throws(() => validateSupplierSignUp({ name: "Steel Co", email: "s@b.com", password: "Password12", taxRegNo: "TX-1", address: "" }), /Supplier address/);
  const validSup = validateSupplierSignUp({ name: "Steel Co", email: "s@b.com", password: "Password12", taxRegNo: "TX-101", address: "Helwan" });
  assert.equal(validSup.taxRegNo, "TX-101");
});

test("worker holds single nullable Task_ID and respects availability for new assignments", () => {
  const store = createSchemaDemoStore({ environment: DEV_ENV });
  // Assigning already busy/unavailable worker 11 (Task_ID: 101) to a different task 102 rejects.
  assert.throws(() => store.assignWorkerTask(11, { taskId: 102, assignmentDate: "2026-11-27" }), /available/);

  // Releasing worker 11 makes worker eligible again, then assigning to task 102 replaces single Task_ID.
  store.assignWorkerTask(11, { taskId: null });
  let dir = buildDirectoryMap(store.snapshot());
  assert.equal(dir.get(11).worker.taskId, null);
  assert.equal(dir.get(11).worker.availability, true);

  store.assignWorkerTask(11, { taskId: 102, assignmentDate: "2026-11-27" });
  dir = buildDirectoryMap(store.snapshot());
  assert.equal(dir.get(11).worker.taskId, 102);

  // Worker view reflects single task or unassigned state cleanly.
  const snap = store.snapshot();
  const tarekView = mapWorkerAssignmentView(dir.get(11), snap.projectTasks, snap.projects, dir);
  const karimView = mapWorkerAssignmentView(dir.get(13), snap.projectTasks, snap.projects, dir);
  assert.equal(tarekView.assignedTask.id, 102);
  assert.equal(karimView.assignedTask, null);
  assert.equal(karimView.isReadOnly, true);
});

test("Main Engineer vs Task Supervisor scopes and On-hold read-only rule remain distinct", () => {
  const store = createSchemaDemoStore({ environment: DEV_ENV });
  const snap = store.snapshot();
  const p101 = mapProjectDto(snap.projects.find((p) => p.P_ID === 101));
  const p103 = mapProjectDto(snap.projects.find((p) => p.P_ID === 103));
  const t101 = snap.projectTasks.find((t) => t.PT_ID === 101);
  assert.equal(p101.leaderEngId, 3); // Omar Sami leads 101
  assert.equal(t101.Supervisor_eng_id, 4); // Lina Ali supervises T101 inside P101
  assert.equal(p103.isReadOnly, true);
  assert.throws(() => store.createTask({ projectId: 103, name: "Extra work", startDate: "2026-11-27", deadlineDate: "2026-11-30", supervisorEngId: 3 }), /On hold/);
});

test("SiteInspection is for a project or a work request (never both, never neither)", () => {
  assert.throws(() => validateSiteInspectionInput({
    projectId: null,
    condEngineerId: 3,
    assignmentDate: "2026-11-27",
    date: "2026-11-28T10:00:00Z",
    description: "Check",
    estimatedCost: 500,
  }), /project \(P_ID\) or a work request/);
  const base = { condEngineerId: 3, assignmentDate: "2026-11-27", date: "2026-11-28T10:00:00Z", description: "Column check", estimatedCost: 1500 };
  const forProject = validateSiteInspectionInput({ ...base, projectId: 101 });
  assert.equal(forProject.projectId, 101);
  assert.equal("workRequestId" in forProject, false);
  const forRequest = validateSiteInspectionInput({ ...base, workRequestId: 10 });
  assert.equal(forRequest.workRequestId, 10);
  assert.equal("projectId" in forRequest, false);
  // A project and a work request together is refused.
  assert.throws(() => validateSiteInspectionInput({ ...base, projectId: 101, workRequestId: 10 }), /not both/);
});

test("Inventory, Procurement and Payment validators enforce exact schema boundaries", () => {
  // ProjectStock consumption cannot exceed Allocated_Quantity
  assert.throws(() => validateProjectStockConsumption({ projectId: 101, materialCode: "ST-016", consumedQuantity: 40 }, { Allocated_Quantity: 36, Consumed_Quantity: 14 }), /exceed allocated/);
  assert.equal(validateProjectStockConsumption({ projectId: 101, materialCode: "ST-016", delta: 4 }, { Allocated_Quantity: 36, Consumed_Quantity: 14 }).consumedQuantity, 18);

  // ProjectMaterialRequest validates date order and positive line quantities
  assert.throws(() => validateProjectMaterialRequestInput({
    projectId: 101, priority: "High", date: "2026-11-27", neededByDate: "2026-11-20",
    items: [{ materialCode: "ST-016", quantity: 5 }],
  }), /Needed-by date/);

  // CompanyMaterialRequest forbids requested quantity on lines
  assert.throws(() => validateCompanyMaterialRequestInput({
    warehouseId: 1, adminId: 1, issueDate: "2026-11-27",
    items: [{ materialCode: "ST-016", targetUnitPrice: 41000, qty: 20 }],
  }), /do not support requested quantities/);
  assert.equal(validateCompanyMaterialRequestInput({
    warehouseId: 1, adminId: 1, issueDate: "2026-11-27",
    items: [{ materialCode: "ST-016", targetUnitPrice: 41000 }],
  }).items[0].targetUnitPrice, 41000);

  // SupplierOffer validates Qty > 0, Unit_Price >= 0, SOvalidity_days >= 0 & maps totals cleanly
  assert.throws(() => validateSupplierOfferInput({ supplierId: 8, companyMaterialRequestId: 36, validityDays: -1, items: [{ materialCode: "ST-016", qty: 10, unitPrice: 40000 }] }), /validity days/);
  const mappedOffer = mapSupplierOfferDto({
    SO_ID: 41, SOsubmission_date: "2026-11-25T10:00:00Z", SOstatus: "Submitted", SOvalidity_days: 7, Supplier_id: 8, Company_material_request_id: 36,
    items: [{ Material_code: "ST-016", Qty: 20, Unit_Price: 42000 }],
  }, [], { today: "2026-11-27" });
  assert.equal(mappedOffer.totalAmount, 840000);
  assert.equal(mappedOffer.validUntilDate, "2026-12-02");

  // MaterialTransfer requires non-identical valid endpoints
  assert.throws(() => validateMaterialTransferInput({ type: "Project to Project", adminId: 1, sourceProjectId: 101, destinationProjectId: 101, items: [{ materialCode: "ST-016", quantity: 2 }] }), /must differ/);

  // A supplier payment (recorded by an admin) requires SupplierOffer and Administrator
  assert.throws(() => validatePaymentInput({ payRef: "PAY-1", amount: 1000, date: "2026-11-27", adminId: 2 }), /Supplier offer/);
  assert.deepEqual(validatePaymentInput({ payRef: "PAY-9", amount: 5000, date: "2026-11-27", supplierOfferId: 42, adminId: 2 }), { payRef: "PAY-9", amount: 5000, date: "2026-11-27", validationLink: null, supplierOfferId: 42, adminId: 2 });
  assert.throws(() => validatePaymentInput({ payRef: "PAY-9", amount: 5000, date: "2026-11-27", supplierOfferId: 42, adminId: 2, projectId: 101 }), /not linked to a project/);
  assert.throws(() => validatePaymentInput({ kind: "client", payRef: "PAY-9", amount: 5, date: "2026-11-27", adminId: 2, projectId: 101 }), /recorded by the client/);
  assert.throws(() => validatePaymentInput({ payRef: "PAY-9", amount: 5, date: "2999-01-01", supplierOfferId: 42, adminId: 2 }), /future/);
  // A client payment (recorded by the client) has no offer and no admin, and always names its project
  const clientPayment = { payRef: "PAY-C", amount: 9000, date: "2026-11-27", projectId: "101" };
  assert.deepEqual(validateClientPaymentInput(clientPayment), { payRef: "PAY-C", amount: 9000, date: "2026-11-27", validationLink: null, projectId: 101 });
  assert.throws(() => validateClientPaymentInput({ ...clientPayment, projectId: "" }), /Choose the project/);
  assert.throws(() => validateClientPaymentInput({ ...clientPayment, supplierOfferId: 42 }), /no supplier offer/);

  // ClientQuotation date bounds & Project completion bounds
  assert.throws(() => validateClientQuotationInput({ workRequestId: 15, issueDate: "2026-11-27", validUntilDate: "2026-11-20", proposedTotalAmount: 100 }), /validity date/);
  assert.throws(() => validateProjectInput({
    clientQuotationId: 5, name: "X", location: "Y", approvedBudget: 1000,
    startDate: "2026-11-27", targetDate: "2026-12-10", completionPercent: 101, leaderEngId: 3, assignmentDate: "2026-11-27",
  }), /0 and 100/);
  assert.throws(() => validateProjectTaskInput({
    projectId: 101, name: "X", startDate: "2026-11-27", deadlineDate: "2026-11-20", supervisorEngId: 3,
  }), /deadline/);
  const task = { projectId: 101, name: "X", startDate: "2026-11-20", deadlineDate: "2026-11-27", supervisorEngId: 3 };
  assert.equal(validateProjectTaskInput(task).taskStatus, "In progress");
  assert.throws(() => validateProjectTaskInput({ ...task, taskStatus: "Pending" }), /In progress or Completed/);
});

test("Messages derive presentation threads and enforce required Msubject; Complaints validate fields", () => {
  assert.throws(() => validateMessageInput({ senderId: 1, recipientId: 5, subject: " ", body: "Hello" }), /subject is required/);
  assert.throws(() => validateComplaintInput({ compUserId: 6, subject: "", body: "Gate blocked" }), /Complaint subject/);

  const store = createSchemaDemoStore({ environment: DEV_ENV });
  const snap = store.snapshot();
  const dir = buildDirectoryMap(snap);
  const threads = groupMessagesIntoThreads(snap.messages, 11, dir);
  assert.equal(threads.length, 1);
  assert.equal(threads[0].contact, "Lina Ali");
  assert.equal(threads[0].messages.length, 2);
  assert.equal(threads[0].messages[0].subject, "Slab reinforcement inspection alignment");
});

test("the Super Admin creates General or Material admin accounts only", () => {
  const base = { name: " Laila ", email: "Laila@Wasla.test", password: "Secret12345", phone: "", salary: "9000", title: "Material Admin" };
  assert.deepEqual(validateStaffInput({ ...base, role: "Administrator" }), {
    role: "Administrator",
    name: "Laila",
    email: "Laila@Wasla.test",
    password: "Secret12345",
    phone: null,
    administrator: { title: "Material Admin", salary: 9000 },
  });
  assert.equal(validateStaffInput({ ...base, title: "General Admin" }).administrator.title, "General Admin");
  for (const title of ["Super Admin", "Accountant", ""]) {
    assert.throws(() => validateStaffInput({ ...base, title }), /General Admin or Material Admin/);
  }
  for (const role of ["Engineer", "Worker", "Client"]) {
    assert.throws(() => validateStaffInput({ ...base, role }), /Only administrator accounts/);
  }
  assert.throws(() => validateStaffInput({ ...base, salary: "" }), /salary/);
  assert.throws(() => validateStaffInput({ ...base, password: "short" }), /Initial password/);
});

test("validateInspectionConfirmation builds the confirm body and keeps the project optional", () => {
  assert.deepEqual(validateInspectionConfirmation({ condEngineerId: "4", assignmentDate: "2026-12-05", estimatedCost: "0" }), {
    condEngineerId: 4,
    assignmentDate: "2026-12-05",
    estimatedCost: 0,
  });
  assert.equal(validateInspectionConfirmation({ condEngineerId: 4, assignmentDate: "2026-12-05", estimatedCost: 10, projectId: 7 }).projectId, 7);
  assert.throws(() => validateInspectionConfirmation({ condEngineerId: 0, assignmentDate: "2026-12-05", estimatedCost: 1 }), /Conducting engineer/);
  assert.throws(() => validateInspectionConfirmation({ condEngineerId: 4, assignmentDate: "05/12/2026", estimatedCost: 1 }), /Assignment date/);
  assert.throws(() => validateInspectionConfirmation({ condEngineerId: 4, assignmentDate: "2026-12-05", estimatedCost: -1 }), /Estimated cost/);
  assert.throws(() => validateInspectionConfirmation({ condEngineerId: 4, assignmentDate: "2026-12-05", estimatedCost: 1, projectId: "x" }), /Project/);
});

test("a new warehouse needs a name, an address and a capacity above 0; the phone is optional", () => {
  assert.deepEqual(validateWarehouseInput({ name: " North depot ", address: "Obour", capacity: "2500.125", phone: "" }), {
    name: "North depot",
    address: "Obour",
    capacity: 2500.125,
    phone: null,
  });
  assert.throws(() => validateWarehouseInput({ name: "", address: "Obour", capacity: 10 }), /Warehouse name is required/);
  assert.throws(() => validateWarehouseInput({ name: "N", address: " ", capacity: 10 }), /Address is required/);
  assert.throws(() => validateWarehouseInput({ name: "N", address: "A", capacity: "0" }), /Capacity must be greater than 0/);
  assert.throws(() => validateWarehouseInput({ name: "N", address: "A", capacity: "1.0001" }), /3 decimal places/);
  assert.throws(() => validateWarehouseInput({ name: "N", address: "A", capacity: 5, phone: "call me" }), /Phone can use digits/);

  // The demo store adds it last, with no stock.
  const store = createSchemaDemoStore({ environment: DEV_ENV });
  const before = store.snapshot().warehouses.length;
  const snap = store.createWarehouse({ name: "North depot", address: "Obour", capacity: 300 });
  assert.equal(snap.warehouses.length, before + 1);
  assert.deepEqual(snap.warehouses.at(-1), { WAR_ID: Math.max(...snap.warehouses.map((w) => w.WAR_ID)), WARname: "North depot", WARaddress: "Obour", WARcapacity: 300, WARphone: null });
});
