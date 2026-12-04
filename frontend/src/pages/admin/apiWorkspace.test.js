// These tests verify the API → admin workspace adapter and which admin actions reach the server.
import test from "node:test";
import assert from "node:assert/strict";
import {
  mapCompanyMaterialRequestDto,
  mapComplaintDto,
  mapMaterialDto,
  mapPaymentDto,
  mapProjectDto,
  mapSiteInspectionDto,
  mapUserAccountDto,
  mapWarehouseDto,
  mapWorkRequestDto,
  groupMessagesIntoThreads,
  mapMessageDto,
} from "../../services/api/mappers.js";
import {
  adminProfileFor,
  buildAdminWorkspace,
  dispatchAdminCommand,
  inspectionInputFrom,
  localDay,
  materialRequestInputFrom,
} from "./apiWorkspace.js";

const me = mapUserAccountDto({ userId: 1, name: "Nour Hassan", email: "n@w.test", accStatus: "Active", role: "Administrator", administrator: { title: "CEO", department: "Executive", salary: 1 } });
const engineer = mapUserAccountDto({ userId: 2, name: "Omar Sami", email: "o@w.test", accStatus: "Active", role: "Engineer", engineer: { specialization: "Structural", yearsOfExp: 9, salary: 5 } });
const supplier = mapUserAccountDto({ userId: 3, name: "Cairo Stoneworks", email: "s@w.test", accStatus: "Pending", createdAt: "2026-01-04T10:00:00.000Z", role: "Supplier", supplier: { taxRegNo: "TAX-9", rating: null, address: "Tora" } });

function sampleData() {
  return {
    users: [me, engineer, supplier],
    workRequests: [mapWorkRequestDto({ id: 9, title: "Tower", siteAddress: "Cairo", status: "Approved", clientId: 5, clientName: "Northline" })],
    projects: [mapProjectDto({ id: 7, name: "Alpha", location: "Cairo", approvedBudget: 100, status: "In progress", completionPercent: 40, startDate: "2026-01-01", targetDate: "2026-06-01", actualEndDate: null, leaderEngId: 2, assignmentDate: "2026-01-01", clientQuotationId: 3 })],
    inspections: [mapSiteInspectionDto({ id: 4, date: "2026-02-01T09:00:00.000Z", description: "Slab", notes: null, estimatedCost: 450, status: "Scheduled", condEngineerId: 2, assignmentDate: "2026-01-20", projectId: 7, workRequestIds: [9] })],
    materials: [mapMaterialDto({ code: "ST-016", name: "Steel", unitOfMeasure: "t" })],
    warehouses: [mapWarehouseDto({ id: 1, name: "Central", address: "East Cairo", capacity: 5000, phone: null })],
    companyRequests: [mapCompanyMaterialRequestDto({ id: 5, issueDate: "2026-01-15", closingDate: null, status: "Open", adminId: 1, warehouseId: 1, items: [{ materialCode: "ST-016", targetUnitPrice: 415.25 }] })],
    payments: [mapPaymentDto({ payRef: "PAY-1", amount: 800, date: "2026-01-20T10:00:00.000Z", status: "Verified", validationLink: null, supplierOfferId: 6, adminId: 1, verificationDate: "2026-01-21T10:00:00.000Z", projectId: 7 })],
    complaints: [mapComplaintDto({ id: 8, subject: "Dock delay", body: "Waited", sentDate: "2026-01-05T10:00:00.000Z", status: "Open", compUserId: 3 })],
    conversations: groupMessagesIntoThreads(
      [mapMessageDto({ id: 11, subject: "Pour", body: "Confirm?", sentTime: "2026-01-02T09:00:00.000Z", senderId: 2, recipientId: 1 }), mapMessageDto({ id: 12, subject: "Pour", body: "Yes", sentTime: "2026-01-02T11:00:00.000Z", senderId: 1, recipientId: 2 })],
      1,
    ),
  };
}

test("builds the workspace shape the admin panels read, with names instead of IDs", () => {
  const db = buildAdminWorkspace(sampleData(), adminProfileFor(me));

  assert.deepEqual(db.projects[0], {
    id: "PR-07", numericId: 7, name: "Alpha", client: "—", status: "In progress", completion: 40, engineer: "Omar Sami",
    location: "Cairo", start: "2026-01-01", end: "2026-06-01", actualEnd: null, assignmentDate: "2026-01-01", budget: 100, quotation: "CQ-03",
  });
  assert.equal(db.inspections[0].project, "PR-07");
  assert.equal(db.inspections[0].engineer, "Omar Sami");
  assert.equal(db.inspections[0].workRequestId, "WR-09");
  assert.match(db.inspections[0].date, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(db.companyRequests[0], {
    id: "CMR-05", warehouse: "Central", warehouseId: 1, issueDate: "2026-01-15", closingDate: null, status: "Open",
    code: "ST-016", target: 415.25, items: [{ code: "ST-016", target: 415.25 }], date: "2026-01-15", requestedBy: "Nour Hassan",
  });
  assert.deepEqual(db.materials, [{ code: "ST-016", name: "Steel", unit: "t" }]);
  assert.deepEqual(db.workRequests, [{ id: 9, ref: "WR-09", title: "Tower", client: "Northline", status: "Approved" }]);

  // Every collection the panels touch exists, and nothing falls back to demo data.
  for (const key of ["tasks", "supplierOffers", "quotations", "stocks", "requests"]) assert.deepEqual(db[key], []);
});

test("turns payments, complaints and pending accounts into review records", () => {
  const db = buildAdminWorkspace(sampleData(), adminProfileFor(me));
  const byKind = Object.groupBy(db.records, (r) => r.kind);

  assert.equal(byKind.payment[0].id, "PAY-1");
  assert.equal(byKind.payment[0].project, "PR-07");
  assert.equal(byKind.payment[0].reviewer, "Nour Hassan");
  assert.equal(byKind.payment[0].supplierOfferId, "SO-06");
  assert.equal(byKind.complaint[0].who, "Cairo Stoneworks");
  assert.equal(byKind.complaint[0].status, "Open");
  assert.deepEqual(
    { id: byKind.account[0].id, userId: byKind.account[0].userId, role: byKind.account[0].role, status: byKind.account[0].status },
    { id: "ACC-3", userId: 3, role: "Supplier", status: "Pending" },
  );
  assert.equal(byKind.account[0].fields["Tax registration"], "TAX-9");
});

test("shows each conversation once, addressed between the admin and the other person", () => {
  const db = buildAdminWorkspace(sampleData(), adminProfileFor(me));
  assert.equal(db.messages.length, 1);
  const [conversation] = db.messages;
  assert.equal(conversation.from, "Omar Sami");
  assert.equal(conversation.to, "Nour Hassan");
  assert.deepEqual(conversation.thread.map((m) => [m.from, m.to, m.text]), [
    ["Omar Sami", "Nour Hassan", "Confirm?"],
    ["Nour Hassan", "Omar Sami", "Yes"],
  ]);
});

test("derives the admin profile from the signed-in account", () => {
  assert.deepEqual(adminProfileFor(me), { name: "Nour Hassan", role: "CEO", initials: "NH", groups: null });
  const finance = mapUserAccountDto({ userId: 9, name: "Dina Amin", role: "Administrator", administrator: { title: "Finance", department: "Finance", salary: 1 } });
  assert.deepEqual(adminProfileFor(finance).groups, ["Finance"]);
});

function fakeApi() {
  const calls = [];
  const record = (name) => async (...args) => calls.push([name, ...args]);
  return {
    calls,
    api: {
      updateAccountStatus: record("updateAccountStatus"),
      updateComplaintStatus: record("updateComplaintStatus"),
      verifyPayment: record("verifyPayment"),
      sendMessage: record("sendMessage"),
      createInspection: record("createInspection"),
      createCompanyMaterialRequest: record("createCompanyMaterialRequest"),
    },
  };
}

test("sends account, complaint and payment decisions to the server", async () => {
  const db = buildAdminWorkspace(sampleData(), adminProfileFor(me));
  const { api, calls } = fakeApi();
  const complaintRef = db.records.find((r) => r.kind === "complaint").id;

  assert.equal(await dispatchAdminCommand({ id: "ACC-3", action: "Activate" }, db, api), "Cairo Stoneworks set to Active.");
  assert.equal(await dispatchAdminCommand({ action: "setAccountStatus", id: 2, status: "Inactive" }, db, api), "Account #2 set to Inactive.");
  assert.equal(await dispatchAdminCommand({ id: complaintRef, action: "Resolve" }, db, api), `${complaintRef} resolved.`);
  assert.equal(await dispatchAdminCommand({ id: "PAY-1", action: "Verify" }, db, api), "Payment PAY-1 verified.");
  assert.deepEqual(calls, [
    ["updateAccountStatus", 3, "Active"],
    ["updateAccountStatus", 2, "Inactive"],
    ["updateComplaintStatus", 8, "Resolved"],
    ["verifyPayment", "PAY-1"],
  ]);
});

test("replies to a conversation by messaging its counterparty", async () => {
  const db = buildAdminWorkspace(sampleData(), adminProfileFor(me));
  const { api, calls } = fakeApi();

  assert.equal(await dispatchAdminCommand({ action: "sendMessage", id: "THREAD-2", subject: "", text: "On my way" }, db, api), "Message sent to Omar Sami.");
  assert.deepEqual(calls, [["sendMessage", { recipientId: 2, subject: "Pour", body: "On my way" }]]);
  assert.throws(() => dispatchAdminCommand({ action: "sendMessage", id: "THREAD-99", text: "hi" }, db, api), /no longer available/);
});

test("schedules inspections and issues material requests", async () => {
  const db = buildAdminWorkspace(sampleData(), adminProfileFor(me));
  const { api, calls } = fakeApi();
  const inspection = { projectId: 7, condEngineerId: 2 };
  const request = { warehouseId: 1, items: [] };

  assert.equal(await dispatchAdminCommand({ action: "scheduleInspection", input: inspection }, db, api), "Inspection scheduled.");
  assert.equal(await dispatchAdminCommand({ action: "issueMaterialRequest", input: request }, db, api), "Material request issued.");
  assert.deepEqual(calls, [["createInspection", inspection], ["createCompanyMaterialRequest", request]]);
});

test("saves nothing for read receipts and refuses actions the server cannot do yet", async () => {
  const db = buildAdminWorkspace(sampleData(), adminProfileFor(me));
  const { api, calls } = fakeApi();

  assert.equal(await dispatchAdminCommand({ action: "readMessage", id: "THREAD-2" }, db, api), null);
  // Rejecting a payment waits for BD-01.
  assert.throws(() => dispatchAdminCommand({ id: "PAY-1", action: "Reject" }, db, api), /isn't available on the server yet/);
  assert.throws(() => dispatchAdminCommand({ id: "CQ-03", action: "Create project" }, db, api), /isn't available/);
  assert.equal(calls.length, 0);
});

test("localDay keeps DATE strings and converts timestamps to a local calendar day", () => {
  assert.equal(localDay("2026-03-04"), "2026-03-04");
  assert.equal(localDay(null), null);
  assert.equal(localDay("not a date"), null);
  assert.match(localDay("2026-03-04T10:00:00.000Z"), /^2026-03-0[345]$/);
});

test("turns the schedule-inspection form into the ADM-006 body", () => {
  const input = inspectionInputFrom({
    projectId: "7",
    condEngineerId: "2",
    when: "2026-03-05T09:30",
    assignmentDate: "2026-03-01",
    estimatedCost: "1250.5",
    description: "  Column check ",
    notes: "   ",
  }, ["9", "9", "12"]);
  assert.deepEqual(input, {
    projectId: 7,
    condEngineerId: 2,
    assignmentDate: "2026-03-01",
    date: new Date("2026-03-05T09:30").toISOString(),
    description: "Column check",
    notes: null,
    estimatedCost: 1250.5,
    workRequestIds: [9, 12],
  });
  assert.throws(() => inspectionInputFrom({ when: "" }), /date and time/);
});

test("turns the material-request form into the ADM-012 body", () => {
  const lines = [{ key: 1, code: "ST-016", price: "400" }, { key: 2, code: "CM-042", price: "11.5" }];
  assert.deepEqual(materialRequestInputFrom({ warehouseId: "1", issueDate: "2026-03-01", closingDate: "" }, lines), {
    warehouseId: 1,
    issueDate: "2026-03-01",
    closingDate: null,
    items: [{ materialCode: "ST-016", targetUnitPrice: 400 }, { materialCode: "CM-042", targetUnitPrice: 11.5 }],
  });
});
