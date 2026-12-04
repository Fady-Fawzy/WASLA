// Turns the Admin page's API lists into the workspace state the admin panels render, and maps
// admin actions onto the API. Panels were built against demoData.js, so this reproduces its shape:
// display references ("PR-01"), names instead of IDs, and payments/complaints/pending accounts as
// review records.
import { deriveDisplayRef } from "../../services/api/mappers.js";
import { localIsoDate } from "../../utils/dateFormat.js";

/** Local calendar day (YYYY-MM-DD) of an ISO timestamp; DATE strings pass through unchanged. */
export function localDay(value) {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : localIsoDate(0, parsed);
}

/** Flattens a mapped UserAccountDto into the directory row the admin panels read. */
function toUserRow(user) {
  const row = {
    userId: user.userId,
    displayRef: user.displayRef,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    accStatus: user.accStatus,
    createdAt: localDay(user.createdAt),
  };
  if (user.administrator) Object.assign(row, user.administrator);
  if (user.engineer) Object.assign(row, { specialty: user.engineer.specialization, years: user.engineer.yearsOfExp, salary: user.engineer.salary });
  if (user.worker) {
    Object.assign(row, {
      specialty: user.worker.skills,
      salary: user.worker.salary,
      available: user.worker.availability,
      taskId: user.worker.taskId == null ? null : deriveDisplayRef("PT", user.worker.taskId),
      assignmentDate: user.worker.assignmentDate,
    });
  }
  if (user.client) row.address = user.client.address;
  if (user.supplier) Object.assign(row, user.supplier);
  return row;
}

function review(id, kind, title, who, date, status, fields, extra = {}) {
  return { id, kind, title, who, date, priority: "Normal", status, fields, ...extra };
}

/**
 * Builds the admin workspace state from the lists AdminApiShell loads.
 * Collections the page does not load yet (tasks, quotations, supplier offers, stock, project
 * material requests) are empty rather than filled with demo data. `workRequests` is what the
 * schedule-inspection form offers to link.
 */
export function buildAdminWorkspace(data, me) {
  const usersById = new Map(data.users.map((u) => [u.userId, u]));
  const nameOf = (userId) => usersById.get(userId)?.name ?? deriveDisplayRef("USR", userId);
  const projectRef = (projectId) => (projectId == null ? null : deriveDisplayRef("PR", projectId));
  const warehousesById = new Map(data.warehouses.map((w) => [w.id, w]));

  const projects = data.projects.map((p) => ({
    id: p.displayRef,
    numericId: p.id,
    name: p.name,
    // Projects reach their client through quotation → work request, which this page does not load yet.
    client: "—",
    status: p.status,
    completion: p.completionPercent,
    engineer: nameOf(p.leaderEngId),
    location: p.location,
    start: p.startDate,
    end: p.targetDate,
    actualEnd: p.actualEndDate,
    assignmentDate: p.assignmentDate,
    budget: p.approvedBudget,
    quotation: deriveDisplayRef("CQ", p.clientQuotationId),
  }));

  const inspections = data.inspections.map((i) => ({
    id: i.displayRef,
    project: projectRef(i.projectId),
    engineer: nameOf(i.condEngineerId),
    date: localDay(i.date),
    assignmentDate: i.assignmentDate,
    estimatedCost: i.estimatedCost,
    status: i.status,
    description: i.description,
    notes: i.notes,
    workRequestId: i.workRequestIds.length ? deriveDisplayRef("WR", i.workRequestIds[0]) : null,
  }));

  const companyRequests = data.companyRequests.map((r) => {
    const items = r.items.map((line) => ({ code: line.materialCode, target: line.targetUnitPrice }));
    return {
      id: r.displayRef,
      warehouse: warehousesById.get(r.warehouseId)?.name ?? deriveDisplayRef("WAR", r.warehouseId),
      warehouseId: r.warehouseId,
      issueDate: r.issueDate,
      closingDate: r.closingDate,
      status: r.status,
      code: items[0]?.code ?? "",
      target: items[0]?.target ?? 0,
      items,
      date: r.issueDate,
      requestedBy: nameOf(r.adminId),
    };
  });

  const messages = data.conversations.map((thread) => {
    const contact = nameOf(thread.counterpartyId);
    return {
      id: thread.id,
      counterpartyId: thread.counterpartyId,
      subject: thread.title,
      name: thread.title,
      from: contact,
      to: me.name,
      date: thread.lastSentTime,
      body: thread.lastMessage,
      unread: false,
      thread: thread.messages.map((m) => ({
        id: m.id,
        from: m.receive ? contact : me.name,
        to: m.receive ? me.name : contact,
        subject: m.subject,
        date: m.date,
        text: m.text,
      })),
    };
  });

  const paymentRecords = data.payments.map((p) => {
    const offerRef = deriveDisplayRef("SO", p.supplierOfferId);
    const paidOn = localDay(p.date);
    return review(
      p.payRef,
      "payment",
      p.status === "Pending" ? "Verify supplier offer payment" : "Supplier offer payment",
      `Supplier offer ${offerRef}`,
      paidOn,
      p.status,
      {
        "Transaction reference": p.payRef,
        "Supplier offer": offerRef,
        "Payment date": paidOn,
        "Validation link": p.validationLink ?? "—",
      },
      {
        amount: p.amount,
        project: projectRef(p.projectId),
        supplierOfferId: offerRef,
        validationLink: p.validationLink,
        // Admin_id means "verified by" only once a payment is verified (BD-01).
        reviewer: p.status === "Verified" ? nameOf(p.adminId) : undefined,
        verificationDate: localDay(p.verificationDate),
      },
    );
  });

  const complaintRecords = data.complaints.map((c) =>
    review(
      c.displayRef,
      "complaint",
      c.subject,
      nameOf(c.compUserId),
      localDay(c.sentDate),
      c.status,
      { Contact: nameOf(c.compUserId), Details: c.body },
      { complaintId: c.id },
    ),
  );

  const accountRecords = data.users
    .filter((u) => u.accStatus === "Pending" && u.role)
    .map((u) =>
      review(
        `ACC-${u.userId}`,
        "account",
        `Activate pending ${u.role.toLowerCase()} account`,
        u.name,
        localDay(u.createdAt),
        "Pending",
        {
          Name: u.name,
          Role: u.role,
          Email: u.email,
          ...(u.supplier ? { "Tax registration": u.supplier.taxRegNo, Address: u.supplier.address } : {}),
          ...(u.client ? { Address: u.client.address } : {}),
        },
        { userId: u.userId, role: u.role },
      ),
    );

  const workRequests = data.workRequests.map((wr) => ({
    id: wr.id,
    ref: wr.displayRef,
    title: wr.title,
    client: wr.clientName ?? nameOf(wr.clientId),
    status: wr.status,
  }));

  return {
    users: data.users.map(toUserRow),
    workRequests,
    materials: data.materials.map((m) => ({ code: m.code, name: m.name, unit: m.unitOfMeasure })),
    warehouses: data.warehouses,
    inspections,
    tasks: [],
    companyRequests,
    supplierOffers: [],
    messages,
    projects,
    nextProject: 0,
    quotations: [],
    stocks: [],
    requests: [],
    records: [...paymentRecords, ...complaintRecords, ...accountRecords],
  };
}

/** The signed-in Administrator as an admin "profile": Finance admins see Finance only (BD-10 interim rule). */
export function adminProfileFor(user) {
  const name = user?.name || "Administrator";
  const initials = name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  return {
    name,
    role: user?.administrator?.title || "Administrator",
    initials,
    groups: user?.administrator?.department === "Finance" ? ["Finance"] : null,
  };
}

const ACCOUNT_DECISIONS = { Activate: "Active", Reject: "Inactive" };

/**
 * Maps an admin action onto the API and returns a Promise of the notice to show, or of null when
 * nothing needs saving. Actions with no endpoint yet throw synchronously, so the drawer or composer
 * that started them shows the reason inline instead of pretending the change was saved.
 *
 * `api` holds the server calls (see AdminPage's `liveAdminApi`); the server takes the acting admin
 * from the session, never from these arguments.
 */
export function dispatchAdminCommand(command, db, api) {
  const { action } = command;
  // The schema has no read/unread column, so opening a conversation changes nothing on the server.
  if (action === "readMessage") return Promise.resolve(null);

  if (action === "setAccountStatus") {
    return api.updateAccountStatus(Number(command.id), command.status).then(() => `Account #${command.id} set to ${command.status}.`);
  }

  if (action === "sendMessage") {
    const conversation = db.messages.find((m) => m.id === command.id);
    if (!conversation) throw new Error("This conversation is no longer available.");
    const input = { recipientId: conversation.counterpartyId, subject: command.subject || conversation.subject, body: command.text };
    return api.sendMessage(input).then(() => `Message sent to ${conversation.from}.`);
  }

  if (action === "scheduleInspection") {
    return api.createInspection(command.input).then(() => "Inspection scheduled.");
  }
  if (action === "issueMaterialRequest") {
    return api.createCompanyMaterialRequest(command.input).then(() => "Material request issued.");
  }

  const record = db.records.find((r) => r.id === command.id);
  if (record?.kind === "account" && ACCOUNT_DECISIONS[action]) {
    const status = ACCOUNT_DECISIONS[action];
    return api.updateAccountStatus(record.userId, status).then(() => `${record.who} set to ${status}.`);
  }
  if (record?.kind === "complaint" && action === "Resolve") {
    return api.updateComplaintStatus(record.complaintId, "Resolved").then(() => `${record.id} resolved.`);
  }
  // Rejecting a payment waits for BD-01, so only Verify reaches the server.
  if (record?.kind === "payment" && action === "Verify") {
    return api.verifyPayment(record.id).then(() => `Payment ${record.id} verified.`);
  }

  throw new Error(`“${action}” isn't available on the server yet. Nothing was changed.`);
}

/**
 * Builds the ADM-006 body from the schedule-inspection form. `when` is a datetime-local value
 * (the admin's local time), sent as an ISO instant; `workRequestIds` are the ticked work requests.
 */
export function inspectionInputFrom(values, workRequestIds = []) {
  const when = new Date(values.when);
  if (!values.when || Number.isNaN(when.getTime())) throw new Error("Choose the inspection date and time.");
  return {
    projectId: Number(values.projectId),
    condEngineerId: Number(values.condEngineerId),
    assignmentDate: values.assignmentDate,
    date: when.toISOString(),
    description: String(values.description ?? "").trim(),
    notes: String(values.notes ?? "").trim() || null,
    estimatedCost: Number(values.estimatedCost),
    workRequestIds: [...new Set(workRequestIds.map(Number))],
  };
}

/** Builds the ADM-012 body from the material-request form: a warehouse, dates and target-price lines. */
export function materialRequestInputFrom(values, lines) {
  return {
    warehouseId: Number(values.warehouseId),
    issueDate: values.issueDate,
    closingDate: values.closingDate || null,
    items: lines.map((line) => ({ materialCode: line.code, targetUnitPrice: Number(line.price) })),
  };
}
