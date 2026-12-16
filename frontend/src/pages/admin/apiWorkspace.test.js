// These tests verify the API → admin workspace adapter and which admin actions reach the server.
import test from "node:test";
import { quantityText } from "./movementModel.js";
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
  mapClientQuotationDto,
  mapProjectTaskDto,
  mapSupplierOfferDto,
  mapWarehouseStockDto,
  mapProjectStockDto,
  mapProjectMaterialRequestDto,
  mapMaterialTransferDto,
  mapMovementSuggestionsDto,
  groupMessagesIntoThreads,
  mapMessageDto,
} from "../../services/api/mappers.js";
import {
  adminProfileFor,
  buildAdminWorkspace,
  dispatchAdminCommand,
  inspectionConfirmationFrom,
  inspectionInputFrom,
  localDay,
  materialRequestInputFrom,
  paymentInputFrom,
  projectInputFrom,
  projectPatchFrom,
  quotationInputFrom,
  transferInputFrom,
  workerAssignmentInputFrom,
} from "./apiWorkspace.js";
import {
  actions,
  canSeeRecord,
  defaultPaymentFilter,
  paymentsWithStatus,
  pending,
  profiles,
  safeExternalUrl,
} from "./operations.js";

const me = mapUserAccountDto({ userId: 1, name: "Nour Hassan", email: "n@w.test", accStatus: "Active", role: "Administrator", administrator: { title: "Super Admin", salary: 1 } });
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
    quotations: [
      mapClientQuotationDto({ id: 3, issueDate: "2026-01-02", validUntilDate: "2026-02-02", proposedTotalAmount: 100, summary: "Base", decisionStatus: "Accepted", adminId: 1, workRequestId: 9 }),
      mapClientQuotationDto({ id: 4, issueDate: "2026-01-03", validUntilDate: "2026-02-03", proposedTotalAmount: 120, summary: null, decisionStatus: "Pending", adminId: 1, workRequestId: 9 }),
    ],
    tasks: [mapProjectTaskDto({ id: 21, name: "Pour", description: null, startDate: "2026-01-10", deadlineDate: "2026-01-20", taskStatus: "In progress", supervisorEngId: 2, projectId: 7, assignedWorkers: [{ userId: 30, name: "Tarek", skills: "Formwork", availability: false, assignmentDate: "2026-01-12" }] })],
    supplierOffers: [mapSupplierOfferDto({ id: 6, submissionDate: "2026-01-16T10:00:00.000Z", status: "Submitted", validityDays: 7, supplierId: 3, companyMaterialRequestId: 5, items: [{ materialCode: "CM-042", qty: 20, unitPrice: 11.75 }, { materialCode: "ST-016", qty: 10, unitPrice: 400 }] })],
    warehouseStock: [mapWarehouseStockDto({ warehouseId: 1, materialCode: "ST-016", availableQuantity: 45 })],
    projectStock: [mapProjectStockDto({ projectId: 7, materialCode: "ST-016", allocatedQuantity: 10, consumedQuantity: 4, remainingQuantity: 6 })],
    projectRequests: [mapProjectMaterialRequestDto({ id: 2, status: "Pending", priority: "High", date: "2026-01-20", notes: null, neededByDate: "2026-01-30", projectId: 7, items: [{ materialCode: "ST-016", quantity: 12 }] })],
    transfers: [mapMaterialTransferDto({ id: 8, date: "2026-01-22T10:00:00.000Z", status: "Pending", type: "Warehouse to Project", adminId: 1, details: { sourceProjectId: null, destinationProjectId: 7, involvedWarehouseId: 1 }, items: [{ materialCode: "ST-016", quantity: 4 }] })],
  };
}

test("builds the workspace shape the admin panels read, with names instead of IDs", () => {
  const db = buildAdminWorkspace(sampleData(), adminProfileFor(me));

  assert.deepEqual(db.projects[0], {
    id: "PR-07", numericId: 7, name: "Alpha", client: "Northline", status: "In progress", completion: 40, engineer: "Omar Sami", leaderEngId: 2,
    location: "Cairo", start: "2026-01-01", end: "2026-06-01", actualEnd: null, assignmentDate: "2026-01-01", budget: 100, quotation: "CQ-03",
  });
  assert.equal(db.inspections[0].project, "PR-07");
  assert.equal(db.inspections[0].engineer, "Omar Sami");
  assert.deepEqual(db.inspections[0].workRequests, ["WR-09"]);
  assert.match(db.inspections[0].date, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(db.companyRequests[0], {
    id: "CMR-05", warehouse: "Central", warehouseId: 1, issueDate: "2026-01-15", closingDate: null, status: "Open",
    code: "ST-016", target: 415.25, items: [{ code: "ST-016", target: 415.25 }], date: "2026-01-15", requestedBy: "Nour Hassan",
    reviewId: "OFR-05",
  });
  assert.deepEqual(db.materials, [{ code: "ST-016", name: "Steel", unit: "t" }]);
  // WR-09's accepted quotation became PR-07, so it already has a project.
  assert.deepEqual(db.workRequests, [{ id: 9, ref: "WR-09", title: "Tower", client: "Northline", status: "Approved", project: "PR-07" }]);

});

test("maps quotations, tasks, offers, stock, project requests and transfers into the panels' shape", () => {
  const db = buildAdminWorkspace(sampleData(), adminProfileFor(me));

  assert.deepEqual(db.quotations.map((q) => [q.id, q.name, q.client, q.status, q.project, q.requestId]), [
    ["CQ-03", "Tower", "Northline", "Accepted", "PR-07", "WR-09"],
    ["CQ-04", "Tower", "Northline", "Pending", null, "WR-09"],
  ]);
  assert.deepEqual(db.tasks[0], {
    id: "PT-21", numericId: 21, project: "PR-07", name: "Pour", description: null, supervisor: "Omar Sami",
    worker: "Tarek", workers: ["Tarek"], start: "2026-01-10", due: "2026-01-20", assigned: "2026-01-12", status: "In progress", done: false,
  });
  // A two-line offer becomes one comparable row per material.
  assert.deepEqual(db.supplierOffers.map((o) => [o.id, o.requestId, o.supplier, o.code, o.qty, o.price, o.status]), [
    ["SO-06/CM-042", "CMR-05", "Cairo Stoneworks", "CM-042", 20, 11.75, "Submitted"],
    ["SO-06/ST-016", "CMR-05", "Cairo Stoneworks", "ST-016", 10, 400, "Submitted"],
  ]);
  assert.equal(db.supplierOffers[0].valid, "2026-01-23");
  assert.deepEqual(db.stocks, [
    { site: "Central", warehouseId: 1, code: "ST-016", availableQuantity: 45 },
    { site: "PR-07", projectId: 7, code: "ST-016", allocated: 10, consumed: 4 },
  ]);
  assert.deepEqual(db.requests[0], {
    id: "PMR-02", numericId: 2, project: "PR-07", priority: "High", status: "Pending", date: "2026-01-20", neededBy: "2026-01-30",
    notes: null, code: "ST-016", qty: 12, items: [{ code: "ST-016", qty: 12, covered: 0, delivered: 0, shortage: 0 }],
  });
  const transfer = db.records.find((r) => r.kind === "transfer");
  assert.equal(transfer.id, "MT-08");
  assert.equal(transfer.who, "Central → Alpha");
  assert.deepEqual([transfer.mtId, transfer.from, transfer.to, transfer.code, transfer.qty, transfer.status], [8, "Central", "PR-07", "ST-016", 4, "Pending"]);
  // A request with a Submitted offer gets an offer review waiting for a decision.
  const offer = db.records.find((r) => r.kind === "offer");
  assert.deepEqual([offer.id, offer.who, offer.status, offer.offer], ["OFR-05", "CMR-05", "Pending", undefined]);
  const work = db.records.find((r) => r.kind === "work");
  assert.deepEqual([work.id, work.who, work.status, work.fields["Site address"]], ["WR-09", "Northline", "Approved", "Cairo"]);
});

test("sends transfer, offer and material-request decisions to the server", async () => {
  const db = buildAdminWorkspace(sampleData(), adminProfileFor(me));
  const { api, calls } = fakeApi();

  assert.equal(await dispatchAdminCommand({ id: "MT-08", action: "Approve" }, db, api), "Transfer MT-08 approved.");
  assert.equal(await dispatchAdminCommand({ id: "MT-08", action: "Complete transfer" }, db, api), "Transfer MT-08 completed.");
  assert.equal(await dispatchAdminCommand({ id: "MT-08", action: "Reject" }, db, api), "Transfer MT-08 rejected.");
  // The admin picks the whole offer (SO-06, both its material lines), never one material line.
  assert.equal(
    await dispatchAdminCommand({ id: "OFR-05", action: "Select offer", offer: "SO-06" }, db, api),
    "Cairo Stoneworks's offer SO-06 accepted; the other offers on CMR-05 were rejected and it is awarded.",
  );
  assert.throws(() => dispatchAdminCommand({ id: "OFR-05", action: "Select offer", offer: "SO-06/ST-016" }, db, api), /Choose an offer first/);
  assert.equal(await dispatchAdminCommand({ id: "OFR-05", action: "Reject", offer: "SO-06" }, db, api), "Cairo Stoneworks's offer SO-06 rejected.");
  assert.throws(() => dispatchAdminCommand({ id: "OFR-05", action: "Reject" }, db, api), /Choose the offer to reject/);
  assert.equal(await dispatchAdminCommand({ action: "setRequestStatus", pmrId: 2, status: "Rejected" }, db, api), "PMR-02 rejected.");
  assert.deepEqual(calls, [
    ["setTransferStatus", 8, "Approved"],
    ["setTransferStatus", 8, "Completed"],
    ["setTransferStatus", 8, "Rejected"],
    ["decideSupplierOffer", 6, "Accepted"],
    ["decideSupplierOffer", 6, "Rejected"],
    ["setRequestStatus", 2, "Rejected"],
  ]);
});

test("creates and updates projects, transfers and payments", async () => {
  const db = buildAdminWorkspace(sampleData(), adminProfileFor(me));
  const { api, calls } = fakeApi();

  assert.equal(await dispatchAdminCommand({ action: "createProject", input: { clientQuotationId: 3 } }, db, api), "Project PR-08 created.");
  assert.equal(await dispatchAdminCommand({ action: "updateProject", projectId: 7, input: { status: "On hold" } }, db, api), "Project PR-07 updated.");
  assert.equal(await dispatchAdminCommand({ action: "createTransfer", input: { type: "Project to Project" } }, db, api), "Transfer MT-09 created and waiting for approval.");
  assert.equal(await dispatchAdminCommand({ action: "recordPayment", input: { payRef: "PAY-2" } }, db, api), "Payment PAY-2 recorded and waiting for verification.");
  assert.deepEqual(calls.map((c) => c[0]), ["createProject", "updateProject", "createTransfer", "recordPayment"]);
  assert.deepEqual(calls[1], ["updateProject", 7, { status: "On hold" }]);
});

test("builds project, transfer and payment bodies from form values", () => {
  const values = { clientQuotationId: "3", name: " Tower ", location: "Cairo", approvedBudget: "100", startDate: "2026-03-01", targetDate: "2026-09-01", leaderEngId: "2", assignmentDate: "2026-03-01" };
  assert.deepEqual(projectInputFrom(values), { ...values, clientQuotationId: 3, name: "Tower", approvedBudget: 100, leaderEngId: 2 });

  const db = buildAdminWorkspace(sampleData(), adminProfileFor(me));
  const project = db.projects[0];
  // Only what changed is sent; nothing changed is refused before reaching the server.
  assert.deepEqual(projectPatchFrom({ leaderEngId: "2", targetDate: "2026-07-01", status: "In progress" }, project), { targetDate: "2026-07-01" });
  assert.throws(() => projectPatchFrom({ leaderEngId: "2", targetDate: project.end, status: project.status }, project), /Change the leader/);

  // Ends the type doesn't use are dropped even when the form still holds them.
  assert.deepEqual(
    transferInputFrom({ type: "Warehouse to Project", sourceProjectId: "7", destinationProjectId: "7", involvedWarehouseId: "1" }, [{ code: "ST-016", qty: "2.5" }]),
    { type: "Warehouse to Project", sourceProjectId: null, destinationProjectId: 7, involvedWarehouseId: 1, items: [{ materialCode: "ST-016", quantity: 2.5 }] },
  );
  assert.throws(() => transferInputFrom({ type: "Sideways" }, []), /transfer type/);

  assert.deepEqual(
    paymentInputFrom({ payRef: " PAY-9 ", amount: "800", date: "2026-03-01", supplierOfferId: "6", validationLink: " " }),
    { payRef: "PAY-9", amount: 800, date: "2026-03-01", supplierOfferId: 6, validationLink: null },
  );
});

test("turns payments, complaints and pending accounts into review records", () => {
  const db = buildAdminWorkspace(sampleData(), adminProfileFor(me));
  const byKind = Object.groupBy(db.records, (r) => r.kind);

  assert.equal(byKind.payment[0].id, "PAY-1");
  assert.equal(byKind.payment[0].project, "PR-07");
  // A supplier payment: the admin recorded it, the offer's supplier verified it.
  assert.equal(byKind.payment[0].fields["Recorded by"], "Nour Hassan");
  assert.equal(byKind.payment[0].reviewer, byKind.payment[0].who);
  assert.equal(byKind.payment[0].decider, "supplier");
  assert.equal(byKind.payment[0].supplierOfferId, "SO-06");
  assert.equal(byKind.payment[0].paymentKind, "supplier");
  assert.equal(byKind.complaint[0].who, "Cairo Stoneworks");
  assert.equal(byKind.complaint[0].status, "Open");
  assert.deepEqual(
    { id: byKind.account[0].id, userId: byKind.account[0].userId, role: byKind.account[0].role, status: byKind.account[0].status },
    { id: "ACC-3", userId: 3, role: "Supplier", status: "Pending" },
  );
  assert.equal(byKind.account[0].fields["Tax registration"], "TAX-9");
});

const clientPaymentDto = { payRef: "PAY-C1", kind: "client", amount: 120000, date: "2026-01-25T10:00:00.000Z", status: "Pending", validationLink: null, supplierOfferId: null, adminId: null, verificationDate: null, projectId: 7 };

test("maps a client payment to its project's client, with no supplier offer", () => {
  const data = sampleData();
  data.payments.push(mapPaymentDto(clientPaymentDto));
  const db = buildAdminWorkspace(data, adminProfileFor(me));
  const record = db.records.find((r) => r.id === "PAY-C1");
  assert.deepEqual(
    [record.kind, record.paymentKind, record.title, record.who, record.project, record.supplierOfferId, record.decider],
    ["payment", "client", "Verify client payment", "Northline", "PR-07", undefined, undefined],
  );
  assert.equal(record.fields.Client, "Northline");
  // The admin decides a Pending client payment.
  assert.deepEqual(actions(record), ["Verify", "Reject"]);
});

test("a Pending supplier payment waits for the supplier, not the admin", () => {
  const data = sampleData();
  data.payments.push(mapPaymentDto({ ...clientPaymentDto, payRef: "PAY-S2", kind: "supplier", supplierOfferId: 6, adminId: 1, projectId: null }));
  const db = buildAdminWorkspace(data, adminProfileFor(me));
  const record = db.records.find((r) => r.id === "PAY-S2");
  assert.equal(record.title, "Awaiting supplier verification");
  assert.equal(pending(record), false);
  assert.deepEqual(actions(record), []);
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

test("derives the admin profile from the signed-in account's admin type", () => {
  assert.deepEqual(adminProfileFor(me), {
    name: "Nour Hassan",
    role: "Super Admin",
    initials: "NH",
    type: "super",
    groups: null,
    paymentKinds: ["supplier", "client"],
    createsAdmins: true,
  });
  const admin = (title) => adminProfileFor(mapUserAccountDto({ userId: 9, name: "Dina Amin", role: "Administrator", administrator: { title, salary: 1 } }));
  const general = admin("General Admin");
  assert.deepEqual([general.type, general.paymentKinds, general.createsAdmins], ["general", ["client"], false]);
  assert.equal(general.groups.includes("Inventory") || general.groups.includes("Procurement"), false);
  const material = admin("Material Admin");
  assert.deepEqual([material.type, material.groups, material.paymentKinds], ["material", ["Inventory", "Procurement", "Finance", "Communication"], ["supplier"]]);
  // An admin without a recognised type sees nothing.
  assert.deepEqual([admin("Manager").type, admin("Manager").groups], [null, []]);
});

test("each admin type sees only its own payment kind", () => {
  const data = sampleData();
  data.payments.push(mapPaymentDto(clientPaymentDto));
  const db = buildAdminWorkspace(data, adminProfileFor(me));
  const seen = (profile) => db.records.filter((r) => r.kind === "payment" && canSeeRecord(profile, r)).map((r) => r.id);
  assert.deepEqual(seen(profiles.super), ["PAY-1", "PAY-C1"]);
  assert.deepEqual(seen(profiles.general), ["PAY-C1"]);
  assert.deepEqual(seen(profiles.material), ["PAY-1"]);
});

function fakeApi() {
  const calls = [];
  const record = (name) => async (...args) => calls.push([name, ...args]);
  return {
    calls,
    api: {
      updateAccountStatus: record("updateAccountStatus"),
      updateComplaintStatus: record("updateComplaintStatus"),
      decidePayment: record("decidePayment"),
      decideSupplierOffer: record("decideSupplierOffer"),
      setTransferStatus: record("setTransferStatus"),
      setRequestStatus: async (pmrId, status) => {
        calls.push(["setRequestStatus", pmrId, status]);
        return { displayRef: "PMR-02" };
      },
      createProject: async (input) => {
        calls.push(["createProject", input]);
        return { displayRef: "PR-08" };
      },
      updateProject: async (projectId, patch) => {
        calls.push(["updateProject", projectId, patch]);
        return { displayRef: "PR-07" };
      },
      createTransfer: async (input) => {
        calls.push(["createTransfer", input]);
        return { displayRef: "MT-09" };
      },
      recordPayment: async (input) => {
        calls.push(["recordPayment", input]);
        return { payRef: input.payRef };
      },
      sendMessage: record("sendMessage"),
      createInspection: record("createInspection"),
      createCompanyMaterialRequest: record("createCompanyMaterialRequest"),
      decideWorkRequest: record("decideWorkRequest"),
      createQuotation: async (input) => {
        calls.push(["createQuotation", input]);
        return { displayRef: "CQ-05" };
      },
      updateQuotation: record("updateQuotation"),
      assignWorker: record("assignWorker"),
      decideSuggestion: async (input) => {
        calls.push(["decideSuggestion", input]);
        if (decide.error) throw decide.error;
        return { transfers: decide.refs.map((displayRef) => ({ displayRef })) };
      },
    },
  };
}
// Lets a test make the next decision fail the way the server does.
const decide = { error: null, refs: ["MT-30"] };

test("sends account, complaint and payment decisions to the server", async () => {
  const data = sampleData();
  data.payments.push(mapPaymentDto(clientPaymentDto));
  const db = buildAdminWorkspace(data, adminProfileFor(me));
  const { api, calls } = fakeApi();
  const complaintRef = db.records.find((r) => r.kind === "complaint").id;

  assert.equal(await dispatchAdminCommand({ id: "ACC-3", action: "Activate" }, db, api), "Cairo Stoneworks set to Active.");
  assert.equal(await dispatchAdminCommand({ action: "setAccountStatus", id: 2, status: "Inactive" }, db, api), "Account #2 set to Inactive.");
  assert.equal(await dispatchAdminCommand({ id: complaintRef, action: "Resolve" }, db, api), `${complaintRef} resolved.`);
  assert.equal(await dispatchAdminCommand({ id: "PAY-C1", action: "Verify" }, db, api), "Payment PAY-C1 verified.");
  assert.equal(await dispatchAdminCommand({ id: "PAY-C1", action: "Reject" }, db, api), "Payment PAY-C1 rejected.");
  // A supplier payment is verified by its supplier, so it never reaches the server from here.
  assert.throws(() => dispatchAdminCommand({ id: "PAY-1", action: "Verify" }, db, api), /supplier who made the offer/);
  assert.deepEqual(calls, [
    ["updateAccountStatus", 3, "Active"],
    ["updateAccountStatus", 2, "Inactive"],
    ["updateComplaintStatus", 8, "Resolved"],
    ["decidePayment", "PAY-C1", "Verified"],
    ["decidePayment", "PAY-C1", "Rejected"],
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

test("decides work requests, issues and edits quotations, and assigns workers", async () => {
  const data = sampleData();
  data.workRequests.push(mapWorkRequestDto({ id: 10, title: "Annex", siteAddress: "Giza", status: "Pending", clientId: 5, clientName: "Northline" }));
  const db = buildAdminWorkspace(data, adminProfileFor(me));
  const { api, calls } = fakeApi();
  const quotation = { workRequestId: 9, issueDate: "2026-03-01", validUntilDate: "2026-03-31", proposedTotalAmount: 10, summary: null };

  assert.equal(await dispatchAdminCommand({ id: "WR-10", action: "Approve" }, db, api), "WR-10 approved.");
  assert.equal(await dispatchAdminCommand({ id: "WR-10", action: "Reject" }, db, api), "WR-10 rejected.");
  assert.equal(await dispatchAdminCommand({ action: "createQuotation", input: quotation }, db, api), "Quotation CQ-05 issued.");
  assert.equal(await dispatchAdminCommand({ action: "updateQuotation", cqId: 4, input: { summary: "x" } }, db, api), "Quotation updated.");
  assert.equal(await dispatchAdminCommand({ action: "assignWorker", workerUserId: 30, input: { taskId: 21, assignmentDate: "2026-03-02" } }, db, api), "Worker assigned.");
  assert.equal(await dispatchAdminCommand({ action: "assignWorker", workerUserId: 30, input: { taskId: null, assignmentDate: null } }, db, api), "Worker released from their task.");
  assert.deepEqual(calls, [
    ["decideWorkRequest", 10, "Approved"],
    ["decideWorkRequest", 10, "Rejected"],
    ["createQuotation", quotation],
    ["updateQuotation", 4, { summary: "x" }],
    ["assignWorker", 30, { taskId: 21, assignmentDate: "2026-03-02" }],
    ["assignWorker", 30, { taskId: null, assignmentDate: null }],
  ]);
});

test("builds quotation and worker-assignment bodies from form values", () => {
  assert.deepEqual(
    quotationInputFrom({ workRequestId: "9", issueDate: "2026-03-01", validUntilDate: "2026-03-31", proposedTotalAmount: "1250.50", summary: "  " }),
    { workRequestId: 9, issueDate: "2026-03-01", validUntilDate: "2026-03-31", proposedTotalAmount: 1250.5, summary: null },
  );
  // Editing has no work request field, so none is sent.
  assert.equal("workRequestId" in quotationInputFrom({ issueDate: "2026-03-01", validUntilDate: "2026-03-31", proposedTotalAmount: "1", summary: "Base" }), false);
  assert.deepEqual(workerAssignmentInputFrom({ taskId: "21", assignmentDate: "2026-03-02" }), { taskId: 21, assignmentDate: "2026-03-02" });
  assert.deepEqual(workerAssignmentInputFrom({ taskId: "release", assignmentDate: "2026-03-02" }), { taskId: null, assignmentDate: null });
});

test("adds an administrator account and names it in the confirmation", async () => {
  const db = buildAdminWorkspace(sampleData(), adminProfileFor(me));
  const calls = [];
  const api = { createStaff: async (input) => (calls.push(input), { name: input.name, role: input.role }) };
  const input = { role: "Administrator", name: "Laila Fouad" };
  assert.equal(await dispatchAdminCommand({ action: "createStaff", input }, db, api), "Laila Fouad added as an Active administrator.");
  assert.deepEqual(calls, [input]);
});

test("adds a warehouse and names it with its reference in the confirmation", async () => {
  const db = buildAdminWorkspace(sampleData(), adminProfileFor(me));
  const calls = [];
  const api = { createWarehouse: async (input) => (calls.push(input), { id: 4, displayRef: "WAR-04", name: input.name }) };
  const input = { name: "North depot", address: "Obour", capacity: 300, phone: null };
  assert.equal(await dispatchAdminCommand({ action: "createWarehouse", input }, db, api), "North depot added as WAR-04.");
  assert.deepEqual(calls, [input]);
});

test("passes on which lists were cut at one page, for the reports", () => {
  assert.deepEqual(buildAdminWorkspace(sampleData(), adminProfileFor(me)).truncated, []);
  assert.deepEqual(buildAdminWorkspace({ ...sampleData(), truncated: ["payments"] }, adminProfileFor(me)).truncated, ["payments"]);
});

test("saves nothing for read receipts and refuses actions the server cannot do yet", async () => {
  const db = buildAdminWorkspace(sampleData(), adminProfileFor(me));
  const { api, calls } = fakeApi();

  assert.equal(await dispatchAdminCommand({ action: "readMessage", id: "THREAD-2" }, db, api), null);
  // Creating a project goes through its form (createProject), never through a bare drawer action.
  assert.throws(() => dispatchAdminCommand({ id: "CQ-03", action: "Create project" }, db, api), /isn't available/);
  assert.equal(calls.length, 0);
});

test("localDay keeps DATE strings and converts timestamps to a local calendar day", () => {
  assert.equal(localDay("2026-03-04"), "2026-03-04");
  assert.equal(localDay(null), null);
  assert.equal(localDay("not a date"), null);
  assert.match(localDay("2026-03-04T10:00:00.000Z"), /^2026-03-0[345]$/);
});

test("turns the schedule-inspection form into the ADM-006 body, for a project or a work request but never both", () => {
  const form = {
    projectId: "7",
    workRequestId: "9",
    condEngineerId: "2",
    when: "2026-03-05T09:30",
    assignmentDate: "2026-03-01",
    estimatedCost: "1250.5",
    description: "  Column check ",
    notes: "   ",
  };
  const common = {
    condEngineerId: 2,
    assignmentDate: "2026-03-01",
    date: new Date("2026-03-05T09:30").toISOString(),
    description: "Column check",
    notes: null,
    estimatedCost: 1250.5,
  };
  // Even when both fields carry a value, only the chosen subject is sent.
  assert.deepEqual(inspectionInputFrom({ ...form, subject: "project" }), { projectId: 7, ...common });
  assert.deepEqual(inspectionInputFrom({ ...form, subject: "workRequest" }), { workRequestId: 9, ...common });
  assert.throws(() => inspectionInputFrom({ ...form, subject: "project", projectId: "" }), /Choose the project/);
  assert.throws(() => inspectionInputFrom({ ...form, subject: "workRequest", workRequestId: "" }), /Choose the work request/);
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

test("a client booking shows its request, client and preferred time, and confirming it reaches the confirm endpoint", async () => {
  const data = sampleData();
  data.inspections.push(mapSiteInspectionDto({ id: 15, date: "2026-03-10T08:30:00.000Z", description: "Check the plot", notes: null, estimatedCost: null, status: "Requested", condEngineerId: null, condEngineerName: null, assignmentDate: null, projectId: null, workRequestIds: [9] }));
  const db = buildAdminWorkspace(data, adminProfileFor(me));
  const booking = db.inspections.find((si) => si.id === "SI-15");
  assert.equal(booking.numericId, 15);
  assert.equal(booking.engineer, "Unassigned");
  assert.equal(booking.dateTime, "2026-03-10T08:30:00.000Z");
  assert.deepEqual(booking.linkedRequests, [{ id: 9, ref: "WR-09", title: "Tower", client: "Northline" }]);

  const calls = [];
  const api = {
    confirmInspection: async (siId, input) => {
      calls.push([siId, input]);
      return { displayRef: "SI-15", condEngineerName: "Omar Sami" };
    },
  };
  const input = { condEngineerId: 2, assignmentDate: "2026-03-01", estimatedCost: 300 };
  assert.equal(await dispatchAdminCommand({ action: "confirmInspection", siId: 15, input }, db, api), "SI-15 scheduled with Omar Sami.");
  assert.deepEqual(calls, [[15, input]]);
});

test("turns the assign-engineer form into the confirm body and refuses blanks instead of sending 0", () => {
  assert.deepEqual(inspectionConfirmationFrom({ condEngineerId: "2", assignmentDate: "2026-03-01", estimatedCost: "750.5", projectId: "" }), {
    condEngineerId: 2,
    assignmentDate: "2026-03-01",
    estimatedCost: 750.5,
  });
  // A booking is for a work request: a stray project field is never sent.
  assert.deepEqual(inspectionConfirmationFrom({ condEngineerId: "2", assignmentDate: "2026-03-01", estimatedCost: "0", projectId: "7" }), {
    condEngineerId: 2,
    assignmentDate: "2026-03-01",
    estimatedCost: 0,
  });
  assert.throws(() => inspectionConfirmationFrom({ condEngineerId: "", assignmentDate: "2026-03-01", estimatedCost: "1" }), /engineer/);
  assert.throws(() => inspectionConfirmationFrom({ condEngineerId: "2", assignmentDate: "", estimatedCost: "1" }), /assignment date/);
  assert.throws(() => inspectionConfirmationFrom({ condEngineerId: "2", assignmentDate: "2026-03-01", estimatedCost: " " }), /Enter the estimated cost/);
  assert.throws(() => inspectionConfirmationFrom({ condEngineerId: "2", assignmentDate: "2026-03-01", estimatedCost: "-5" }), /0 or more/);
});

test("the payment status filter opens on Pending only while something waits", () => {
  const rows = [{ id: "A", status: "Verified" }, { id: "B", status: "Pending" }, { id: "C", status: "Rejected" }];
  assert.equal(defaultPaymentFilter(rows), "Pending");
  assert.equal(defaultPaymentFilter(rows.filter((r) => r.status !== "Pending")), "All");
  assert.deepEqual(paymentsWithStatus(rows, "Rejected").map((r) => r.id), ["C"]);
  assert.equal(paymentsWithStatus(rows, "All").length, 3);
});

test("validation links open only for http(s) addresses", () => {
  assert.equal(safeExternalUrl("https://bank.example/receipt/1"), "https://bank.example/receipt/1");
  assert.equal(safeExternalUrl(" http://x.test/a "), "http://x.test/a");
  assert.equal(safeExternalUrl("javascript:alert(1)"), null);
  assert.equal(safeExternalUrl("ftp://x.test/a"), null);
  assert.equal(safeExternalUrl("https://"), null);
  assert.equal(safeExternalUrl(null), null);
});

const movementDto = {
  suggestions: [
    { key: "RQ:pmr2", type: "Warehouse to Project", sourceProjectId: null, destinationProjectId: 7, warehouseId: 1, sources: [{ type: "Warehouse to Project", sourceProjectId: null, warehouseId: 1, lines: [{ materialCode: "ST-016", quantity: 12.5 }] }], lines: [{ materialCode: "ST-016", quantity: 12.5 }], reason: { kind: "request", pmrIds: [2] }, priority: "High" },
    { key: "PP:p9:p7", type: "Project to Project", sourceProjectId: 9, destinationProjectId: 7, warehouseId: null, lines: [{ materialCode: "ST-016", quantity: 2 }], reason: { kind: "closing", projectId: 9, pmrIds: [2] }, priority: "High" },
    { key: "PW:p9:w1", type: "Project to Warehouse", sourceProjectId: 9, destinationProjectId: null, warehouseId: 1, lines: [{ materialCode: "ST-016", quantity: 1 }], reason: { kind: "closing", projectId: 9, pmrIds: [] }, priority: null },
    {
      key: "RQ:pmr3",
      type: "Combined to Project",
      sourceProjectId: null,
      destinationProjectId: 7,
      warehouseId: null,
      sources: [
        { type: "Project to Project", sourceProjectId: 9, warehouseId: null, lines: [{ materialCode: "ST-016", quantity: 1 }] },
        { type: "Warehouse to Project", sourceProjectId: null, warehouseId: 1, lines: [{ materialCode: "ST-016", quantity: 2 }] },
      ],
      lines: [{ materialCode: "ST-016", quantity: 3 }],
      reason: { kind: "request", pmrIds: [3] },
      priority: "Normal",
    },
  ],
  shortages: [{ pmrId: 2, projectId: 7, materialCode: "ST-016", quantity: 4 }],
  awaitingDecision: [{ projectId: 9, materialCode: "ST-016", quantity: 3, reason: "rejected" }, { projectId: 9, materialCode: "CM-042", quantity: 1, reason: "no-warehouse" }],
};

test("maps the movement queue and request coverage from the server", () => {
  const queue = mapMovementSuggestionsDto(movementDto);
  assert.equal(queue.suggestions.length, 4);
  assert.deepEqual(mapMovementSuggestionsDto(undefined), { suggestions: [], shortages: [], awaitingDecision: [] });
  const request = mapProjectMaterialRequestDto({ id: 2, status: "Pending", items: [{ materialCode: "ST-016", quantity: 12, coveredQuantity: 5, deliveredQuantity: 2.5, shortageQuantity: 7 }, { materialCode: "CM-042", quantity: 1 }] });
  assert.deepEqual(request.items, [
    { materialCode: "ST-016", quantity: 12, coveredQuantity: 5, deliveredQuantity: 2.5, shortageQuantity: 7 },
    { materialCode: "CM-042", quantity: 1, coveredQuantity: 0, deliveredQuantity: 0, shortageQuantity: 0 },
  ]);

  const data = { ...sampleData(), movement: queue, projectRequests: [request] };
  const db = buildAdminWorkspace(data, adminProfileFor(me));
  assert.deepEqual(db.requests[0].items[0], { code: "ST-016", qty: 12, covered: 5, delivered: 2.5, shortage: 7 });
  const [wp, pp, pw, combined] = db.movement.suggestions;
  assert.deepEqual([wp.typeLabel, wp.from, wp.to, wp.reason], ["Warehouse → Project", "Central", "PR-07 · Alpha", "Request PMR-02 · High"]);
  assert.deepEqual(wp.lines, [{ code: "ST-016", name: "Steel", unit: "t", quantity: 12.5 }]);
  assert.deepEqual(wp.seen, [{ materialCode: "ST-016", quantity: 12.5 }]);
  assert.deepEqual(wp.seenSources, [{ sourceProjectId: null, warehouseId: 1, lines: [{ materialCode: "ST-016", quantity: 12.5 }] }]);
  // A request drawing on a closed project and a warehouse: one card, warehouse row first, total above.
  assert.equal(combined.typeLabel, "Warehouse + Project → Project");
  assert.equal(combined.reason, "Request PMR-03 · Normal · uses surplus from closed PR-09");
  assert.deepEqual(combined.sourceRows.map((r) => [r.label, r.quantity]), [["Central", 2], ["PR-09", 1]]);
  assert.deepEqual(combined.lines.map((l) => l.quantity), [3]);
  assert.equal(combined.from, "Central + PR-09");
  assert.equal(quantityText(1, "bags"), "1\u00a0bag");
  assert.equal(quantityText(2, "bags"), "2\u00a0bags");
  assert.equal(quantityText(1, "kg"), "1\u00a0kg");
  assert.equal(pp.reason, "Project PR-09 closed · serves PMR-02 · High");
  assert.equal(pp.from, "PR-09");
  assert.equal(pw.reason, "Project PR-09 closed · no open request needs it");
  assert.equal(pw.to, "Central");
  assert.equal(pw.priority, null);
  assert.deepEqual(db.movement.shortages.map((s) => [s.request, s.project, s.code, s.quantity, s.unit]), [["PMR-02", "PR-07 · Alpha", "ST-016", 4, "t"]]);
  assert.deepEqual(db.movement.awaiting.map((a) => [a.project, a.code, a.reason]), [
    ["PR-09", "ST-016", "Its return to a warehouse was rejected."],
    ["PR-09", "CM-042", "No warehouse exists to return it to."],
  ]);
  // Without a queue (the General Admin loads none) the page still builds.
  assert.deepEqual(buildAdminWorkspace(sampleData(), adminProfileFor(me)).movement, { suggestions: [], shortages: [], awaiting: [] });
});

test("a decision on a suggestion reaches the server with the lines that were shown", async () => {
  const db = buildAdminWorkspace({ ...sampleData(), movement: mapMovementSuggestionsDto(movementDto) }, adminProfileFor(me));
  const { api, calls } = fakeApi();
  const { seen: lines, seenSources: sources } = db.movement.suggestions[0];
  decide.error = null;
  assert.equal(
    await dispatchAdminCommand({ action: "decideSuggestion", key: "RQ:pmr2", decision: "Approve", lines, sources }, db, api),
    "Movement approved as MT-30. Complete it once the material has moved.",
  );
  assert.equal(await dispatchAdminCommand({ action: "decideSuggestion", key: "RQ:pmr2", decision: "Reject", lines, sources }, db, api), "Movement rejected and recorded as MT-30.");
  assert.deepEqual(calls[0], ["decideSuggestion", { key: "RQ:pmr2", decision: "Approve", lines: [{ materialCode: "ST-016", quantity: 12.5 }], sources }]);
  assert.equal(calls[1][1].decision, "Reject");
  // A combined movement creates one transfer per source, and the notice names them all.
  decide.refs = ["MT-30", "MT-31"];
  assert.equal(
    await dispatchAdminCommand({ action: "decideSuggestion", key: "RQ:pmr3", decision: "Approve", lines, sources }, db, api),
    "Movement approved as MT-30 and MT-31. Complete them once the material has moved.",
  );
  decide.refs = ["MT-30"];
});

test("a suggestion that changed or vanished gets a clear message and a code the page reloads on", async () => {
  const db = buildAdminWorkspace(sampleData(), adminProfileFor(me));
  const { api } = fakeApi();
  for (const [code, text] of [["SUGGESTION_CHANGED", /changed while you were looking/], ["SUGGESTION_NOT_FOUND", /no longer needed/]]) {
    decide.error = Object.assign(new Error("server text"), { code, status: 409 });
    await assert.rejects(
      () => dispatchAdminCommand({ action: "decideSuggestion", key: "K", decision: "Approve", lines: [] }, db, api),
      (error) => text.test(error.message) && error.code === code,
    );
  }
  // Any other failure (for example INSUFFICIENT_STOCK on a manual transfer) keeps the server's message.
  decide.error = Object.assign(new Error("Not enough stock."), { code: "INSUFFICIENT_STOCK" });
  await assert.rejects(() => dispatchAdminCommand({ action: "decideSuggestion", key: "K", decision: "Approve", lines: [] }, db, api), /Not enough stock/);
  decide.error = null;
});

test("complaints go to the Super Admin: other admins see only the ones they sent, with nothing to decide", () => {
  const general = mapUserAccountDto({ userId: 2, name: "Dina Amin", email: "d@w.test", accStatus: "Active", role: "Administrator", administrator: { title: "General Admin", salary: 1 } });
  const superDb = buildAdminWorkspace(sampleData(), adminProfileFor(me));
  const superComplaint = superDb.records.find((r) => r.kind === "complaint");
  assert.equal(superComplaint.mine, false);
  assert.equal(canSeeRecord(adminProfileFor(me), superComplaint), true);

  // For any other admin the server sends only their own complaints.
  const generalDb = buildAdminWorkspace(sampleData(), adminProfileFor(general));
  const own = generalDb.records.find((r) => r.kind === "complaint");
  assert.equal(own.mine, true);
  for (const profile of [adminProfileFor(general), profiles.material]) {
    assert.equal(canSeeRecord(profile, own), false, profile.role);
  }
});

test("sends an admin's complaint to the server", async () => {
  const db = buildAdminWorkspace(sampleData(), adminProfileFor(me));
  const calls = [];
  const api = { createComplaint: async (input) => (calls.push(input), { displayRef: "CMP-09" }) };
  assert.equal(await dispatchAdminCommand({ action: "fileComplaint", subject: "Late truck", body: "Again" }, db, api), "CMP-09 sent to the Super Admin.");
  assert.deepEqual(calls, [{ subject: "Late truck", body: "Again" }]);
});
