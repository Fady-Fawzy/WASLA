// Turns the Admin page's API lists into the workspace state the admin panels render, and maps
// admin actions onto the API. Panels were built against demoData.js, so this reproduces its shape:
// display references ("PR-01"), names instead of IDs, and payments/complaints/pending accounts as
// review records.
import { deriveDisplayRef } from "../../services/api/mappers.js";
import { isAwardedOffer, offerKeyOf } from "../../services/schema/offerStatus.js";
import { localIsoDate } from "../../utils/dateFormat.js";
import { adminAccess, adminTypeForTitle, receivesComplaints, setMaterialCatalog } from "./operations.js";
import { STALE_SUGGESTION_CODES, buildMovementView, staleSuggestionMessage } from "./movementModel.js";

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
 * Builds the admin workspace state from the lists AdminApiShell loads. `workRequests` is what the
 * schedule-inspection form offers to link. It also registers the server's material catalog, so the
 * panels' material lookups show real names and units.
 */
export function buildAdminWorkspace(data, me) {
  const usersById = new Map(data.users.map((u) => [u.userId, u]));
  const nameOf = (userId) => usersById.get(userId)?.name ?? deriveDisplayRef("USR", userId);
  const projectRef = (projectId) => (projectId == null ? null : deriveDisplayRef("PR", projectId));
  const warehousesById = new Map(data.warehouses.map((w) => [w.id, w]));
  const warehouseName = (warehouseId) => warehousesById.get(warehouseId)?.name ?? deriveDisplayRef("WAR", warehouseId);
  const materials = data.materials.map((m) => ({ code: m.code, name: m.name, unit: m.unitOfMeasure }));
  setMaterialCatalog(materials);

  // A project's client is the client of the work request its quotation answers.
  const workRequestsById = new Map(data.workRequests.map((wr) => [wr.id, wr]));
  const quotationsById = new Map(data.quotations.map((q) => [q.id, q]));
  const clientNameOfRequest = (wr) => (wr ? wr.clientName ?? nameOf(wr.clientId) : "—");
  const projectByQuotation = new Map(data.projects.map((p) => [p.clientQuotationId, p]));

  const projects = data.projects.map((p) => ({
    id: p.displayRef,
    numericId: p.id,
    name: p.name,
    client: clientNameOfRequest(workRequestsById.get(quotationsById.get(p.clientQuotationId)?.workRequestId)),
    status: p.status,
    completion: p.completionPercent,
    engineer: nameOf(p.leaderEngId),
    leaderEngId: p.leaderEngId,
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
    numericId: i.id,
    project: projectRef(i.projectId),
    projectId: i.projectId,
    // A booking an administrator has not confirmed yet has no engineer.
    condEngineerId: i.condEngineerId,
    engineer: i.condEngineerId == null ? "Unassigned" : i.condEngineerName ?? nameOf(i.condEngineerId),
    date: localDay(i.date),
    // The full date-time: a Client's preferred visit time.
    dateTime: i.date,
    assignmentDate: i.assignmentDate,
    estimatedCost: i.estimatedCost,
    status: i.status,
    description: i.description,
    notes: i.notes,
    // Every linked work request, not just the first (an inspection can cover several).
    workRequests: i.workRequestIds.map((id) => deriveDisplayRef("WR", id)),
    // The linked requests with their title and client, so a Client's booking says what it is for.
    linkedRequests: i.workRequestIds.map((id) => {
      const wr = workRequestsById.get(id);
      return { id, ref: deriveDisplayRef("WR", id), title: wr?.title ?? null, client: wr ? clientNameOfRequest(wr) : null };
    }),
  }));

  const companyRequests = data.companyRequests.map((r) => {
    const items = r.items.map((line) => ({ code: line.materialCode, target: line.targetUnitPrice }));
    return {
      id: r.displayRef,
      warehouse: warehouseName(r.warehouseId),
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

  // Supplier payments: an admin records them for a supplier offer and the offer's supplier verifies
  // them, so the admin never decides them. Client payments (no offer): the client records them for a
  // project and an admin verifies them.
  const projectsByRef = new Map(projects.map((p) => [p.id, p]));
  const supplierOfOffer = new Map(data.supplierOffers.map((o) => [o.id, o.supplierId]));
  const paymentRecords = data.payments.map((p) => {
    const paidOn = localDay(p.date);
    const project = projectRef(p.projectId);
    const shared = {
      amount: p.amount,
      project,
      paymentKind: p.kind,
      validationLink: p.validationLink,
      verificationDate: localDay(p.verificationDate),
    };
    if (p.kind === "client") {
      const payer = projectsByRef.get(project)?.client ?? "—";
      return review(
        p.payRef,
        "payment",
        p.status === "Pending" ? "Verify client payment" : "Client payment",
        payer,
        paidOn,
        p.status,
        {
          "Transaction reference": p.payRef,
          Client: payer,
          "Payment date": paidOn,
          "Validation link": p.validationLink ?? "—",
        },
        // On a client payment Admin_id is the administrator who decided it.
        { ...shared, reviewer: p.status === "Pending" ? undefined : nameOf(p.adminId) },
      );
    }
    const offerRef = deriveDisplayRef("SO", p.supplierOfferId);
    const supplierId = supplierOfOffer.get(p.supplierOfferId);
    const supplier = supplierId ? nameOf(supplierId) : `Supplier of ${offerRef}`;
    return review(
      p.payRef,
      "payment",
      p.status === "Pending" ? "Awaiting supplier verification" : "Supplier payment",
      supplier,
      paidOn,
      p.status,
      {
        "Transaction reference": p.payRef,
        Supplier: supplier,
        "Supplier offer": offerRef,
        // On a supplier payment Admin_id is the administrator who recorded it.
        "Recorded by": nameOf(p.adminId),
        "Payment date": paidOn,
        "Validation link": p.validationLink ?? "—",
      },
      { ...shared, supplierOfferId: offerRef, decider: "supplier", reviewer: p.status === "Pending" ? undefined : supplier },
    );
  });

  // The Super Admin receives every complaint; the server sends any other admin only the ones they filed (`mine`).
  const ownComplaintsOnly = !receivesComplaints(me);
  const complaintRecords = data.complaints.map((c) =>
    review(
      c.displayRef,
      "complaint",
      c.subject,
      nameOf(c.compUserId),
      localDay(c.sentDate),
      c.status,
      { Contact: nameOf(c.compUserId), Details: c.body },
      { complaintId: c.id, mine: ownComplaintsOnly },
    ),
  );

  const accountRecords = data.users
    // Pending Workers and Engineers are job applicants, reviewed on the Job Applications page.
    .filter((u) => u.accStatus === "Pending" && u.role && u.role !== "Worker" && u.role !== "Engineer")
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

  // A work request has a project once one was made from its quotation.
  const projectRefByRequest = new Map(
    data.projects.map((p) => [quotationsById.get(p.clientQuotationId)?.workRequestId, p.displayRef]).filter(([wrId]) => wrId != null),
  );
  const workRequests = data.workRequests.map((wr) => ({
    id: wr.id,
    ref: wr.displayRef,
    title: wr.title,
    client: clientNameOfRequest(wr),
    status: wr.status,
    project: projectRefByRequest.get(wr.id) ?? null,
  }));

  const workRecords = data.workRequests.map((wr) =>
    review(
      wr.displayRef,
      "work",
      wr.title,
      clientNameOfRequest(wr),
      localDay(wr.submissionDate),
      wr.status,
      {
        Client: clientNameOfRequest(wr),
        Email: usersById.get(wr.clientId)?.email ?? "—",
        "Site address": wr.siteAddress || "—",
        Brief: wr.description || "—",
      },
      { workRequestId: wr.id },
    ),
  );

  const quotations = data.quotations.map((q) => {
    const wr = workRequestsById.get(q.workRequestId);
    const linked = projectByQuotation.get(q.id);
    return {
      id: q.displayRef,
      numericId: q.id,
      name: wr?.title ?? deriveDisplayRef("WR", q.workRequestId),
      client: clientNameOfRequest(wr),
      location: wr?.siteAddress ?? "—",
      engineer: linked ? nameOf(linked.leaderEngId) : "—",
      budget: q.proposedTotalAmount,
      issueDate: q.issueDate,
      end: q.validUntilDate,
      summary: q.summary,
      status: q.decisionStatus,
      project: linked?.displayRef ?? null,
      requestId: deriveDisplayRef("WR", q.workRequestId),
    };
  });

  const tasks = data.tasks.map((t) => {
    const workerNames = t.assignedWorkers.map((w) => w.name);
    return {
      id: t.displayRef,
      numericId: t.id,
      project: projectRef(t.projectId),
      name: t.name,
      description: t.description,
      supervisor: nameOf(t.supervisorEngId),
      // Panels match a worker by name; a task can have several, so all of them are kept too.
      worker: workerNames[0] ?? null,
      workers: workerNames,
      start: t.startDate,
      due: t.deadlineDate,
      assigned: t.assignedWorkers[0]?.assignmentDate ?? null,
      status: t.taskStatus,
      done: t.taskStatus === "Completed",
    };
  });

  // Panels compare offers line by line (one material each), so each offer line is a row. A
  // single-line offer keeps its plain reference.
  const supplierOffers = data.supplierOffers.flatMap((o) =>
    o.items.map((line) => ({
      id: o.items.length > 1 ? `${o.displayRef}/${line.materialCode}` : o.displayRef,
      offerId: o.id,
      offerRef: o.displayRef,
      requestId: deriveDisplayRef("CMR", o.companyMaterialRequestId),
      supplier: nameOf(o.supplierId),
      code: line.materialCode,
      qty: line.qty,
      price: line.unitPrice,
      issued: localDay(o.submissionDate),
      validityDays: o.validityDays,
      valid: o.validUntilDate,
      status: o.status,
    })),
  );

  const stocks = [
    ...data.warehouseStock.map((s) => ({
      site: warehouseName(s.warehouseId),
      warehouseId: s.warehouseId,
      code: s.materialCode,
      availableQuantity: s.availableQuantity,
    })),
    ...data.projectStock.map((s) => ({
      site: projectRef(s.projectId),
      projectId: s.projectId,
      code: s.materialCode,
      allocated: s.allocatedQuantity,
      consumed: s.consumedQuantity,
    })),
  ];

  const requests = data.projectRequests.map((r) => {
    // Each line carries what the system has lined up for it: covered (approved or completed transfers),
    // delivered (completed ones) and shortage (what no suggestion can source).
    const items = r.items.map((line) => ({
      code: line.materialCode,
      qty: line.quantity,
      covered: line.coveredQuantity ?? 0,
      delivered: line.deliveredQuantity ?? 0,
      shortage: line.shortageQuantity ?? 0,
    }));
    return {
      id: r.displayRef,
      numericId: r.id,
      project: projectRef(r.projectId),
      priority: r.priority,
      status: r.status,
      date: r.date,
      neededBy: r.neededByDate,
      notes: r.notes,
      code: items[0]?.code ?? "",
      qty: items[0]?.qty ?? 0,
      items,
    };
  });

  // Transfers are review records, like in the demo: Pending ones wait for an admin decision. A
  // missing project end is the warehouse; the panels show `from`/`to` as references, the title as names.
  const projectNameByRef = new Map(data.projects.map((p) => [p.displayRef, p.name]));
  const transferSite = (projectId, warehouseId) =>
    projectId != null ? projectRef(projectId) : warehouseId != null ? warehouseName(warehouseId) : "—";
  const transferRecords = data.transfers.map((t) => {
    const from = transferSite(t.sourceProjectId, t.involvedWarehouseId);
    const to = transferSite(t.destinationProjectId, t.involvedWarehouseId);
    const items = t.items.map((line) => ({ code: line.materialCode, qty: line.quantity }));
    const nameOfSite = (ref) => projectNameByRef.get(ref) ?? ref;
    return review(
      t.displayRef,
      "transfer",
      `${t.type || "Transfer"}: ${items.map((i) => i.code).join(", ") || "no materials"}`,
      `${nameOfSite(from)} → ${nameOfSite(to)}`,
      localDay(t.date),
      t.status,
      {},
      { mtId: t.id, transferType: t.type, from, to, code: items[0]?.code ?? "", qty: items[0]?.qty ?? 0, items },
    );
  });

  // One offer review per company request that has offers: it waits for a decision while the
  // request is Open and some offer is still Submitted. `offer` is the accepted offer's reference
  // (the whole offer, not one of its material lines), once there is one.
  const offerRecords = [];
  for (const request of companyRequests) {
    const rows = supplierOffers.filter((o) => o.requestId === request.id);
    if (!rows.length) continue;
    const reviewId = request.id.replace(/^CMR/, "OFR");
    const waiting = request.status === "Open" && rows.some((o) => o.status === "Submitted");
    request.reviewId = reviewId;
    offerRecords.push(
      review(
        reviewId,
        "offer",
        `Compare supplier offers for ${request.id}`,
        request.id,
        request.issueDate,
        waiting ? "Pending" : request.status === "Open" ? "No open offers" : request.status,
        { Request: request.id, Warehouse: request.warehouse, "Closing date": request.closingDate ?? "—" },
        { offer: offerKeyOf(rows.find((o) => isAwardedOffer(o.status))) ?? undefined },
      ),
    );
  }

  const movement = buildMovementView(data.movement, { projects, warehouses: data.warehouses, requests });

  return {
    users: data.users.map(toUserRow),
    workRequests,
    materials,
    warehouses: data.warehouses,
    inspections,
    tasks,
    companyRequests,
    supplierOffers,
    messages,
    projects,
    nextProject: 0,
    // Lists the server had more rows for than one page holds (see AdminApiShell).
    truncated: data.truncated ?? [],
    quotations,
    stocks,
    requests,
    // The suggested material movements (Super and Material Admin only), with names and units resolved.
    movement,
    records: [...workRecords, ...transferRecords, ...offerRecords, ...paymentRecords, ...complaintRecords, ...accountRecords],
  };
}

/** The signed-in Administrator as an admin "profile": Finance admins see Finance only (BD-10 interim rule). */
export function adminProfileFor(user) {
  const name = user?.name || "Administrator";
  const initials = name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  // Atitle holds the admin type (Super / General / Material Admin); see ADMIN_TYPES.
  const title = user?.administrator?.title;
  return { name, role: title || "Administrator", initials, ...adminAccess(adminTypeForTitle(title)) };
}

const ACCOUNT_DECISIONS = { Activate: "Active", Reject: "Inactive" };
const WORK_DECISIONS = { Approve: "Approved", Reject: "Rejected" };
const TRANSFER_CHANGES = { Approve: "Approved", Reject: "Rejected", "Complete transfer": "Completed" };
const PAYMENT_DECISIONS = { Verify: "Verified", Reject: "Rejected" };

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

  if (action === "fileComplaint") {
    return api.createComplaint({ subject: command.subject, body: command.body }).then((c) => `${c.displayRef ?? "Complaint"} sent to the Super Admin.`);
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
  if (action === "confirmInspection") {
    return api
      .confirmInspection(command.siId, command.input)
      .then((si) => `${si.displayRef} scheduled${si.condEngineerName ? ` with ${si.condEngineerName}` : ""}.`);
  }
  if (action === "issueMaterialRequest") {
    return api.createCompanyMaterialRequest(command.input).then(() => "Material request issued.");
  }
  if (action === "createQuotation") {
    return api.createQuotation(command.input).then((q) => `Quotation ${q.displayRef} issued.`);
  }
  if (action === "updateQuotation") {
    return api.updateQuotation(command.cqId, command.input).then(() => "Quotation updated.");
  }
  if (action === "createProject") {
    return api.createProject(command.input).then((p) => `Project ${p.displayRef} created.`);
  }
  if (action === "updateProject") {
    return api.updateProject(command.projectId, command.input).then((p) => `Project ${p.displayRef} updated.`);
  }
  if (action === "createTransfer") {
    return api.createTransfer(command.input).then((t) => `Transfer ${t.displayRef} created and waiting for approval.`);
  }
  if (action === "setRequestStatus") {
    return api.setRequestStatus(command.pmrId, command.status).then((r) => `${r.displayRef} ${command.status.toLowerCase()}.`);
  }
  if (action === "decideSuggestion") {
    const approved = command.decision === "Approve";
    return api
      .decideSuggestion({ key: command.key, decision: command.decision, lines: command.lines, sources: command.sources })
      .then(({ transfers }) => {
        const refs = transfers.map((t) => t.displayRef);
        const named = refs.length > 1 ? `${refs.slice(0, -1).join(", ")} and ${refs[refs.length - 1]}` : refs[0];
        return approved
          ? `Movement approved as ${named}. Complete ${refs.length > 1 ? "them" : "it"} once the material has moved.`
          : `Movement rejected and recorded as ${named}.`;
      })
      .catch((problem) => {
        // The queue moved on while the admin looked at it: say so plainly (the page reloads the queue).
        if (STALE_SUGGESTION_CODES.includes(problem?.code)) {
          throw Object.assign(new Error(staleSuggestionMessage(problem.code)), { code: problem.code });
        }
        throw problem;
      });
  }
  if (action === "createWarehouse") {
    return api.createWarehouse(command.input).then((w) => `${w.name} added as ${w.displayRef}.`);
  }
  if (action === "createStaff") {
    return api.createStaff(command.input).then((u) => `${u.name} added as an Active administrator.`);
  }
  if (action === "recordPayment") {
    return api.recordPayment(command.input).then((p) => `Payment ${p.payRef} recorded and waiting for verification.`);
  }
  if (action === "assignWorker") {
    const input = command.input;
    return api
      .assignWorker(command.workerUserId, input)
      .then(() => (input.taskId == null ? "Worker released from their task." : "Worker assigned."));
  }

  const record = db.records.find((r) => r.id === command.id);
  if (record?.kind === "account" && ACCOUNT_DECISIONS[action]) {
    const status = ACCOUNT_DECISIONS[action];
    return api.updateAccountStatus(record.userId, status).then(() => `${record.who} set to ${status}.`);
  }
  if (record?.kind === "work" && WORK_DECISIONS[action]) {
    const status = WORK_DECISIONS[action];
    return api.decideWorkRequest(record.workRequestId, status).then(() => `${record.id} ${status.toLowerCase()}.`);
  }
  if (record?.kind === "complaint" && action === "Resolve") {
    return api.updateComplaintStatus(record.complaintId, "Resolved").then(() => `${record.id} resolved.`);
  }
  if (record?.kind === "payment" && PAYMENT_DECISIONS[action]) {
    if (record.decider === "supplier") throw Error("The supplier who made the offer verifies this payment.");
    const status = PAYMENT_DECISIONS[action];
    return api.decidePayment(record.id, status).then(() => `Payment ${record.id} ${status.toLowerCase()}.`);
  }
  if (record?.kind === "transfer" && TRANSFER_CHANGES[action]) {
    const status = TRANSFER_CHANGES[action];
    return api.setTransferStatus(record.mtId, status).then(() => `Transfer ${record.id} ${status.toLowerCase()}.`);
  }
  if (record?.kind === "offer" && (action === "Select offer" || action === "Reject")) {
    // The drawer passes the whole offer the admin picked (its reference). Accepting it accepts every
    // material line, and the server rejects the request's other Submitted offers and awards it.
    const row = db.supplierOffers.find((o) => offerKeyOf(o) === command.offer && o.requestId === record.who);
    if (!row) throw new Error(action === "Reject" ? "Choose the offer to reject." : "Choose an offer first.");
    const status = action === "Reject" ? "Rejected" : "Accepted";
    return api
      .decideSupplierOffer(row.offerId, status)
      .then(() =>
        status === "Accepted"
          ? `${row.supplier}'s offer ${offerKeyOf(row)} accepted; the other offers on ${record.who} were rejected and it is awarded.`
          : `${row.supplier}'s offer ${offerKeyOf(row)} rejected.`,
      );
  }

  throw new Error(`“${action}” isn't available on the server yet. Nothing was changed.`);
}

/**
 * Builds the ADM-006 body from the schedule-inspection form. `when` is a datetime-local value
 * (the admin's local time), sent as an ISO instant. `subject` says what the inspection is for:
 * "project" sends only `projectId`, "workRequest" sends only `workRequestId` (one with no project
 * yet). Never both: the server refuses that too.
 */
export function inspectionInputFrom(values) {
  const when = new Date(values.when);
  if (!values.when || Number.isNaN(when.getTime())) throw new Error("Choose the inspection date and time.");
  const forRequest = values.subject === "workRequest";
  const target = forRequest ? values.workRequestId : values.projectId;
  if (!target) throw new Error(forRequest ? "Choose the work request." : "Choose the project.");
  return {
    ...(forRequest ? { workRequestId: Number(target) } : { projectId: Number(target) }),
    condEngineerId: Number(values.condEngineerId),
    assignmentDate: values.assignmentDate,
    date: when.toISOString(),
    description: String(values.description ?? "").trim(),
    notes: String(values.notes ?? "").trim() || null,
    estimatedCost: Number(values.estimatedCost),
  };
}

/**
 * Builds the confirm-booking body from the assign-engineer form: the engineer, the assignment date
 * (a local calendar day) and the estimated cost. A booking is for a work request, so it never takes
 * a project. Empty fields are refused here rather than sent as 0.
 */
export function inspectionConfirmationFrom(values) {
  if (!values.condEngineerId) throw new Error("Choose the conducting engineer.");
  if (!values.assignmentDate) throw new Error("Choose the assignment date.");
  const costText = String(values.estimatedCost ?? "").trim();
  if (!costText) throw new Error("Enter the estimated cost.");
  const estimatedCost = Number(costText);
  if (!Number.isFinite(estimatedCost) || estimatedCost < 0) throw new Error("The estimated cost must be 0 or more.");
  return { condEngineerId: Number(values.condEngineerId), assignmentDate: values.assignmentDate, estimatedCost };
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

/** Builds the ADM-004 body (or the PATCH body when editing) from the quotation form. */
export function quotationInputFrom(values) {
  const input = {
    issueDate: values.issueDate,
    validUntilDate: values.validUntilDate,
    proposedTotalAmount: Number(values.proposedTotalAmount),
    summary: values.summary?.trim() || null,
  };
  if (values.workRequestId !== undefined) input.workRequestId = Number(values.workRequestId);
  return input;
}

/** Builds the ENG-005 body from the worker-assignment form; "release" frees the worker. */
export function workerAssignmentInputFrom(values) {
  if (values.taskId === "release") return { taskId: null, assignmentDate: null };
  return { taskId: Number(values.taskId), assignmentDate: values.assignmentDate };
}

/** Builds the ADM-005 body from the create-project form. */
export function projectInputFrom(values) {
  return {
    clientQuotationId: Number(values.clientQuotationId),
    name: String(values.name ?? "").trim(),
    location: String(values.location ?? "").trim(),
    approvedBudget: Number(values.approvedBudget),
    startDate: values.startDate,
    targetDate: values.targetDate,
    leaderEngId: Number(values.leaderEngId),
    assignmentDate: values.assignmentDate,
  };
}

/** Builds the project PATCH body: only what differs from `project` is sent. */
export function projectPatchFrom(values, project) {
  const patch = {};
  if (values.leaderEngId && Number(values.leaderEngId) !== project.leaderEngId) patch.leaderEngId = Number(values.leaderEngId);
  if (values.targetDate && values.targetDate !== project.end) patch.targetDate = values.targetDate;
  if (values.status && values.status !== project.status) patch.status = values.status;
  if (!Object.keys(patch).length) throw new Error("Change the leader, target date or status first.");
  return patch;
}

/** Which ends each transfer type has: a source project, a destination project, a warehouse. */
export const TRANSFER_ENDS = {
  "Warehouse to Project": { source: false, destination: true, warehouse: true },
  "Project to Project": { source: true, destination: true, warehouse: false },
  "Project to Warehouse": { source: true, destination: false, warehouse: true },
};

/** Builds the ADM-010 body from the new-transfer form; ends the type doesn't use are sent as null. */
export function transferInputFrom(values, lines) {
  const ends = TRANSFER_ENDS[values.type];
  if (!ends) throw new Error("Choose the transfer type.");
  const id = (on, value) => (on && value ? Number(value) : null);
  return {
    type: values.type,
    sourceProjectId: id(ends.source, values.sourceProjectId),
    destinationProjectId: id(ends.destination, values.destinationProjectId),
    involvedWarehouseId: id(ends.warehouse, values.involvedWarehouseId),
    items: lines.map((line) => ({ materialCode: line.code, quantity: Number(line.qty) })),
  };
}

/** Builds the ADM-014 body from the record-payment form. Admins record supplier payments only. */
export function paymentInputFrom(values) {
  return {
    payRef: String(values.payRef ?? "").trim(),
    amount: Number(values.amount),
    date: values.date,
    supplierOfferId: Number(values.supplierOfferId),
    validationLink: String(values.validationLink ?? "").trim() || null,
  };
}
