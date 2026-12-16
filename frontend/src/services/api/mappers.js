// This module maps Backend SQL/API DTOs into schema-aligned React view models.
import { addIsoDays, localIsoDate } from "../../utils/dateFormat.js";

function pick(dto, ...keys) {
  if (!dto || typeof dto !== "object") return undefined;
  for (const key of keys) {
    if (dto[key] !== undefined) return dto[key];
  }
  return undefined;
}

export function deriveDisplayRef(prefix, id) {
  if (id == null || id === "") return "—";
  const num = Number(id);
  if (Number.isInteger(num) && num >= 0 && num < 100) {
    return `${prefix}-${String(num).padStart(2, "0")}`;
  }
  return `${prefix}-${id}`;
}

export function resolveSubtypeRole(dto) {
  const direct = pick(dto, "role", "subtype");
  if (direct) return direct;
  if (pick(dto, "administrator", "Administrator")) return "Administrator";
  if (pick(dto, "engineer", "Engineer")) return "Engineer";
  if (pick(dto, "client", "Client")) return "Client";
  if (pick(dto, "supplier", "Supplier")) return "Supplier";
  if (pick(dto, "worker", "Worker")) return "Worker";
  return null;
}

export function mapUserAccountDto(dto) {
  const userId = pick(dto, "User_ID", "userId", "id");
  const role = resolveSubtypeRole(dto);
  const admin = pick(dto, "administrator", "Administrator");
  const engineer = pick(dto, "engineer", "Engineer");
  const client = pick(dto, "client", "Client");
  const supplier = pick(dto, "supplier", "Supplier");
  const worker = pick(dto, "worker", "Worker");

  return {
    userId,
    displayRef: deriveDisplayRef("USR", userId),
    name: pick(dto, "Uname", "name") ?? "",
    avatar: pick(dto, "avatar") ?? null,
    phone: pick(dto, "Uphone_number", "phone") ?? null,
    email: pick(dto, "Uemail", "email") ?? "",
    createdAt: pick(dto, "Ucreation_date", "createdAt", "creationDate") ?? null,
    accStatus: pick(dto, "Uacc_status", "accStatus", "status") ?? "Pending",
    role,
    administrator: admin
      ? {
          title: pick(admin, "Atitle", "title"),
          salary: Number(pick(admin, "Asalary", "salary") ?? 0),
        }
      : null,
    engineer: engineer
      ? {
          specialization: pick(engineer, "ENGspecialization", "specialization"),
          yearsOfExp: Number(pick(engineer, "ENGyear_of_exp", "yearsOfExp") ?? 0),
          salary: Number(pick(engineer, "ENGsalary", "salary") ?? 0),
        }
      : null,
    client: client ? { address: pick(client, "Caddress", "address") ?? "" } : null,
    supplier: supplier
      ? {
          taxRegNo: pick(supplier, "Stax_reg_no", "taxRegNo") ?? "",
          rating: pick(supplier, "Srating", "rating") ?? null,
          address: pick(supplier, "Saddress", "address") ?? "",
        }
      : null,
    worker: worker
      ? {
          salary: Number(pick(worker, "Wsalary", "salary") ?? 0),
          skills: pick(worker, "Wskills", "skills") ?? null,
          availability: Boolean(pick(worker, "Wavailability", "availability")),
          taskId: pick(worker, "Task_ID", "taskId") ?? null,
          assignmentDate: pick(worker, "Assignment_date", "assignmentDate") ?? null,
        }
      : null,
  };
}

export function mapWorkRequestDto(dto, clientsById = new Map()) {
  const id = pick(dto, "WR_ID", "wrId", "id");
  const clientId = pick(dto, "Client_id", "clientId");
  const client = clientsById.get(clientId);
  return {
    id,
    displayRef: deriveDisplayRef("WR", id),
    title: pick(dto, "WRtitle", "title") ?? "",
    description: pick(dto, "WRdescription", "description") ?? "",
    siteAddress: pick(dto, "WRsite_address", "siteAddress") ?? "",
    submissionDate: pick(dto, "WRsubmission_date", "submissionDate") ?? null,
    status: pick(dto, "WRstatus", "status") ?? "Pending",
    clientId,
    clientName: client?.name ?? pick(dto, "clientName") ?? null,
  };
}

export function mapClientQuotationDto(dto, { hasAcceptedSibling = false, today = localIsoDate() } = {}) {
  const id = pick(dto, "CQ_ID", "cqId", "id");
  const status = pick(dto, "QCdecision_status", "decisionStatus", "status") ?? "Pending";
  const validUntilDate = pick(dto, "CQvalid_until_date", "validUntilDate") ?? "";
  const isExpired = Boolean(validUntilDate && validUntilDate < today);
  return {
    id,
    displayRef: deriveDisplayRef("CQ", id),
    issueDate: pick(dto, "CQissue_date", "issueDate") ?? null,
    validUntilDate,
    proposedTotalAmount: Number(pick(dto, "CQproposed_total_amount", "proposedTotalAmount") ?? 0),
    summary: pick(dto, "QCsummary", "summary") ?? null,
    decisionStatus: status,
    adminId: pick(dto, "Admin_id", "adminId") ?? null,
    workRequestId: pick(dto, "Work_request_id", "workRequestId") ?? null,
    isExpired,
    canRespond: status === "Pending" && !isExpired && !hasAcceptedSibling,
  };
}

export function mapProjectDto(dto) {
  const id = pick(dto, "P_ID", "pId", "id");
  const status = pick(dto, "Pstatus", "status") ?? "Planning";
  return {
    id,
    displayRef: deriveDisplayRef("PR", id),
    name: pick(dto, "Pname", "name") ?? "",
    location: pick(dto, "Plocation", "location") ?? "",
    approvedBudget: Number(pick(dto, "Papproved_budget", "approvedBudget") ?? 0),
    status,
    completionPercent: Number(pick(dto, "Pcompletion_percent", "completionPercent") ?? 0),
    startDate: pick(dto, "Pstart_date", "startDate") ?? null,
    targetDate: pick(dto, "Ptarget_date", "targetDate") ?? null,
    actualEndDate: pick(dto, "Pactual_end_date", "actualEndDate") ?? null,
    leaderEngId: pick(dto, "Leader_eng_id", "leaderEngId") ?? null,
    leaderEngName: pick(dto, "leaderEngName") ?? null,
    assignmentDate: pick(dto, "Assignment_date", "assignmentDate") ?? null,
    clientQuotationId: pick(dto, "Client_quotation_id", "clientQuotationId") ?? null,
    isOperational: status === "In progress",
    isReadOnly: status === "On hold" || status === "Completed",
  };
}

export function mapProjectTaskDto(dto, { workers = [], today = localIsoDate() } = {}) {
  const id = pick(dto, "PT_ID", "ptId", "id");
  const deadlineDate = pick(dto, "PTdeadline_date", "deadlineDate") ?? "";
  const taskStatus = pick(dto, "PTtask_status", "taskStatus", "status") ?? "In progress";
  // The API sends the assigned workers inline; the demo store passes its worker directory instead.
  const assignedWorkers = Array.isArray(dto?.assignedWorkers) ? dto.assignedWorkers : workers
    .filter((entry) => (entry.worker?.taskId ?? entry.Task_ID ?? entry.taskId) === id)
    .map((entry) => ({
      userId: entry.userId ?? entry.User_ID,
      name: entry.name ?? entry.Uname,
      skills: entry.worker?.skills ?? entry.Wskills ?? null,
      availability: entry.worker?.availability ?? Boolean(entry.Wavailability),
      assignmentDate: entry.worker?.assignmentDate ?? entry.Assignment_date ?? null,
    }));

  return {
    id,
    displayRef: deriveDisplayRef("PT", id),
    name: pick(dto, "PTname", "name") ?? "",
    description: pick(dto, "PTdescription", "description") ?? null,
    startDate: pick(dto, "PTstart_date", "startDate") ?? null,
    deadlineDate,
    taskStatus,
    supervisorEngId: pick(dto, "Supervisor_eng_id", "supervisorEngId") ?? null,
    supervisorName: pick(dto, "supervisorName") ?? null,
    projectId: pick(dto, "Project_ID", "projectId") ?? null,
    assignedWorkers,
    isOverdue: Boolean(taskStatus !== "Completed" && deadlineDate && deadlineDate < today),
  };
}

export function mapWorkerAssignmentView(account, tasks = [], projects = [], directoryById = new Map()) {
  const mappedAccount = account?.role ? account : mapUserAccountDto(account);
  const taskId = mappedAccount.worker?.taskId ?? null;
  if (!taskId) {
    return { worker: mappedAccount, assignedTask: null, project: null, supervisor: null, mainEngineer: null, isReadOnly: true };
  }
  const taskRaw = tasks.find((row) => (row.PT_ID ?? row.id) === taskId) ?? null;
  const assignedTask = taskRaw ? (taskRaw.displayRef ? taskRaw : mapProjectTaskDto(taskRaw, { workers: [mappedAccount] })) : null;
  const projectRaw = assignedTask ? projects.find((p) => (p.P_ID ?? p.id) === assignedTask.projectId) ?? null : null;
  const project = projectRaw ? (projectRaw.displayRef ? projectRaw : mapProjectDto(projectRaw)) : null;
  const supervisor = assignedTask ? directoryById.get(assignedTask.supervisorEngId) ?? null : null;
  const mainEngineer = project ? directoryById.get(project.leaderEngId) ?? null : null;
  const isReadOnly = Boolean(
    !project ||
    project.isReadOnly ||
    !assignedTask ||
    assignedTask.taskStatus === "Completed" ||
    mappedAccount.accStatus !== "Active",
  );
  return { worker: mappedAccount, assignedTask, project, supervisor, mainEngineer, isReadOnly };
}

/**
 * A Client-booked inspection has no engineer, assignment date, project or cost until an
 * administrator confirms it, so those fields stay null here rather than turning into 0.
 */
export function mapSiteInspectionDto(dto, workRequestLinks = []) {
  const id = pick(dto, "SI_ID", "siId", "id");
  const estimatedCost = pick(dto, "SIestimated_cost", "estimatedCost");
  const projectId = pick(dto, "P_ID", "projectId");
  const linked = workRequestLinks.filter((row) => (row.SI_ID ?? row.siId) === id).map((row) => row.WR_ID ?? row.wrId);
  const inline = pick(dto, "workRequestIds");
  return {
    id,
    displayRef: deriveDisplayRef("SI", id),
    date: pick(dto, "SIdate", "date") ?? null,
    description: pick(dto, "SIdescription", "description") ?? "",
    notes: pick(dto, "SInotes", "notes") ?? null,
    estimatedCost: estimatedCost == null ? null : Number(estimatedCost),
    status: pick(dto, "SIstatus", "status") ?? "Scheduled",
    condEngineerId: pick(dto, "Cond_Engineer_ID", "condEngineerId") ?? null,
    condEngineerName: pick(dto, "condEngineerName") ?? null,
    assignmentDate: pick(dto, "Assignment_date", "assignmentDate") ?? null,
    projectId: projectId ?? null,
    workRequestIds: Array.isArray(inline) ? inline : linked,
    // The first linked work request's site address: where a visit booked before any project takes place.
    siteAddress: pick(dto, "siteAddress", "WRsite_address") ?? null,
  };
}

export function mapWarehouseDto(dto) {
  const id = pick(dto, "WAR_ID", "warId", "id");
  return {
    id,
    displayRef: deriveDisplayRef("WAR", id),
    name: pick(dto, "WARname", "name") ?? "",
    address: pick(dto, "WARaddress", "address") ?? "",
    capacity: Number(pick(dto, "WARcapacity", "capacity") ?? 0),
    phone: pick(dto, "WARphone", "phone") ?? null,
  };
}

export function mapMaterialDto(dto) {
  return {
    code: pick(dto, "MAT_code", "materialCode", "code") ?? "",
    name: pick(dto, "MATname", "name") ?? "",
    unitOfMeasure: pick(dto, "MATunit_of_measure", "unitOfMeasure", "unit") ?? "",
  };
}

export function mapWarehouseStockDto(dto) {
  return {
    warehouseId: pick(dto, "Warehouse_id", "warehouseId"),
    materialCode: pick(dto, "Material_code", "materialCode") ?? "",
    availableQuantity: Number(pick(dto, "Available_Quantity", "availableQuantity") ?? 0),
  };
}

export function mapProjectStockDto(dto) {
  const allocatedQuantity = Number(pick(dto, "Allocated_Quantity", "allocatedQuantity") ?? 0);
  const consumedQuantity = Number(pick(dto, "Consumed_Quantity", "consumedQuantity") ?? 0);
  return {
    projectId: pick(dto, "Project_ID", "projectId"),
    materialCode: pick(dto, "Material_code", "materialCode") ?? "",
    allocatedQuantity,
    consumedQuantity,
    remainingQuantity: Number((allocatedQuantity - consumedQuantity).toFixed(3)),
  };
}

export function mapProjectMaterialRequestDto(dto, lines = []) {
  const id = pick(dto, "PMR_ID", "pmrId", "id");
  const rawItems = Array.isArray(dto?.items) ? dto.items : lines.filter((line) => (line.Project_material_request_id ?? line.pmrId) === id);
  return {
    id,
    displayRef: deriveDisplayRef("PMR", id),
    status: pick(dto, "PMRstatus", "status") ?? "Pending",
    priority: pick(dto, "PMRpriority", "priority") ?? "Normal",
    date: pick(dto, "PMRdate", "date") ?? null,
    notes: pick(dto, "PMRnotes", "notes") ?? null,
    neededByDate: pick(dto, "PMRneeded_by_date", "neededByDate") ?? null,
    projectId: pick(dto, "Project_ID", "projectId"),
    // The server derives coverage from the transfers recorded for the project: covered (approved or
    // completed), delivered (completed) and shortage (what no suggestion can source). Absent means none.
    items: rawItems.map((line) => ({
      materialCode: pick(line, "Material_code", "materialCode") ?? "",
      quantity: Number(pick(line, "Quantity", "quantity") ?? 0),
      coveredQuantity: Number(pick(line, "coveredQuantity") ?? 0),
      deliveredQuantity: Number(pick(line, "deliveredQuantity") ?? 0),
      shortageQuantity: Number(pick(line, "shortageQuantity") ?? 0),
    })),
  };
}

export function mapCompanyMaterialRequestDto(dto, lines = []) {
  const id = pick(dto, "CMR_ID", "cmrId", "id");
  const rawItems = Array.isArray(dto?.items) ? dto.items : lines.filter((line) => (line.Company_material_request_id ?? line.cmrId) === id);
  return {
    id,
    displayRef: deriveDisplayRef("CMR", id),
    issueDate: pick(dto, "CMRissue_date", "issueDate") ?? null,
    closingDate: pick(dto, "CMRclosing_date", "closingDate") ?? null,
    status: pick(dto, "CMR_status", "status") ?? "Open",
    adminId: pick(dto, "Admin_id", "adminId") ?? null,
    warehouseId: pick(dto, "Warehouse_id", "warehouseId") ?? null,
    items: rawItems.map((line) => ({
      materialCode: pick(line, "Material_code", "materialCode") ?? "",
      targetUnitPrice: Number(pick(line, "Target_unit_price", "targetUnitPrice") ?? 0),
    })),
  };
}

export function addDays(isoDate, days) {
  return addIsoDays(isoDate, days);
}

export function mapSupplierOfferDto(dto, lines = [], { today = localIsoDate() } = {}) {
  const id = pick(dto, "SO_ID", "soId", "id");
  const submissionDate = pick(dto, "SOsubmission_date", "submissionDate") ?? "";
  const validityDays = Number(pick(dto, "SOvalidity_days", "validityDays") ?? 0);
  const validUntilDate = addDays(submissionDate, validityDays);
  const rawItems = Array.isArray(dto?.items) ? dto.items : lines.filter((line) => (line.Supplier_offer_id ?? line.soId) === id);
  const items = rawItems.map((line) => {
    const qty = Number(pick(line, "Qty", "qty") ?? 0);
    const unitPrice = Number(pick(line, "Unit_Price", "unitPrice") ?? 0);
    return {
      materialCode: pick(line, "Material_code", "materialCode") ?? "",
      qty,
      unitPrice,
      lineTotal: Number((qty * unitPrice).toFixed(2)),
    };
  });
  const totalAmount = items.reduce((sum, item) => Number((sum + item.lineTotal).toFixed(2)), 0);
  return {
    id,
    displayRef: deriveDisplayRef("SO", id),
    submissionDate,
    status: pick(dto, "SOstatus", "status") ?? "Submitted",
    validityDays,
    validUntilDate,
    isExpired: Boolean(validUntilDate && validUntilDate < today),
    supplierId: pick(dto, "Supplier_id", "supplierId") ?? null,
    companyMaterialRequestId: pick(dto, "Company_material_request_id", "companyMaterialRequestId") ?? null,
    items,
    totalAmount,
  };
}

export function mapMaterialTransferDto(dto, detailsRow = null, lines = []) {
  const id = pick(dto, "MT_ID", "mtId", "id");
  const details = detailsRow ?? dto?.details ?? {};
  const rawItems = Array.isArray(dto?.items) ? dto.items : lines.filter((line) => (line.Material_transfer_ID ?? line.mtId) === id);
  return {
    id,
    displayRef: deriveDisplayRef("MT", id),
    date: pick(dto, "MTdate", "date") ?? null,
    status: pick(dto, "MTstatus", "status") ?? "Pending",
    type: pick(dto, "MTtype", "type") ?? "",
    adminId: pick(dto, "Admin_id", "adminId") ?? null,
    sourceProjectId: pick(details, "Source_project", "sourceProjectId") ?? null,
    destinationProjectId: pick(details, "Destination_project", "destinationProjectId") ?? null,
    involvedWarehouseId: pick(details, "Involved_warehouse_id", "involvedWarehouseId") ?? null,
    items: rawItems.map((line) => ({
      materialCode: pick(line, "Material_code", "materialCode") ?? "",
      quantity: Number(pick(line, "Quantity", "quantity") ?? 0),
    })),
  };
}

/** GET /material-movements/suggestions: what the system proposes, what is short, and surplus no one decided. */
export function mapMovementSuggestionsDto(dto) {
  const line = (l) => ({ materialCode: String(l?.materialCode ?? ""), quantity: Number(l?.quantity ?? 0) });
  return {
    suggestions: (Array.isArray(dto?.suggestions) ? dto.suggestions : []).map((s) => ({
      key: String(s.key),
      type: s.type ?? "",
      sourceProjectId: s.sourceProjectId ?? null,
      destinationProjectId: s.destinationProjectId ?? null,
      warehouseId: s.warehouseId ?? null,
      // Older servers send no `sources`; fall back to the single source the top-level fields describe.
      sources: Array.isArray(s.sources)
        ? s.sources.map((source) => ({
            type: source.type ?? "",
            sourceProjectId: source.sourceProjectId ?? null,
            warehouseId: source.warehouseId ?? null,
            lines: (Array.isArray(source.lines) ? source.lines : []).map(line),
          }))
        : [{ type: s.type ?? "", sourceProjectId: s.sourceProjectId ?? null, warehouseId: s.warehouseId ?? null, lines: (Array.isArray(s.lines) ? s.lines : []).map(line) }],
      lines: (Array.isArray(s.lines) ? s.lines : []).map(line),
      reason: { kind: s.reason?.kind ?? "request", projectId: s.reason?.projectId ?? null, pmrIds: Array.isArray(s.reason?.pmrIds) ? s.reason.pmrIds.map(Number) : [] },
      priority: s.priority ?? null,
    })),
    shortages: (Array.isArray(dto?.shortages) ? dto.shortages : []).map((s) => ({
      pmrId: s.pmrId,
      projectId: s.projectId,
      materialCode: String(s.materialCode ?? ""),
      quantity: Number(s.quantity ?? 0),
    })),
    awaitingDecision: (Array.isArray(dto?.awaitingDecision) ? dto.awaitingDecision : []).map((a) => ({
      projectId: a.projectId,
      materialCode: String(a.materialCode ?? ""),
      quantity: Number(a.quantity ?? 0),
      reason: a.reason ?? "rejected",
    })),
  };
}

/** A client payment has no supplier offer (migration 0002); `kind` says which one a payment is. */
export function mapPaymentDto(dto, paymentProjectRow = null) {
  const payRef = pick(dto, "PAY_ref", "payRef") ?? "";
  const supplierOfferId = pick(dto, "Supplier_offer_id", "supplierOfferId") ?? null;
  return {
    payRef,
    kind: pick(dto, "kind") ?? (supplierOfferId == null ? "client" : "supplier"),
    amount: Number(pick(dto, "PAYamount", "amount") ?? 0),
    date: pick(dto, "PAYdate", "date") ?? null,
    status: pick(dto, "PAYstatus", "status") ?? "Pending",
    validationLink: pick(dto, "PAYvalidation_link", "validationLink") ?? null,
    supplierOfferId,
    adminId: pick(dto, "Admin_id", "adminId") ?? null,
    // The recording administrator's name, sent by the server so a supplier can see who recorded the payment.
    adminName: pick(dto, "adminName") ?? null,
    verificationDate: pick(dto, "Verification_date", "verificationDate") ?? null,
    projectId: pick(paymentProjectRow ?? dto, "Project_ID", "projectId") ?? null,
  };
}

export function mapMessageDto(dto) {
  const id = pick(dto, "M_ID", "mId", "id");
  return {
    id,
    displayRef: deriveDisplayRef("MSG", id),
    subject: pick(dto, "Msubject", "subject") ?? "",
    body: pick(dto, "Mbody", "body") ?? "",
    sentTime: pick(dto, "Msent_time", "sentTime") ?? null,
    senderId: pick(dto, "Sender_ID", "senderId") ?? null,
    recipientId: pick(dto, "Recipient_ID", "recipientId") ?? null,
    // The server names both sides, so a conversation still shows who wrote without a directory.
    senderName: pick(dto, "senderName") ?? null,
    recipientName: pick(dto, "recipientName") ?? null,
  };
}

export function groupMessagesIntoThreads(messages = [], viewerUserId, directoryById = new Map()) {
  const groups = new Map();
  const sorted = [...messages]
    .map((row) => (row.displayRef ? row : mapMessageDto(row)))
    .filter((msg) => msg.senderId === viewerUserId || msg.recipientId === viewerUserId)
    .sort((a, b) => String(a.sentTime).localeCompare(String(b.sentTime)));

  for (const msg of sorted) {
    const counterpartyId = msg.senderId === viewerUserId ? msg.recipientId : msg.senderId;
    const counterparty = directoryById.get(counterpartyId);
    const counterpartyName = counterparty?.name ?? (msg.senderId === viewerUserId ? msg.recipientName : msg.senderName);
    const key = String(counterpartyId);
    if (!groups.has(key)) {
      groups.set(key, {
        id: `THREAD-${counterpartyId}`,
        counterpartyId,
        contact: counterpartyName ?? deriveDisplayRef("USR", counterpartyId),
        role: counterparty?.role ?? "Account",
        title: msg.subject,
        lastMessage: msg.body,
        lastSentTime: msg.sentTime,
        messages: [],
      });
    }
    const thread = groups.get(key);
    thread.title = msg.subject;
    thread.lastMessage = msg.body;
    thread.lastSentTime = msg.sentTime;
    thread.messages.push({
      id: msg.id,
      subject: msg.subject,
      author: msg.senderId === viewerUserId ? "You" : counterpartyName ?? deriveDisplayRef("USR", msg.senderId),
      receive: msg.senderId !== viewerUserId,
      date: msg.sentTime,
      text: msg.body,
    });
  }
  return [...groups.values()].sort((a, b) => String(b.lastSentTime).localeCompare(String(a.lastSentTime)));
}

export function mapComplaintDto(dto) {
  const id = pick(dto, "COM_ID", "comId", "id");
  return {
    id,
    displayRef: deriveDisplayRef("CMP", id),
    subject: pick(dto, "COMsubject", "subject") ?? "",
    body: pick(dto, "COMbody", "body") ?? "",
    sentDate: pick(dto, "COMsent_date", "sentDate") ?? null,
    status: pick(dto, "COMstatus", "status") ?? "Open",
    compUserId: pick(dto, "Comp_User_ID", "compUserId") ?? null,
  };
}
