// This module defines the authoritative 29-table SQL schema catalog and field validators.
import { localIsoDate } from "../../utils/dateFormat.js";
import { SUPPLIER_ORDER_STATUSES } from "./offerStatus.js";

export const ACCOUNT_STATUSES = Object.freeze(["Active", "Inactive", "Pending"]);

export const ROLE_SUBTYPES = Object.freeze([
  "Administrator",
  "Engineer",
  "Client",
  "Supplier",
  "Worker",
]);

export const ROLE_ROUTES = Object.freeze({
  Administrator: "/admin",
  Engineer: "/engineer",
  Client: "/client",
  Supplier: "/supplier",
  Worker: "/worker",
});

export const FIELD_LIMITS = Object.freeze({
  Uname: 150,
  Uphone_number: 20,
  UpasswordMin: 10,
  UpasswordMax: 128,
  Uemail: 254,
  Uacc_status: 30,
  Atitle: 100,
  ENGspecialization: 150,
  Caddress: 500,
  Stax_reg_no: 50,
  Saddress: 500,
  WARname: 150,
  WARaddress: 500,
  WARphone: 20,
  MAT_code: 50,
  MATname: 200,
  MATunit_of_measure: 50,
  WRtitle: 200,
  WRsite_address: 500,
  WRstatus: 50,
  QCdecision_status: 50,
  CMR_status: 50,
  Pname: 200,
  Plocation: 500,
  Pstatus: 50,
  PTname: 200,
  PTtask_status: 50,
  SIstatus: 50,
  Msubject: 255,
  COMsubject: 255,
  COMstatus: 50,
  MTstatus: 50,
  MTtype: 50,
  SOstatus: 50,
  PAY_ref: 100,
  PAYstatus: 50,
  PAYvalidation_link: 2048,
  PMRstatus: 50,
  PMRpriority: 30,
});

export const WASLA_TABLES = Object.freeze({
  UserAccount: Object.freeze({ table: "dbo.UserAccount", pk: ["User_ID"], fks: [], checks: ["UQ_UserAccount_Email"] }),
  Administrator: Object.freeze({ table: "dbo.Administrator", pk: ["User_ID"], fks: ["UserAccount(User_ID)"], checks: ["Asalary >= 0"] }),
  Engineer: Object.freeze({ table: "dbo.Engineer", pk: ["User_ID"], fks: ["UserAccount(User_ID)"], checks: ["ENGyear_of_exp >= 0", "ENGsalary >= 0"] }),
  Client: Object.freeze({ table: "dbo.Client", pk: ["User_ID"], fks: ["UserAccount(User_ID)"], checks: [] }),
  Supplier: Object.freeze({ table: "dbo.Supplier", pk: ["User_ID"], fks: ["UserAccount(User_ID)"], checks: ["Srating IS NULL OR Srating BETWEEN 0 AND 5"] }),
  Worker: Object.freeze({ table: "dbo.Worker", pk: ["User_ID"], fks: ["UserAccount(User_ID)", "ProjectTask(PT_ID) NULL"], checks: ["Wsalary >= 0"] }),
  Warehouse: Object.freeze({ table: "dbo.Warehouse", pk: ["WAR_ID"], fks: [], checks: ["WARcapacity >= 0"] }),
  Material: Object.freeze({ table: "dbo.Material", pk: ["MAT_code"], fks: [], checks: [] }),
  WorkRequest: Object.freeze({ table: "dbo.WorkRequest", pk: ["WR_ID"], fks: ["Client(User_ID)"], checks: [] }),
  ClientQuotation: Object.freeze({ table: "dbo.ClientQuotation", pk: ["CQ_ID"], fks: ["Administrator(User_ID)", "WorkRequest(WR_ID)"], checks: ["CQproposed_total_amount >= 0", "CQvalid_until_date >= CQissue_date"] }),
  CompanyMaterialRequest: Object.freeze({ table: "dbo.CompanyMaterialRequest", pk: ["CMR_ID"], fks: ["Administrator(User_ID)", "Warehouse(WAR_ID)"], checks: ["CMRclosing_date IS NULL OR CMRclosing_date >= CMRissue_date"] }),
  Project: Object.freeze({ table: "dbo.Project", pk: ["P_ID"], fks: ["Engineer(User_ID)", "ClientQuotation(CQ_ID)"], checks: ["Papproved_budget >= 0", "Pcompletion_percent BETWEEN 0 AND 100", "Ptarget_date >= Pstart_date", "Pactual_end_date IS NULL OR Pactual_end_date >= Pstart_date"] }),
  ProjectTask: Object.freeze({ table: "dbo.ProjectTask", pk: ["PT_ID"], fks: ["Engineer(User_ID)", "Project(P_ID)"], checks: ["PTdeadline_date >= PTstart_date"] }),
  SiteInspection: Object.freeze({ table: "dbo.SiteInspection", pk: ["SI_ID"], fks: ["Engineer(User_ID)", "Project(P_ID)"], checks: ["SIestimated_cost >= 0"] }),
  Message: Object.freeze({ table: "dbo.[Message]", pk: ["M_ID"], fks: ["UserAccount(User_ID)", "UserAccount(User_ID)"], checks: [] }),
  Complaint: Object.freeze({ table: "dbo.Complaint", pk: ["COM_ID"], fks: ["UserAccount(User_ID)"], checks: [] }),
  MaterialTransfer: Object.freeze({ table: "dbo.MaterialTransfer", pk: ["MT_ID"], fks: ["Administrator(User_ID)"], checks: [] }),
  SupplierOffer: Object.freeze({ table: "dbo.SupplierOffer", pk: ["SO_ID"], fks: ["Supplier(User_ID)", "CompanyMaterialRequest(CMR_ID)"], checks: ["SOvalidity_days >= 0"] }),
  Payment: Object.freeze({ table: "dbo.Payment", pk: ["PAY_ref"], fks: ["SupplierOffer(SO_ID)", "Administrator(User_ID)"], checks: ["PAYamount >= 0"] }),
  ProjectMaterialRequest: Object.freeze({ table: "dbo.ProjectMaterialRequest", pk: ["PMR_ID"], fks: ["Project(P_ID)"], checks: ["PMRneeded_by_date >= PMRdate"] }),
  WorkRequestSiteInspection: Object.freeze({ table: "dbo.WorkRequestSiteInspection", pk: ["SI_ID", "WR_ID"], fks: ["SiteInspection(SI_ID)", "WorkRequest(WR_ID)"], checks: [] }),
  OfferContainsMaterial: Object.freeze({ table: "dbo.OfferContainsMaterial", pk: ["Supplier_offer_id", "Material_code"], fks: ["SupplierOffer(SO_ID)", "Material(MAT_code)"], checks: ["Qty > 0", "Unit_Price >= 0"] }),
  CompanyRequestContainsMaterial: Object.freeze({ table: "dbo.CompanyRequestContainsMaterial", pk: ["Company_material_request_id", "Material_code"], fks: ["CompanyMaterialRequest(CMR_ID)", "Material(MAT_code)"], checks: ["Target_unit_price >= 0"] }),
  PaymentProject: Object.freeze({ table: "dbo.PaymentProject", pk: ["PAY_ref"], fks: ["Payment(PAY_ref)", "Project(P_ID)"], checks: [] }),
  ProjectMaterialRequestsMaterial: Object.freeze({ table: "dbo.ProjectMaterialRequestsMaterial", pk: ["Project_material_request_id", "Material_code"], fks: ["ProjectMaterialRequest(PMR_ID)", "Material(MAT_code)"], checks: ["Quantity > 0"] }),
  WarehouseMaterial: Object.freeze({ table: "dbo.WarehouseMaterial", pk: ["Warehouse_id", "Material_code"], fks: ["Warehouse(WAR_ID)", "Material(MAT_code)"], checks: ["Available_Quantity >= 0"] }),
  TransferringDetails: Object.freeze({ table: "dbo.TransferringDetails", pk: ["Material_transfer_ID"], fks: ["MaterialTransfer(MT_ID)", "Project(P_ID)", "Project(P_ID)", "Warehouse(WAR_ID)"], checks: [] }),
  TransferredMaterials: Object.freeze({ table: "dbo.TransferredMaterials", pk: ["Material_transfer_ID", "Material_code"], fks: ["MaterialTransfer(MT_ID)", "Material(MAT_code)"], checks: ["Quantity > 0"] }),
  ProjectStock: Object.freeze({ table: "dbo.ProjectStock", pk: ["Project_ID", "Material_code"], fks: ["Project(P_ID)", "Material(MAT_code)"], checks: ["Allocated_Quantity >= 0", "Consumed_Quantity >= 0"] }),
});

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_LETTER_RE = /\p{L}/u;
const PASSWORD_DIGIT_RE = /\p{Nd}/u;

export function requireNonEmptyString(value, label, maxLength = Infinity) {
  if (typeof value !== "string" || !value.trim()) {
    throw Error(`${label} is required.`);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw Error(`${label} cannot exceed ${maxLength} characters.`);
  }
  return trimmed;
}

export function optionalString(value, label, maxLength = Infinity) {
  if (value == null || value === "") return null;
  if (typeof value !== "string") {
    throw Error(`${label} must be text.`);
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLength) {
    throw Error(`${label} cannot exceed ${maxLength} characters.`);
  }
  return trimmed;
}

export function requireEmail(value, label = "Email address") {
  const email = requireNonEmptyString(value, label, FIELD_LIMITS.Uemail);
  if (!EMAIL_RE.test(email)) {
    throw Error("Enter a valid email address.");
  }
  return email;
}

export function requirePassword(value, label = "Password") {
  if (typeof value !== "string" || !value.length) {
    throw Error(`${label} is required.`);
  }
  if (value.length < FIELD_LIMITS.UpasswordMin || value.length > FIELD_LIMITS.UpasswordMax) {
    throw Error(`${label} must be ${FIELD_LIMITS.UpasswordMin}–${FIELD_LIMITS.UpasswordMax} characters.`);
  }
  if (!PASSWORD_LETTER_RE.test(value) || !PASSWORD_DIGIT_RE.test(value)) {
    throw Error(`${label} must include at least one letter and one number.`);
  }
  return value;
}

export function requirePositiveId(value, label) {
  const num = typeof value === "string" && value.trim() ? Number(value) : value;
  if (!Number.isInteger(num) || num <= 0) {
    throw Error(`${label} must reference an existing valid ID.`);
  }
  return num;
}

export function requireNonNegativeNumber(value, label) {
  const num = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof num !== "number" || !Number.isFinite(num) || num < 0) {
    throw Error(`${label} must be 0 or greater.`);
  }
  return num;
}

export function requirePositiveNumber(value, label) {
  const num = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof num !== "number" || !Number.isFinite(num) || num <= 0) {
    throw Error(`${label} must be greater than 0.`);
  }
  return num;
}

export function requireIsoDate(value, label) {
  const text = requireNonEmptyString(value, label);
  const datePart = text.slice(0, 10);
  if (!ISO_DATE_RE.test(datePart)) {
    throw Error(`${label} must use YYYY-MM-DD format.`);
  }
  const [y, m, d] = datePart.split("-").map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  if (parsed.getUTCFullYear() !== y || parsed.getUTCMonth() !== m - 1 || parsed.getUTCDate() !== d) {
    throw Error(`${label} is not a valid calendar date.`);
  }
  return datePart;
}

export function assertAccountStatus(status) {
  if (!ACCOUNT_STATUSES.includes(status)) {
    throw Error("Account status must be Active, Inactive, or Pending.");
  }
  return status;
}

export function assertRoleSubtype(role) {
  if (!ROLE_SUBTYPES.includes(role)) {
    throw Error("Role subtype must be Administrator, Engineer, Client, Supplier, or Worker.");
  }
  return role;
}

export function canAccountAuthenticate(account) {
  return Boolean(account && account.accStatus === "Active");
}

export function canAccountAccessOperationalDashboard(account, expectedRole) {
  if (!canAccountAuthenticate(account)) return false;
  if (!ROLE_SUBTYPES.includes(account.role)) return false;
  return !expectedRole || account.role === expectedRole;
}

function rejectUnsupportedApplicant(input) {
  if (input && input.type === "Applicant") {
    throw Error("Job applicant sign-up is unsupported by the approved database schema.");
  }
}

export function validateClientSignUp(input) {
  rejectUnsupportedApplicant(input);
  if (input?.clientType != null) {
    throw Error("Client type (Individual or Corporate) is not supported in the approved schema.");
  }
  const name = requireNonEmptyString(input?.name, "Full name", FIELD_LIMITS.Uname);
  const email = requireEmail(input?.email);
  const password = requirePassword(input?.password);
  const phone = optionalString(input?.phone, "Phone number", FIELD_LIMITS.Uphone_number);
  const address = requireNonEmptyString(input?.address, "Address", FIELD_LIMITS.Caddress);
  return { name, email, password, phone, address };
}

/**
 * A job applicant signs up as a Worker or an Engineer. The account starts Pending with salary 0;
 * an administrator sets the salary when activating it, or deletes the account to reject it.
 */
export function validateApplicantSignUp(input) {
  const position = input?.position;
  if (!["Worker", "Engineer"].includes(position)) throw Error("Choose Worker or Engineer.");
  const base = {
    name: requireNonEmptyString(input?.name, "Full name", FIELD_LIMITS.Uname),
    email: requireEmail(input?.email),
    password: requirePassword(input?.password),
    phone: optionalString(input?.phone, "Phone number", FIELD_LIMITS.Uphone_number),
  };
  if (position === "Worker") {
    return { position, body: { ...base, skills: optionalString(input?.skills, "Skills", 4000) } };
  }
  const years = input?.yearsOfExp === "" || input?.yearsOfExp == null ? NaN : Number(input.yearsOfExp);
  if (!Number.isInteger(years) || years < 0 || years > 80) throw Error("Enter whole years of experience between 0 and 80.");
  return {
    position,
    body: { ...base, specialization: requireNonEmptyString(input?.specialization, "Specialization", FIELD_LIMITS.ENGspecialization), yearsOfExp: years },
  };
}

function requireNewAdminType(title) {
  if (!["General Admin", "Material Admin"].includes(title)) throw Error("Choose General Admin or Material Admin.");
  return title;
}

function requireSalary(value) {
  const salary = value === "" || value == null ? NaN : Number(value);
  if (!Number.isFinite(salary) || salary < 0) throw Error("Enter a salary of 0 or more.");
  return salary;
}

/**
 * ADM-018: the Super Admin creates a General or Material admin (the type is stored as the title).
 * It starts Active, with the initial password given here. Engineers and workers apply through
 * sign-up. Returns the request body.
 */
export function validateStaffInput(input) {
  if (input?.role != null && input.role !== "Administrator") {
    throw Error("Only administrator accounts can be created here; engineers and workers apply through sign-up.");
  }
  const salary = requireSalary(input?.salary);
  return {
    role: "Administrator",
    name: requireNonEmptyString(input?.name, "Full name", FIELD_LIMITS.Uname),
    email: requireEmail(input?.email),
    password: requirePassword(input?.password, "Initial password"),
    phone: optionalString(input?.phone, "Phone number", FIELD_LIMITS.Uphone_number),
    administrator: {
      title: requireNewAdminType(input?.title),
      salary,
    },
  };
}

export function validateSupplierSignUp(input) {
  rejectUnsupportedApplicant(input);
  const name = requireNonEmptyString(input?.name, "Supplier name", FIELD_LIMITS.Uname);
  const email = requireEmail(input?.email);
  const password = requirePassword(input?.password);
  const phone = optionalString(input?.phone, "Phone number", FIELD_LIMITS.Uphone_number);
  const taxRegNo = requireNonEmptyString(input?.taxRegNo, "Tax registration number", FIELD_LIMITS.Stax_reg_no);
  const address = requireNonEmptyString(input?.address, "Supplier address", FIELD_LIMITS.Saddress);
  return { name, email, password, phone, taxRegNo, address };
}

export function validateWorkRequestInput(input) {
  return {
    title: requireNonEmptyString(input?.title, "Request title", FIELD_LIMITS.WRtitle),
    description: requireNonEmptyString(input?.description, "Request description"),
    siteAddress: requireNonEmptyString(input?.siteAddress, "Site address", FIELD_LIMITS.WRsite_address),
  };
}

export function validateClientQuotationInput(input) {
  const workRequestId = requirePositiveId(input?.workRequestId, "Work request");
  const issueDate = requireIsoDate(input?.issueDate, "Issue date");
  const validUntilDate = requireIsoDate(input?.validUntilDate, "Valid until date");
  if (validUntilDate < issueDate) {
    throw Error("Quotation validity date cannot precede the issue date.");
  }
  const proposedTotalAmount = requireNonNegativeNumber(input?.proposedTotalAmount, "Proposed total amount");
  const summary = optionalString(input?.summary, "Quotation summary");
  return { workRequestId, issueDate, validUntilDate, proposedTotalAmount, summary };
}

export function validateProjectInput(input) {
  const clientQuotationId = requirePositiveId(input?.clientQuotationId, "Client quotation");
  const name = requireNonEmptyString(input?.name, "Project name", FIELD_LIMITS.Pname);
  const location = requireNonEmptyString(input?.location, "Project location", FIELD_LIMITS.Plocation);
  const approvedBudget = requireNonNegativeNumber(input?.approvedBudget, "Approved budget");
  const status = requireNonEmptyString(input?.status ?? "In progress", "Project status", FIELD_LIMITS.Pstatus);
  const completionPercent = requireNonNegativeNumber(input?.completionPercent ?? 0, "Completion percentage");
  if (completionPercent > 100) {
    throw Error("Completion percentage must be between 0 and 100.");
  }
  const startDate = requireIsoDate(input?.startDate, "Start date");
  const targetDate = requireIsoDate(input?.targetDate, "Target date");
  if (targetDate < startDate) {
    throw Error("Project target date cannot precede the start date.");
  }
  const actualEndDate = input?.actualEndDate ? requireIsoDate(input.actualEndDate, "Actual end date") : null;
  if (actualEndDate && actualEndDate < startDate) {
    throw Error("Project actual end date cannot precede the start date.");
  }
  const leaderEngId = requirePositiveId(input?.leaderEngId, "Main engineer");
  const assignmentDate = requireIsoDate(input?.assignmentDate, "Leader assignment date");
  return {
    clientQuotationId,
    name,
    location,
    approvedBudget,
    status,
    completionPercent,
    startDate,
    targetDate,
    actualEndDate,
    leaderEngId,
    assignmentDate,
  };
}

/** A task is either being worked on or done; it starts In progress (there is no Pending state). */
export const TASK_STATUSES = ["In progress", "Completed"];

export function validateProjectTaskInput(input) {
  const projectId = requirePositiveId(input?.projectId, "Project");
  const name = requireNonEmptyString(input?.name, "Task name", FIELD_LIMITS.PTname);
  const description = optionalString(input?.description, "Task description");
  const startDate = requireIsoDate(input?.startDate, "Start date");
  const deadlineDate = requireIsoDate(input?.deadlineDate, "Deadline date");
  if (deadlineDate < startDate) {
    throw Error("Task deadline cannot precede the start date.");
  }
  const taskStatus = input?.taskStatus ?? TASK_STATUSES[0];
  if (!TASK_STATUSES.includes(taskStatus)) {
    throw Error(`Task status must be ${TASK_STATUSES.join(" or ")}.`);
  }
  const supervisorEngId = requirePositiveId(input?.supervisorEngId, "Task supervisor");
  return { projectId, name, description, startDate, deadlineDate, taskStatus, supervisorEngId };
}

export function validateWorkerTaskAssignment(input, worker) {
  const rawTaskId = input?.taskId;
  const taskId = rawTaskId == null || rawTaskId === "" ? null : requirePositiveId(rawTaskId, "Assigned task");
  const assignmentDate = taskId == null
    ? null
    : requireIsoDate(input?.assignmentDate ?? localIsoDate(), "Assignment date");
  if (taskId != null && worker) {
    if (worker.accStatus !== "Active") {
      throw Error("Only Active workers can hold a task assignment.");
    }
    const existingTaskId = worker.taskId ?? worker.Task_ID ?? null;
    const available = worker.availability ?? worker.Wavailability;
    if (available === false && existingTaskId !== taskId) {
      throw Error("Worker must be available before accepting a new task assignment.");
    }
  }
  return { taskId, assignmentDate };
}

/**
 * ADM-006: an inspection is for exactly one of an existing project (`projectId`) or one work request
 * with no project yet (`workRequestId`). The clean body carries only the one that was given.
 */
export function validateSiteInspectionInput(input) {
  const hasProject = input?.projectId != null && input.projectId !== "";
  const hasRequest = input?.workRequestId != null && input.workRequestId !== "";
  if (hasProject === hasRequest) {
    throw Error("Choose a project (P_ID) or a work request with no project yet: one of them, not both.");
  }
  const subject = hasProject
    ? { projectId: requirePositiveId(input.projectId, "Project (P_ID)") }
    : { workRequestId: requirePositiveId(input.workRequestId, "Work request") };
  const condEngineerId = requirePositiveId(input?.condEngineerId, "Conducting engineer");
  const assignmentDate = requireIsoDate(input?.assignmentDate, "Assignment date");
  const date = requireNonEmptyString(input?.date, "Inspection date/time");
  requireIsoDate(date.slice(0, 10), "Inspection date");
  const description = requireNonEmptyString(input?.description, "Inspection description");
  const notes = optionalString(input?.notes, "Inspection notes");
  const estimatedCost = requireNonNegativeNumber(input?.estimatedCost, "Estimated cost");
  const status = requireNonEmptyString(input?.status ?? "Scheduled", "Inspection status", FIELD_LIMITS.SIstatus);
  return { ...subject, condEngineerId, assignmentDate, date, description, notes, estimatedCost, status };
}

const PHONE_RE = /^[+0-9 ()-]*$/;

/**
 * ADM-019: a new warehouse (Super Admin only; the server checks the role). Name and address are
 * required; the capacity is more than 0 with at most 3 decimals (NUMERIC(18,3)); the phone is optional.
 */
export function validateWarehouseInput(input) {
  const name = requireNonEmptyString(input?.name, "Warehouse name", FIELD_LIMITS.WARname);
  const address = requireNonEmptyString(input?.address, "Address", FIELD_LIMITS.WARaddress);
  const capacity = requirePositiveNumber(input?.capacity, "Capacity");
  if (Math.abs(capacity * 1000 - Math.round(capacity * 1000)) > 1e-6) throw Error("Capacity can have at most 3 decimal places.");
  const phone = optionalString(input?.phone, "Phone", FIELD_LIMITS.WARphone);
  if (phone && !PHONE_RE.test(phone)) throw Error("Phone can use digits, spaces and + ( ) - only.");
  return { name, address, capacity, phone };
}

/**
 * An Administrator confirms a Client's booking: an engineer, the assignment date, the estimated cost
 * and optionally a project. The result is the body of PATCH /inspections/:siId/confirm.
 */
export function validateInspectionConfirmation(input) {
  const condEngineerId = requirePositiveId(input?.condEngineerId, "Conducting engineer");
  const assignmentDate = requireIsoDate(input?.assignmentDate, "Assignment date");
  const estimatedCost = requireNonNegativeNumber(input?.estimatedCost, "Estimated cost");
  const clean = { condEngineerId, assignmentDate, estimatedCost };
  if (input?.projectId != null && input.projectId !== "") clean.projectId = requirePositiveId(input.projectId, "Project (P_ID)");
  return clean;
}

/**
 * A preferred inspection time: a date-time that is still in the future. A form's `datetime-local`
 * value (no offset) is read in the browser's time zone; the result is the ISO string the server takes.
 */
export function requireFutureDateTime(value, label, now = Date.now()) {
  const text = requireNonEmptyString(value, label);
  const time = new Date(text);
  if (Number.isNaN(time.getTime())) throw Error(`${label} must be a valid date and time.`);
  if (time.getTime() <= now) throw Error(`${label} must be in the future.`);
  return time.toISOString();
}

/** A Client's inspection booking: one of their work requests, a preferred time and what to look at. */
export function validateInspectionBooking(input, now = Date.now()) {
  const workRequestId = requirePositiveId(input?.workRequestId, "Work request");
  const date = requireFutureDateTime(input?.date, "Preferred inspection time", now);
  const description = requireNonEmptyString(input?.description, "Inspection description");
  return { workRequestId, date, description };
}

export function validateInspectionReschedule(input, now = Date.now()) {
  return { date: requireFutureDateTime(input?.date, "New inspection time", now) };
}

function requireUniqueMaterialLines(items, label, mapLine) {
  if (!Array.isArray(items) || !items.length) {
    throw Error(`Include at least one material line for ${label}.`);
  }
  const seen = new Set();
  return items.map((line) => {
    const materialCode = requireNonEmptyString(line?.materialCode, "Material code", FIELD_LIMITS.MAT_code);
    if (seen.has(materialCode)) {
      throw Error(`Duplicate material code ${materialCode} is not allowed in the same ${label}.`);
    }
    seen.add(materialCode);
    return mapLine(materialCode, line);
  });
}

export function validateProjectMaterialRequestInput(input) {
  const projectId = requirePositiveId(input?.projectId, "Project");
  const priority = requireNonEmptyString(input?.priority, "Priority", FIELD_LIMITS.PMRpriority);
  const date = requireIsoDate(input?.date, "Request date");
  const neededByDate = requireIsoDate(input?.neededByDate, "Needed-by date");
  if (neededByDate < date) {
    throw Error("Needed-by date cannot precede the material request date.");
  }
  const notes = optionalString(input?.notes, "Notes");
  const items = requireUniqueMaterialLines(input?.items, "project material request", (materialCode, line) => ({
    materialCode,
    quantity: requirePositiveNumber(line?.quantity, `Quantity for ${materialCode}`),
  }));
  return { projectId, priority, date, neededByDate, notes, items };
}

export function validateProjectStockConsumption(input, currentStock) {
  const projectId = requirePositiveId(input?.projectId, "Project");
  const materialCode = requireNonEmptyString(input?.materialCode, "Material code", FIELD_LIMITS.MAT_code);
  const allocated = currentStock != null
    ? requireNonNegativeNumber(currentStock.allocatedQuantity ?? currentStock.Allocated_Quantity, "Allocated quantity")
    : input?.allocatedQuantity != null
      ? requireNonNegativeNumber(input.allocatedQuantity, "Allocated quantity")
      : null;

  let nextConsumed;
  if (input?.consumedQuantity != null) {
    nextConsumed = requireNonNegativeNumber(input.consumedQuantity, "Consumed quantity");
  } else if (input?.delta != null && currentStock != null) {
    const baseConsumed = requireNonNegativeNumber(currentStock.consumedQuantity ?? currentStock.Consumed_Quantity, "Current consumed quantity");
    const delta = requirePositiveNumber(input.delta, "Consumption delta");
    nextConsumed = Number((baseConsumed + delta).toFixed(3));
  } else {
    throw Error("Consumed quantity is required.");
  }

  if (allocated != null && nextConsumed > allocated) {
    throw Error("Consumed quantity cannot exceed allocated project stock.");
  }
  return { projectId, materialCode, consumedQuantity: nextConsumed };
}

export function validateCompanyMaterialRequestInput(input) {
  const warehouseId = requirePositiveId(input?.warehouseId, "Warehouse");
  const adminId = requirePositiveId(input?.adminId, "Administrator");
  const issueDate = requireIsoDate(input?.issueDate, "Issue date");
  const closingDate = input?.closingDate ? requireIsoDate(input.closingDate, "Closing date") : null;
  if (closingDate && closingDate < issueDate) {
    throw Error("Closing date cannot precede the issue date.");
  }
  const items = requireUniqueMaterialLines(input?.items, "company material request", (materialCode, line) => {
    if (line?.qty != null || line?.quantity != null || line?.requestedQty != null) {
      throw Error("Company material request lines contain target unit price only and do not support requested quantities.");
    }
    return {
      materialCode,
      targetUnitPrice: requireNonNegativeNumber(line?.targetUnitPrice, `Target unit price for ${materialCode}`),
    };
  });
  return { warehouseId, adminId, issueDate, closingDate, items };
}

function requireOfferValidityDays(value) {
  const days = Number(value);
  if (value === "" || value == null || !Number.isInteger(days) || days < 0 || days > 365) {
    throw Error("Offer validity days must be a whole number from 0 to 365.");
  }
  return days;
}

function requireOfferLines(items) {
  return requireUniqueMaterialLines(items, "supplier offer", (materialCode, line) => ({
    materialCode,
    qty: requirePositiveNumber(line?.qty, `Offer quantity for ${materialCode}`),
    unitPrice: requireNonNegativeNumber(line?.unitPrice, `Unit price for ${materialCode}`),
  }));
}

export function validateSupplierOfferInput(input) {
  const supplierId = requirePositiveId(input?.supplierId, "Supplier");
  const companyMaterialRequestId = requirePositiveId(input?.companyMaterialRequestId, "Company material request");
  return { supplierId, companyMaterialRequestId, validityDays: requireOfferValidityDays(input?.validityDays), items: requireOfferLines(input?.items) };
}

/** A supplier edits their Submitted offer: the validity and/or all of its lines (which replace the old ones). */
export function validateSupplierOfferChangeInput(input) {
  const changes = {};
  if (input?.validityDays !== undefined) changes.validityDays = requireOfferValidityDays(input.validityDays);
  if (input?.items !== undefined) changes.items = requireOfferLines(input.items);
  if (!Object.keys(changes).length) throw Error("Nothing to change on this offer.");
  return changes;
}

/** A supplier moves their purchase order one step on, with optional delivery notes (expected date, carrier, tracking). */
export function validateOrderStatusInput(input) {
  const status = requireNonEmptyString(input?.status, "Order status", 50);
  if (!SUPPLIER_ORDER_STATUSES.includes(status)) throw Error("Choose Confirmed, Shipped or Delivered.");
  const deliveryNotes = optionalString(input?.deliveryNotes, "Delivery notes", 2000);
  return deliveryNotes ? { status, deliveryNotes } : { status };
}

export function validateMaterialTransferInput(input) {
  const type = requireNonEmptyString(input?.type, "Transfer type", FIELD_LIMITS.MTtype);
  const adminId = requirePositiveId(input?.adminId, "Administrator");
  const sourceProjectId = input?.sourceProjectId != null ? requirePositiveId(input.sourceProjectId, "Source project") : null;
  const destinationProjectId = input?.destinationProjectId != null ? requirePositiveId(input.destinationProjectId, "Destination project") : null;
  const involvedWarehouseId = input?.involvedWarehouseId != null ? requirePositiveId(input.involvedWarehouseId, "Involved warehouse") : null;

  if (!sourceProjectId && !involvedWarehouseId) {
    throw Error("Transfer requires a source project or warehouse.");
  }
  if (!destinationProjectId && !involvedWarehouseId) {
    throw Error("Transfer requires a destination project or warehouse.");
  }
  if (sourceProjectId && destinationProjectId && sourceProjectId === destinationProjectId) {
    throw Error("Source and destination projects must differ.");
  }

  const items = requireUniqueMaterialLines(input?.items, "material transfer", (materialCode, line) => ({
    materialCode,
    quantity: requirePositiveNumber(line?.quantity, `Transfer quantity for ${materialCode}`),
  }));
  return { type, adminId, sourceProjectId, destinationProjectId, involvedWarehouseId, items };
}

/**
 * Two kinds of payment, recorded and verified by opposite sides:
 * - supplier payment: an Administrator records it for a supplier offer; that offer's supplier verifies it.
 * - client payment: a Client records it for one of their projects; an Administrator verifies it.
 */
export const PAYMENT_KINDS = ["supplier", "client"];

const given = (value) => value != null && value !== "";

function paymentFields(input) {
  const payRef = requireNonEmptyString(input?.payRef, "Payment reference", FIELD_LIMITS.PAY_ref);
  const amount = requireNonNegativeNumber(input?.amount, "Payment amount");
  if (amount <= 0) throw Error("Payment amount must be more than zero.");
  const date = requireNonEmptyString(input?.date, "Payment date");
  requireIsoDate(date.slice(0, 10), "Payment date");
  // Today in the person's own time zone: comparing with the UTC date refused a payment dated today
  // during the first hours after local midnight (Cairo is UTC+2).
  const localToday = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  if (date.slice(0, 10) > localToday) throw Error("The payment date cannot be in the future.");
  const validationLink = optionalString(input?.validationLink, "Validation link", FIELD_LIMITS.PAYvalidation_link);
  return { payRef, amount, date, validationLink };
}

/** A supplier payment, recorded by an Administrator for a supplier offer. Only client payments belong to a project. */
export function validatePaymentInput(input) {
  if (input?.kind === "client") throw Error("Client payments are recorded by the client who paid.");
  const adminId = requirePositiveId(input?.adminId, "Recording administrator");
  const supplierOfferId = requirePositiveId(input?.supplierOfferId, "Supplier offer");
  if (given(input?.projectId)) throw Error("A supplier payment is not linked to a project; only client payments are.");
  return { ...paymentFields(input), supplierOfferId, adminId };
}

/** A client payment, recorded by the Client for one of their own projects; it has no supplier offer. */
export function validateClientPaymentInput(input) {
  if (given(input?.supplierOfferId)) throw Error("A client payment has no supplier offer.");
  if (!given(input?.projectId)) throw Error("Choose the project this payment is for.");
  const projectId = requirePositiveId(input.projectId, "Project");
  return { ...paymentFields(input), projectId };
}

export function validateMessageInput(input) {
  const senderId = requirePositiveId(input?.senderId, "Sender");
  const recipientId = requirePositiveId(input?.recipientId, "Recipient");
  if (senderId === recipientId) {
    throw Error("Sender and recipient must be different accounts.");
  }
  const subject = requireNonEmptyString(input?.subject, "Message subject", FIELD_LIMITS.Msubject);
  const body = requireNonEmptyString(input?.body, "Message body");
  return { senderId, recipientId, subject, body };
}

export function validateComplaintInput(input) {
  const compUserId = requirePositiveId(input?.compUserId, "Account owner");
  const subject = requireNonEmptyString(input?.subject, "Complaint subject", FIELD_LIMITS.COMsubject);
  const body = requireNonEmptyString(input?.body, "Complaint details");
  return { compUserId, subject, body };
}
