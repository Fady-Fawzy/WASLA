// This file filters and applies schema-aligned Client operations against SQL-equivalent entities.
import {
  groupMessagesIntoThreads,
  mapClientQuotationDto,
  mapComplaintDto,
  mapProjectDto,
  mapSiteInspectionDto,
  mapWorkRequestDto,
} from "../../services/api/mappers.js";
import {
  validateClientPaymentInput,
  validateComplaintInput,
  validateInspectionBooking,
  validateInspectionReschedule,
  validateMessageInput,
  validateWorkRequestInput,
} from "../../services/schema/waslaSchema.js";
import { localIsoDate } from "../../utils/dateFormat.js";
import { clientAccounts, staffDirectory } from "./demoData.js";

function nextIntId(rows) {
  return rows.reduce((max, row) => Math.max(max, Number(row.id ?? 0)), 0) + 1;
}

function buildDirectoryMap() {
  const map = new Map();
  for (const c of clientAccounts) map.set(c.userId, c);
  for (const s of staffDirectory) map.set(s.userId, s);
  return map;
}

// An inspection is open (it can still be rescheduled) while it is Requested or Scheduled.
const OPEN_INSPECTION_STATUSES = ["Requested", "Scheduled"];
const isOpenInspection = (inspection) => OPEN_INSPECTION_STATUSES.includes(inspection.status);

// Same rule as the server: a Client books a site inspection only once WASLA has Approved the request.
export const BOOKABLE_REQUEST_STATUS = "Approved";
export const NOT_APPROVED_MESSAGE = "Site inspections can be booked only after WASLA approves the work request.";

/** The work requests a Client can book an inspection for: Approved, with no open booking already. */
export function bookableRequests(requests, inspections) {
  return requests.filter(
    (request) => request.status === BOOKABLE_REQUEST_STATUS &&
      !inspections.some((visit) => (visit.workRequestIds ?? []).includes(request.id) && isOpenInspection(visit)),
  );
}

export const clientPolicy = {
  requestEditable: (request, quotations = []) =>
    Boolean(
      request &&
        request.status === "Pending" &&
        !quotations.some((q) => q.workRequestId === request.id),
    ),
  quoteDecision: (quote) => Boolean(quote && quote.canRespond),
};

/**
 * What WASLA has done on the client's records, newest first, derived from the records themselves (the
 * schema has no notification table). Things still waiting on the client are the Overview's open items,
 * so they are not repeated here. Used by the demo and the API workspace alike.
 */
export function clientActivity({ quotations = [], requests = [], inspections = [], complaints = [], payments = [] }) {
  return [
    ...requests
      .filter((r) => ["Approved", "Rejected"].includes(r.status))
      .map((r) => ({ id: `act-r-${r.id}`, kind: "requests", recordId: r.id, title: `${r.displayRef} · ${r.title} ${r.status.toLowerCase()}`, date: r.submissionDate })),
    ...quotations
      .filter((q) => q.decisionStatus === "Pending")
      .map((q) => ({ id: `act-q-${q.id}`, kind: "quotes", recordId: q.id, title: `${q.displayRef} · quotation received`, date: q.issueDate })),
    ...inspections
      .filter((i) => ["Scheduled", "Completed"].includes(i.status))
      .map((i) => ({ id: `act-i-${i.id}`, kind: "inspections", recordId: i.id, title: `${i.displayRef} · inspection ${i.status.toLowerCase()}`, date: i.date })),
    ...payments
      .filter((p) => ["Verified", "Rejected"].includes(p.status))
      .map((p) => ({ id: `act-p-${p.id}`, kind: "payments", recordId: p.id, title: `${p.payRef} · payment ${p.status === "Verified" ? "verified" : "not verified"}`, date: p.verificationDate ?? p.date })),
    ...complaints
      .filter((c) => c.status === "Resolved")
      .map((c) => ({ id: `act-c-${c.id}`, kind: "complaints", recordId: c.id, title: `${c.displayRef} · ${c.subject} resolved`, date: c.sentDate })),
  ].sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

export function clientView(state, clientId, today = localIsoDate()) {
  const account = clientAccounts.find((c) => c.userId === clientId) ?? null;
  if (!account) {
    throw Error("Client account is unavailable.");
  }

  const directory = buildDirectoryMap();
  const requests = state.requests
    .filter((wr) => wr.clientId === clientId)
    .map((wr) => {
      const mapped = mapWorkRequestDto(wr, directory);
      return {
        ...mapped,
        editable: clientPolicy.requestEditable(mapped, state.quotations),
      };
    });

  const ownWrIds = new Set(requests.map((wr) => wr.id));
  const rawOwnQuotes = state.quotations.filter((q) => ownWrIds.has(q.workRequestId));
  const quotations = rawOwnQuotes.map((q) => {
    const hasAcceptedSibling = rawOwnQuotes.some(
      (other) => other.id !== q.id && other.workRequestId === q.workRequestId && other.decisionStatus === "Accepted",
    );
    const mapped = mapClientQuotationDto(q, { hasAcceptedSibling, today });
    return {
      ...mapped,
      status: mapped.decisionStatus,
      hasAcceptedSibling,
    };
  });

  const ownAcceptedQuoteIds = new Set(
    quotations.filter((q) => q.decisionStatus === "Accepted").map((q) => q.id),
  );
  const projects = state.projects
    .filter((p) => ownAcceptedQuoteIds.has(p.clientQuotationId))
    .map((p) => {
      const base = mapProjectDto(p);
      const leader = directory.get(base.leaderEngId);
      const tasks = Array.isArray(p.tasks) ? p.tasks : [];
      const teamSet = new Set([leader?.name ? `${leader.name} · Main engineer` : null].filter(Boolean));
      for (const task of tasks) {
        if (task.supervisorName) teamSet.add(`${task.supervisorName} · Task supervisor`);
        for (const workerName of task.workers ?? []) teamSet.add(`${workerName} · Worker`);
      }
      const stocks = (p.stocks ?? []).map((s) => ({
        ...s,
        remainingQuantity: Number((s.allocatedQuantity - s.consumedQuantity).toFixed(3)),
      }));
      return {
        ...base,
        engineerName: leader?.name ?? "—",
        tasks,
        team: [...teamSet],
        stocks,
      };
    });

  const ownProjectIds = new Set(projects.map((p) => p.id));
  const inspections = state.inspections
    .filter((si) => ownProjectIds.has(si.projectId) || (si.workRequestIds ?? []).some((id) => ownWrIds.has(id)))
    .map((si) => ({
      ...mapSiteInspectionDto(si),
      // A booking nobody has confirmed yet has no engineer.
      engineerName: si.condEngineerId == null ? "Unassigned" : directory.get(si.condEngineerId)?.name ?? "—",
    }));

  const conversations = groupMessagesIntoThreads(state.messages, clientId, directory);
  const complaints = state.complaints
    .filter((c) => c.clientId === clientId)
    .map(mapComplaintDto);

  const recipients = [
    ...staffDirectory.filter((s) => s.role === "Administrator"),
    ...projects
      .map((p) => directory.get(p.leaderEngId))
      .filter(Boolean)
      .filter((entry, idx, arr) => arr.findIndex((x) => x.userId === entry.userId) === idx),
  ];

  // Client payments: recorded by the client for one of their projects, verified by WASLA administrators.
  const payments = (state.payments ?? [])
    .filter((p) => p.supplierOfferId == null && ownProjectIds.has(p.projectId))
    .map((p) => ({ ...p, id: p.payRef }));

  const activityItems = clientActivity({ quotations, requests, inspections, complaints, payments });

  return {
    account,
    requests,
    quotations,
    projects,
    payments,
    inspections,
    conversations,
    complaints,
    recipients,
    activityItems,
  };
}

function resolveRecipientId(id, values, ownConversations) {
  if (values?.recipientId != null && values.recipientId !== "") {
    return Number(values.recipientId);
  }
  if (typeof id === "string" && id.startsWith("THREAD-")) {
    return Number(id.slice("THREAD-".length));
  }
  const match = ownConversations.find((t) => t.id === id);
  return match ? match.counterpartyId : Number(id);
}

export function updateDemo(state, clientId, { action, id, values = {}, decision }) {
  const account = clientAccounts.find((c) => c.userId === clientId);
  if (!account) throw Error("Client account is unavailable.");

  switch (action) {
    case "saveRequest": {
      const clean = validateWorkRequestInput({
        title: values.title,
        description: values.description,
        siteAddress: values.siteAddress ?? values.location,
      });

      if (id != null) {
        const numericId = Number(id);
        const existing = state.requests.find((r) => r.id === numericId && r.clientId === clientId);
        if (!existing) throw Error("This work request is unavailable for your account.");
        if (!clientPolicy.requestEditable(existing, state.quotations)) {
          throw Error("This work request is no longer editable.");
        }
        return {
          ...state,
          requests: state.requests.map((r) =>
            r.id === numericId
              ? { ...r, title: clean.title, description: clean.description, siteAddress: clean.siteAddress }
              : r,
          ),
        };
      }

      const nextWr = {
        id: nextIntId(state.requests),
        clientId,
        title: clean.title,
        description: clean.description,
        siteAddress: clean.siteAddress,
        submissionDate: new Date().toISOString().slice(0, 19) + "Z",
        status: "Pending",
      };
      return { ...state, requests: [nextWr, ...state.requests] };
    }

    case "cancelRequest": {
      const numericId = Number(id);
      const existing = state.requests.find((r) => r.id === numericId && r.clientId === clientId);
      if (!existing) throw Error("This work request is unavailable for your account.");
      if (!clientPolicy.requestEditable(existing, state.quotations)) {
        throw Error("This work request cannot be cancelled.");
      }
      // The request's open inspections are cancelled with it, so nobody visits a cancelled request.
      return {
        ...state,
        requests: state.requests.map((r) => (r.id === numericId ? { ...r, status: "Cancelled" } : r)),
        inspections: state.inspections.map((si) =>
          (si.workRequestIds ?? []).includes(numericId) && isOpenInspection(si) ? { ...si, status: "Cancelled" } : si,
        ),
      };
    }

    case "quote": {
      const numericId = Number(id);
      const ownWrIds = new Set(state.requests.filter((r) => r.clientId === clientId).map((r) => r.id));
      const quote = state.quotations.find((q) => q.id === numericId && ownWrIds.has(q.workRequestId));
      if (!quote) throw Error("This quotation is unavailable for your account.");
      if (!["Accepted", "Rejected"].includes(decision)) {
        throw Error("Quotation decision must be Accepted or Rejected. Use Messages to request changes before deciding.");
      }
      if (quote.decisionStatus !== "Pending") {
        throw Error("This quotation has already been decided.");
      }
      const today = localIsoDate();
      if (quote.validUntilDate && quote.validUntilDate < today) {
        throw Error("This quotation has expired and can no longer be decided.");
      }
      const hasAcceptedSibling = state.quotations.some(
        (q) => q.id !== quote.id && q.workRequestId === quote.workRequestId && q.decisionStatus === "Accepted",
      );
      if (hasAcceptedSibling) {
        throw Error("Another quotation has already been accepted for this work request.");
      }
      // Accepting closes the request's other Pending quotations, as the server does.
      return {
        ...state,
        quotations: state.quotations.map((q) => {
          if (q.id === quote.id) return { ...q, decisionStatus: decision };
          const closedByAcceptance = decision === "Accepted" && q.workRequestId === quote.workRequestId && q.decisionStatus === "Pending";
          return closedByAcceptance ? { ...q, decisionStatus: "Rejected" } : q;
        }),
      };
    }

    case "message": {
      const directory = buildDirectoryMap();
      const ownThreads = groupMessagesIntoThreads(state.messages, clientId, directory);
      const recipientId = resolveRecipientId(id, values, ownThreads);
      if (!directory.has(recipientId)) {
        throw Error("Choose a valid WASLA recipient.");
      }
      if (!clientView(state, clientId).recipients.some((contact) => contact.userId === recipientId)) {
        throw Error("You can message WASLA administrators and the lead engineers of your projects.");
      }
      const clean = validateMessageInput({
        senderId: clientId,
        recipientId,
        subject: values.subject,
        body: values.text ?? values.body,
      });
      const nextMsg = {
        id: nextIntId(state.messages),
        subject: clean.subject,
        body: clean.body,
        sentTime: new Date().toISOString().slice(0, 19) + "Z",
        senderId: clean.senderId,
        recipientId: clean.recipientId,
      };
      return { ...state, messages: [...state.messages, nextMsg] };
    }

    case "complaint": {
      const clean = validateComplaintInput({
        compUserId: clientId,
        subject: values.subject ?? values.title,
        body: values.body ?? values.description,
      });
      const nextCmp = {
        id: nextIntId(state.complaints),
        clientId,
        subject: clean.subject,
        body: clean.body,
        sentDate: new Date().toISOString().slice(0, 19) + "Z",
        status: "Open",
      };
      return { ...state, complaints: [nextCmp, ...state.complaints] };
    }

    case "payment": {
      const clean = validateClientPaymentInput(values);
      if (!clientView(state, clientId).projects.some((p) => p.id === clean.projectId)) {
        throw Error("You have no project with that ID.");
      }
      const payments = state.payments ?? [];
      if (payments.some((p) => p.payRef === clean.payRef)) throw Error("A payment with this reference already exists.");
      const created = {
        payRef: clean.payRef,
        kind: "client",
        amount: clean.amount,
        date: clean.date,
        status: "Pending",
        validationLink: clean.validationLink,
        supplierOfferId: null,
        adminId: null,
        verificationDate: null,
        projectId: clean.projectId,
      };
      return { ...state, payments: [created, ...payments] };
    }

    case "bookInspection": {
      // Same rules as the server: an own, Approved work request with no other open booking.
      const clean = validateInspectionBooking({ workRequestId: values.workRequestId, date: values.date, description: values.description });
      const request = state.requests.find((r) => r.id === clean.workRequestId && r.clientId === clientId);
      if (!request) throw Error("You have no work request with that ID.");
      if (request.status !== BOOKABLE_REQUEST_STATUS) throw Error(NOT_APPROVED_MESSAGE);
      if (state.inspections.some((si) => (si.workRequestIds ?? []).includes(request.id) && isOpenInspection(si))) {
        throw Error("This work request already has an inspection booked.");
      }
      const id = nextIntId(state.inspections);
      const booking = {
        id,
        projectId: null,
        workRequestIds: [request.id],
        date: clean.date,
        description: clean.description,
        notes: null,
        estimatedCost: null,
        status: "Requested",
        condEngineerId: null,
        assignmentDate: null,
      };
      return { ...state, inspections: [...state.inspections, booking] };
    }

    case "rescheduleInspection": {
      const clean = validateInspectionReschedule({ date: values.date });
      const ownWrIds = new Set(state.requests.filter((r) => r.clientId === clientId).map((r) => r.id));
      const numericId = Number(id);
      const inspection = state.inspections.find((si) => si.id === numericId && (si.workRequestIds ?? []).some((wrId) => ownWrIds.has(wrId)));
      if (!inspection) throw Error("You have no inspection with that ID.");
      if (!isOpenInspection(inspection)) {
        throw Error(`Only a Requested or Scheduled inspection can be rescheduled; this one is ${inspection.status}.`);
      }
      return { ...state, inspections: state.inspections.map((si) => (si.id === numericId ? { ...si, date: clean.date } : si)) };
    }

    default:
      throw Error("This action is unavailable.");
  }
}
