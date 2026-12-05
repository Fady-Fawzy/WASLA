// These tests enforce schema-aligned Client permissions, work request bounds and quotation rules.
import test from "node:test";
import assert from "node:assert/strict";
import { clientAccounts, createClientDemo } from "./demoData.js";
import { bookableRequests, clientView, updateDemo } from "./clientState.js";
import { groupMessagesIntoThreads, mapMessageDto, mapSiteInspectionDto } from "../../services/api/mappers.js";

const NORTHLINE = clientAccounts[0].userId; // 5
const DELTA = clientAccounts[1].userId; // 6

test("client state keeps work request creation, edits and cancellation scoped to the owning client", () => {
  const state = createClientDemo();
  const created = updateDemo(state, NORTHLINE, {
    action: "saveRequest",
    values: { title: "West gate house", description: "Build a guard room.", siteAddress: "Giza" },
  });
  const newReq = clientView(created, NORTHLINE).requests[0];
  assert.equal(newReq.status, "Pending");
  assert.equal(newReq.editable, true);

  assert.throws(() => updateDemo(created, DELTA, { action: "cancelRequest", id: newReq.id }));
  const edited = updateDemo(created, NORTHLINE, {
    action: "saveRequest",
    id: newReq.id,
    values: { title: "North gate renovation", description: "Updated guard room.", siteAddress: "6th of October" },
  });
  assert.equal(clientView(edited, NORTHLINE).requests[0].title, "North gate renovation");

  const cancelled = updateDemo(edited, NORTHLINE, { action: "cancelRequest", id: newReq.id });
  assert.equal(clientView(cancelled, NORTHLINE).requests[0].status, "Cancelled");
  assert.throws(() => updateDemo(cancelled, NORTHLINE, {
    action: "saveRequest",
    id: newReq.id,
    values: { title: "Too late", description: "Edit after cancel", siteAddress: "Cairo" },
  }));
});

test("accepting a quotation rejects the request's other Pending quotations without creating a project", () => {
  const state = createClientDemo();
  const projectsBefore = clientView(state, NORTHLINE).projects.length;

  const rejected = updateDemo(state, NORTHLINE, { action: "quote", id: 5, decision: "Rejected" });
  const acceptedAfterReject = updateDemo(rejected, NORTHLINE, { action: "quote", id: 6, decision: "Accepted" });
  assert.equal(clientView(acceptedAfterReject, NORTHLINE).quotations.find((q) => q.id === 6).decisionStatus, "Accepted");
  assert.equal(clientView(acceptedAfterReject, NORTHLINE).projects.length, projectsBefore);

  const accepted = updateDemo(state, NORTHLINE, { action: "quote", id: 5, decision: "Accepted" });
  const sibling = clientView(accepted, NORTHLINE).quotations.find((q) => q.id === 6);
  assert.equal(sibling.decisionStatus, "Rejected");
  assert.equal(sibling.canRespond, false);
  assert.throws(() => updateDemo(accepted, NORTHLINE, { action: "quote", id: 6, decision: "Accepted" }));
  assert.throws(() => updateDemo(accepted, NORTHLINE, { action: "quote", id: 6, decision: "Rejected" }));
  assert.throws(() => updateDemo(state, NORTHLINE, { action: "quote", id: 5, decision: "Changes requested", note: "Lower price" }));
});

test("a client records Pending payments only for their own projects", () => {
  const state = createClientDemo();
  const own = clientView(state, NORTHLINE).projects[0];
  const other = clientView(state, DELTA).projects.find((p) => p.id !== own.id);
  const payment = { payRef: "PAY-DEMO-1", amount: "2500", date: "2026-01-15", projectId: String(own.id), validationLink: "" };
  const paid = updateDemo(state, NORTHLINE, { action: "payment", values: payment });
  assert.deepEqual(
    clientView(paid, NORTHLINE).payments.map((p) => [p.payRef, p.status, p.amount, p.projectId, p.adminId]),
    [["PAY-DEMO-1", "Pending", 2500, own.id, null]],
  );
  assert.deepEqual(clientView(paid, DELTA).payments, []);
  assert.throws(() => updateDemo(paid, NORTHLINE, { action: "payment", values: payment }), /already exists/);
  assert.throws(() => updateDemo(state, NORTHLINE, { action: "payment", values: { ...payment, projectId: "" } }), /Choose the project/);
  if (other) assert.throws(() => updateDemo(state, NORTHLINE, { action: "payment", values: { ...payment, projectId: String(other.id) } }), /no project/);
});

test("invalid message subject rejects explicitly and messages go to contacts only", () => {
  const state = createClientDemo();
  assert.throws(
    () => updateDemo(state, NORTHLINE, { action: "message", id: "THREAD-3", values: { subject: " ", text: "Hello" } }),
    /subject is required/,
  );
  const messaged = updateDemo(state, NORTHLINE, {
    action: "message",
    id: "THREAD-3",
    values: { subject: "Slab check follow-up", text: "Thanks for the update." },
  });
  const thread = clientView(messaged, NORTHLINE).conversations.find((t) => t.counterpartyId === 3);
  assert.equal(thread.messages.at(-1).subject, "Slab check follow-up");

  const cmp = updateDemo(state, NORTHLINE, { action: "complaint", values: { subject: "Access delay", body: "Gate locked." } });
  assert.equal(clientView(cmp, NORTHLINE).complaints[0].status, "Open");
});

const inDays = (days) => new Date(Date.now() + days * 86_400_000).toISOString();
const booking = (workRequestId, extra = {}) => ({ workRequestId, date: inDays(5), description: "Check the plot", ...extra });

function newRequest(state, clientId = NORTHLINE) {
  const created = updateDemo(state, clientId, {
    action: "saveRequest",
    values: { title: "Garden wall", description: "Build a wall.", siteAddress: "Giza" },
  });
  return { state: created, request: clientView(created, clientId).requests[0] };
}

// An administrator's decision (not a client action): sets the request's status in the demo state.
const decide = (state, wrId, status) => ({ ...state, requests: state.requests.map((r) => (r.id === wrId ? { ...r, status } : r)) });

/** A new request that WASLA has Approved, so the client may book an inspection for it. */
function approvedRequest(state, clientId = NORTHLINE) {
  const { state: created, request } = newRequest(state, clientId);
  return { state: decide(created, request.id, "Approved"), request };
}

test("a client books an inspection for their own Approved request before any project exists", () => {
  const { state, request } = approvedRequest(createClientDemo());
  const booked = updateDemo(state, NORTHLINE, { action: "bookInspection", values: booking(request.id) });
  const visit = clientView(booked, NORTHLINE).inspections.find((si) => si.workRequestIds.includes(request.id));
  assert.equal(visit.status, "Requested");
  assert.equal(visit.projectId, null);
  assert.equal(visit.condEngineerId, null);
  assert.equal(visit.engineerName, "Unassigned");
  assert.equal(visit.estimatedCost, null);
  assert.equal(visit.assignmentDate, null);
  // Another client never sees it.
  assert.equal(clientView(booked, DELTA).inspections.some((si) => si.id === visit.id), false);
});

test("booking enforces the server rules: own Approved request, one open booking, future date", () => {
  const { state, request } = approvedRequest(createClientDemo());
  assert.throws(() => updateDemo(state, DELTA, { action: "bookInspection", values: booking(request.id) }), /no work request/);
  assert.throws(() => updateDemo(state, NORTHLINE, { action: "bookInspection", values: booking(request.id, { date: inDays(-1) }) }), /future/);
  assert.throws(() => updateDemo(state, NORTHLINE, { action: "bookInspection", values: booking(request.id, { description: " " }) }), /description is required/);
  assert.throws(() => updateDemo(state, NORTHLINE, { action: "bookInspection", values: booking(request.id, { workRequestId: "" }) }), /Work request/);

  const booked = updateDemo(state, NORTHLINE, { action: "bookInspection", values: booking(request.id) });
  assert.throws(() => updateDemo(booked, NORTHLINE, { action: "bookInspection", values: booking(request.id) }), /already has an inspection booked/);

  // An Approved request is decided, so the client can no longer cancel it.
  assert.throws(() => updateDemo(booked, NORTHLINE, { action: "cancelRequest", id: request.id }), /cannot be cancelled/);
});

test("only an Approved request can be booked: Pending, Rejected and Cancelled are refused", () => {
  const { state, request } = newRequest(createClientDemo());
  for (const status of ["Pending", "Rejected", "Cancelled"]) {
    assert.throws(
      () => updateDemo(decide(state, request.id, status), NORTHLINE, { action: "bookInspection", values: booking(request.id) }),
      /only after WASLA approves the work request/,
    );
  }
});

test("bookableRequests lists only Approved requests without an open booking", () => {
  const requests = [
    { id: 1, status: "Approved" },
    { id: 2, status: "Pending" },
    { id: 3, status: "Approved" },
    { id: 4, status: "Approved" },
    { id: 5, status: "Rejected" },
  ];
  const inspections = [
    { id: 10, status: "Requested", workRequestIds: [3] },
    { id: 11, status: "Completed", workRequestIds: [4] },
    { id: 12, status: "Scheduled", workRequestIds: [2] },
  ];
  assert.deepEqual(bookableRequests(requests, inspections).map((r) => r.id), [1, 4]);
  assert.deepEqual(bookableRequests([], inspections), []);
});

test("cancelling a Pending request cancels an open inspection an administrator linked to it", () => {
  const { state, request } = newRequest(createClientDemo());
  // Clients cannot book for a Pending request, but an administrator can schedule one linked to it.
  const linked = { ...state, inspections: [...state.inspections, { id: 9001, projectId: null, workRequestIds: [request.id], date: inDays(4), description: "Admin visit", notes: null, estimatedCost: 100, status: "Scheduled", condEngineerId: 3, assignmentDate: null }] };
  const cancelled = updateDemo(linked, NORTHLINE, { action: "cancelRequest", id: request.id });
  const visit = clientView(cancelled, NORTHLINE).inspections.find((si) => si.id === 9001);
  assert.equal(visit.status, "Cancelled");
  assert.throws(() => updateDemo(cancelled, NORTHLINE, { action: "bookInspection", values: booking(request.id) }), /only after WASLA approves/);
});

test("a client reschedules an open inspection of their own request and nothing else", () => {
  const { state, request } = approvedRequest(createClientDemo());
  const booked = updateDemo(state, NORTHLINE, { action: "bookInspection", values: booking(request.id) });
  const visit = clientView(booked, NORTHLINE).inspections.find((si) => si.workRequestIds.includes(request.id));

  const later = inDays(12);
  const moved = updateDemo(booked, NORTHLINE, { action: "rescheduleInspection", id: visit.id, values: { date: later } });
  const after = clientView(moved, NORTHLINE).inspections.find((si) => si.id === visit.id);
  assert.equal(after.date, later);
  assert.equal(after.status, "Requested");

  assert.throws(() => updateDemo(booked, NORTHLINE, { action: "rescheduleInspection", id: visit.id, values: { date: inDays(-2) } }), /future/);
  assert.throws(() => updateDemo(booked, DELTA, { action: "rescheduleInspection", id: visit.id, values: { date: later } }), /no inspection/);
  // A Completed inspection cannot be moved (SI-19 is Completed on a Northline project and linked to its request).
  const completed = clientView(createClientDemo(), NORTHLINE).inspections.find((si) => si.status === "Completed");
  assert.ok(completed);
  assert.throws(() => updateDemo(createClientDemo(), NORTHLINE, { action: "rescheduleInspection", id: completed.id, values: { date: later } }), /Only a Requested or Scheduled/);
});

test("a client messages WASLA administrators and their project engineers, no one else", () => {
  const state = createClientDemo();
  const recipients = clientView(state, NORTHLINE).recipients;
  assert.ok(recipients.some((r) => r.role === "Administrator"));
  const worker = { userId: 11 }; // a Worker is in the directory but is not a contact
  assert.throws(
    () => updateDemo(state, NORTHLINE, { action: "message", values: { recipientId: worker.userId, subject: "Hi", text: "Hello" } }),
    /administrators and the lead engineers/,
  );
  const admin = recipients.find((r) => r.role === "Administrator");
  const sent = updateDemo(state, NORTHLINE, { action: "message", values: { recipientId: admin.userId, subject: "Support", text: "Hello" } });
  assert.equal(clientView(sent, NORTHLINE).conversations.some((t) => t.counterpartyId === admin.userId), true);
});

test("ISS-08: quotation expiry uses explicit local ISO calendar date boundary", () => {
  const state = createClientDemo();
  const quote5 = state.quotations.find((q) => q.id === 5);
  assert.ok(quote5);
  const validDay = quote5.validUntilDate;
  const viewOnValidDay = clientView(state, NORTHLINE, validDay);
  assert.equal(viewOnValidDay.quotations.find((q) => q.id === 5).canRespond, true);

  const viewAfterExpiry = clientView(state, NORTHLINE, "2099-01-01");
  assert.equal(viewAfterExpiry.quotations.find((q) => q.id === 5).canRespond, false);
});

test("an unconfirmed booking maps with null engineer, project, cost and assignment date", () => {
  const dto = { id: 3, date: "2026-12-20T10:00:00.000Z", description: "Visit", notes: null, estimatedCost: null, status: "Requested", condEngineerId: null, condEngineerName: null, assignmentDate: null, projectId: null, workRequestIds: [9] };
  assert.deepEqual(
    (({ estimatedCost, condEngineerId, condEngineerName, assignmentDate, projectId }) => ({ estimatedCost, condEngineerId, condEngineerName, assignmentDate, projectId }))(mapSiteInspectionDto(dto)),
    { estimatedCost: null, condEngineerId: null, condEngineerName: null, assignmentDate: null, projectId: null },
  );
  assert.equal(mapSiteInspectionDto({ ...dto, estimatedCost: 0 }).estimatedCost, 0);
});

test("threads fall back to the names the server sends when no directory is loaded", () => {
  const rows = [
    { id: 1, subject: "Help", body: "Question", sentTime: "2026-01-01T10:00:00Z", senderId: 5, recipientId: 1, senderName: "Northline", recipientName: "Nour Hassan" },
    { id: 2, subject: "Re: Help", body: "Answer", sentTime: "2026-01-02T10:00:00Z", senderId: 1, recipientId: 5, senderName: "Nour Hassan", recipientName: "Northline" },
  ].map(mapMessageDto);
  const [thread] = groupMessagesIntoThreads(rows, 5);
  assert.equal(thread.contact, "Nour Hassan");
  assert.deepEqual(thread.messages.map((m) => m.author), ["You", "Nour Hassan"]);
});
