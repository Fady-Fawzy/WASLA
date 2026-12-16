// This development-only store validates and executes local schema-aligned preview commands.
import { localIsoDate } from "../../utils/dateFormat.js";
import { isDevPreviewEnabled } from "../demoConfig.js";
import { createSchemaSeed } from "./schemaSeed.js";
import { ORDER_NEXT_STEP } from "../schema/offerStatus.js";
import {
  MovementError,
  computeMovement,
  findSuggestion,
  projectRemaining,
  refreshRequestStatuses,
  warehouseAtp,
} from "./movementPlanner.js";
import {
  assertAccountStatus,
  assertRoleSubtype,
  requirePositiveId,
  requirePositiveNumber,
  validateClientQuotationInput,
  validateClientSignUp,
  validateCompanyMaterialRequestInput,
  validateComplaintInput,
  validateMaterialTransferInput,
  validateMessageInput,
  validateWarehouseInput,
  validateClientPaymentInput,
  validatePaymentInput,
  validateProjectInput,
  validateProjectMaterialRequestInput,
  validateProjectStockConsumption,
  validateProjectTaskInput,
  validateSiteInspectionInput,
  validateSupplierOfferInput,
  validateSupplierSignUp,
  validateWorkRequestInput,
  validateWorkerTaskAssignment,
} from "../schema/waslaSchema.js";

function deepFreeze(value) {
  if (!value || typeof value !== "object") return value;
  Object.freeze(value);
  for (const item of Array.isArray(value) ? value : Object.values(value)) {
    deepFreeze(item);
  }
  return value;
}

/** The supplier's own offer, which must still be Submitted. */
function ownSubmittedOffer(draft, soId, supplierId, action) {
  const offer = draft.supplierOffers.find((o) => o.SO_ID === soId && o.Supplier_id === supplierId);
  if (!offer) throw Error("You have no supplier offer with that ID.");
  if (offer.SOstatus !== "Submitted") throw Error(`Only Submitted offers can be ${action}; this one is ${offer.SOstatus}.`);
  return offer;
}

/** Offers can change only while their request is Open and before its closing date. */
function assertRequestOpen(draft, cmrId) {
  const request = draft.companyMaterialRequests.find((r) => r.CMR_ID === cmrId);
  if (!request || request.CMR_status !== "Open" || (request.CMRclosing_date && request.CMRclosing_date < localIsoDate())) {
    throw Error("The material request is not open for offers (it is closed or past its closing date).");
  }
}

function nextId(rows, key) {
  return rows.reduce((max, row) => Math.max(max, Number(row[key] ?? 0)), 0) + 1;
}

/** The planner's view of the store: the entities it reads, in natural units and camelCase. */
export function movementSnapshotFromSchema(state) {
  return {
    projects: state.projects.map((p) => ({ id: p.P_ID, status: p.Pstatus })),
    requests: state.projectMaterialRequests.map((r) => ({
      id: r.PMR_ID,
      projectId: r.Project_ID,
      status: r.PMRstatus,
      priority: r.PMRpriority,
      date: r.PMRdate,
      neededBy: r.PMRneeded_by_date,
      items: state.projectMaterialRequestsMaterials
        .filter((l) => l.Project_material_request_id === r.PMR_ID)
        .map((l) => ({ code: l.Material_code, quantity: l.Quantity })),
    })),
    warehouses: state.warehouses.map((w) => ({ id: w.WAR_ID })),
    warehouseStock: state.warehouseMaterials.map((s) => ({ warehouseId: s.Warehouse_id, code: s.Material_code, available: s.Available_Quantity })),
    projectStock: state.projectStocks.map((s) => ({ projectId: s.Project_ID, code: s.Material_code, allocated: s.Allocated_Quantity, consumed: s.Consumed_Quantity })),
    transfers: state.materialTransfers.map((t) => {
      const details = state.transferringDetails.find((d) => d.Material_transfer_ID === t.MT_ID) ?? {};
      return {
        id: t.MT_ID,
        type: t.MTtype,
        status: t.MTstatus,
        date: t.MTdate,
        sourceProjectId: details.Source_project ?? null,
        destinationProjectId: details.Destination_project ?? null,
        warehouseId: details.Involved_warehouse_id ?? null,
        items: state.transferredMaterials.filter((l) => l.Material_transfer_ID === t.MT_ID).map((l) => ({ code: l.Material_code, quantity: l.Quantity })),
      };
    }),
  };
}

/** §5: re-derives the statuses of the given projects' requests on `draft`, never downgrading one. */
function refreshProjectRequests(draft, projectIds) {
  for (const change of refreshRequestStatuses(movementSnapshotFromSchema(draft), projectIds)) {
    const request = draft.projectMaterialRequests.find((r) => r.PMR_ID === change.id);
    if (request) request.PMRstatus = change.status;
  }
}

/** Inserts the three transfer rows, the way the server records any transfer (manual or decided). */
/** What still blocks completing a project, as words ("2 material requests, 1 transfer"), "" when nothing is open. Mirrors the server. */
function describeOpenWork(draft, projectId) {
  const transferIds = new Set(
    draft.transferringDetails.filter((d) => d.Source_project === projectId || d.Destination_project === projectId).map((d) => d.Material_transfer_ID),
  );
  const paymentRefs = new Set(draft.paymentProjects.filter((pp) => pp.Project_ID === projectId).map((pp) => pp.PAY_ref));
  const counts = [
    [draft.projectMaterialRequests.filter((r) => r.Project_ID === projectId && ["Pending", "Approved"].includes(r.PMRstatus)).length, "material request", "material requests"],
    [draft.siteInspections.filter((i) => i.P_ID === projectId && ["Requested", "Scheduled", "In progress"].includes(i.SIstatus)).length, "site inspection", "site inspections"],
    [draft.projectTasks.filter((t) => t.Project_ID === projectId && t.PTtask_status === "In progress").length, "task in progress", "tasks in progress"],
    [draft.materialTransfers.filter((t) => transferIds.has(t.MT_ID) && ["Pending", "Approved"].includes(t.MTstatus)).length, "transfer", "transfers"],
    [draft.payments.filter((p) => paymentRefs.has(p.PAY_ref) && p.PAYstatus === "Pending").length, "pending payment", "pending payments"],
  ];
  return counts.filter(([n]) => n > 0).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`).join(", ");
}

function insertTransfer(draft, { type, status, adminId, sourceProjectId, destinationProjectId, warehouseId, items }) {
  const mtId = nextId(draft.materialTransfers, "MT_ID");
  draft.materialTransfers.unshift({ MT_ID: mtId, MTdate: new Date().toISOString().slice(0, 19) + "Z", MTstatus: status, MTtype: type, Admin_id: adminId });
  draft.transferringDetails.push({
    Material_transfer_ID: mtId,
    Source_project: sourceProjectId ?? null,
    Destination_project: destinationProjectId ?? null,
    Involved_warehouse_id: warehouseId ?? null,
  });
  for (const line of items) {
    draft.transferredMaterials.push({ Material_transfer_ID: mtId, Material_code: line.materialCode, Quantity: line.quantity });
  }
  return mtId;
}

/** §4.3: a transfer to a project that is not In progress is refused when it is approved or completed. */
function assertDestinationActive(draft, destinationProject) {
  if (destinationProject == null) return;
  if (draft.projects.find((p) => p.P_ID === destinationProject)?.Pstatus !== "In progress") {
    throw new MovementError("The destination project is not In progress, so this transfer cannot go ahead.", { status: 409, code: "TRANSFER_DESTINATION_INACTIVE" });
  }
}

export function resolveAccountRole(store, userId) {
  if (store.administrators.some((row) => row.User_ID === userId)) return "Administrator";
  if (store.engineers.some((row) => row.User_ID === userId)) return "Engineer";
  if (store.clients.some((row) => row.User_ID === userId)) return "Client";
  if (store.suppliers.some((row) => row.User_ID === userId)) return "Supplier";
  if (store.workers.some((row) => row.User_ID === userId)) return "Worker";
  return null;
}

export function auditSchemaStoreIntegrity(store) {
  const errors = [];
  const check = (cond, msg) => { if (!cond) errors.push(msg); };
  const userIds = new Set(store.userAccounts.map((u) => u.User_ID));
  const emails = new Set();

  for (const u of store.userAccounts) {
    check(["Active", "Inactive", "Pending"].includes(u.Uacc_status), `UserAccount ${u.User_ID}: invalid status ${u.Uacc_status}`);
    check(!emails.has(u.Uemail.toLowerCase()), `UserAccount ${u.User_ID}: duplicate email`);
    emails.add(u.Uemail.toLowerCase());
    const subtypes = [
      store.administrators.some((r) => r.User_ID === u.User_ID),
      store.engineers.some((r) => r.User_ID === u.User_ID),
      store.clients.some((r) => r.User_ID === u.User_ID),
      store.suppliers.some((r) => r.User_ID === u.User_ID),
      store.workers.some((r) => r.User_ID === u.User_ID),
    ].filter(Boolean).length;
    check(subtypes === 1, `UserAccount ${u.User_ID}: expected exactly 1 subtype, got ${subtypes}`);
  }

  const taskIds = new Set(store.projectTasks.map((t) => t.PT_ID));
  const projectIds = new Set(store.projects.map((p) => p.P_ID));
  const engIds = new Set(store.engineers.map((e) => e.User_ID));
  const clientIds = new Set(store.clients.map((c) => c.User_ID));
  const adminIds = new Set(store.administrators.map((a) => a.User_ID));
  const supplierIds = new Set(store.suppliers.map((s) => s.User_ID));
  const warIds = new Set(store.warehouses.map((w) => w.WAR_ID));
  const matCodes = new Set(store.materials.map((m) => m.MAT_code));

  for (const w of store.workers) {
    check(w.Wsalary >= 0, `Worker ${w.User_ID}: salary < 0`);
    check(w.Task_ID === null || taskIds.has(w.Task_ID), `Worker ${w.User_ID}: invalid Task_ID`);
    if (w.Task_ID !== null) {
      check(Boolean(w.Assignment_date), `Worker ${w.User_ID}: Assignment_date required when assigned`);
      const acc = store.userAccounts.find((u) => u.User_ID === w.User_ID);
      check(acc?.Uacc_status !== "Inactive", `Worker ${w.User_ID}: Inactive worker retains active Task_ID`);
    }
  }

  const wrIds = new Set(store.workRequests.map((r) => r.WR_ID));
  for (const wr of store.workRequests) {
    check(clientIds.has(wr.Client_id), `WorkRequest ${wr.WR_ID}: invalid Client_id`);
  }

  const cqIds = new Set(store.clientQuotations.map((q) => q.CQ_ID));
  for (const q of store.clientQuotations) {
    check(adminIds.has(q.Admin_id) && wrIds.has(q.Work_request_id), `ClientQuotation ${q.CQ_ID}: invalid FK`);
    check(q.CQvalid_until_date >= q.CQissue_date && q.CQproposed_total_amount >= 0, `ClientQuotation ${q.CQ_ID}: check constraint`);
  }

  for (const p of store.projects) {
    check(engIds.has(p.Leader_eng_id) && cqIds.has(p.Client_quotation_id), `Project ${p.P_ID}: invalid FK`);
    check(p.Pcompletion_percent >= 0 && p.Pcompletion_percent <= 100 && p.Ptarget_date >= p.Pstart_date, `Project ${p.P_ID}: check constraint`);
  }

  for (const t of store.projectTasks) {
    check(engIds.has(t.Supervisor_eng_id) && projectIds.has(t.Project_ID) && t.PTdeadline_date >= t.PTstart_date, `ProjectTask ${t.PT_ID}: integrity`);
  }

  const siIds = new Set(store.siteInspections.map((s) => s.SI_ID));
  for (const s of store.siteInspections) {
    check(s.P_ID != null && projectIds.has(s.P_ID), `SiteInspection ${s.SI_ID}: non-null P_ID required`);
    check(engIds.has(s.Cond_Engineer_ID) && s.SIestimated_cost >= 0, `SiteInspection ${s.SI_ID}: integrity`);
  }
  for (const link of store.workRequestSiteInspections) {
    check(siIds.has(link.SI_ID) && wrIds.has(link.WR_ID), `WRSI (${link.SI_ID}, ${link.WR_ID}): invalid FK`);
  }

  for (const ws of store.warehouseMaterials) {
    check(warIds.has(ws.Warehouse_id) && matCodes.has(ws.Material_code) && ws.Available_Quantity >= 0, "WarehouseMaterial: integrity");
  }
  for (const ps of store.projectStocks) {
    check(projectIds.has(ps.Project_ID) && matCodes.has(ps.Material_code) && ps.Allocated_Quantity >= 0 && ps.Consumed_Quantity >= 0, "ProjectStock: integrity");
  }

  const pmrIds = new Set(store.projectMaterialRequests.map((r) => r.PMR_ID));
  for (const pmr of store.projectMaterialRequests) {
    check(projectIds.has(pmr.Project_ID) && pmr.PMRneeded_by_date >= pmr.PMRdate, `PMR ${pmr.PMR_ID}: integrity`);
  }
  for (const line of store.projectMaterialRequestsMaterials) {
    check(pmrIds.has(line.Project_material_request_id) && matCodes.has(line.Material_code) && line.Quantity > 0, "PMRM: integrity");
  }

  const cmrIds = new Set(store.companyMaterialRequests.map((r) => r.CMR_ID));
  for (const cmr of store.companyMaterialRequests) {
    check(adminIds.has(cmr.Admin_id) && warIds.has(cmr.Warehouse_id), `CMR ${cmr.CMR_ID}: invalid FK`);
  }
  for (const line of store.companyRequestContainsMaterials) {
    check(cmrIds.has(line.Company_material_request_id) && matCodes.has(line.Material_code) && line.Target_unit_price >= 0, "CRCM: integrity");
    check(line.Qty === undefined && line.Quantity === undefined, "CRCM: unexpected quantity field");
  }

  const soIds = new Set(store.supplierOffers.map((o) => o.SO_ID));
  for (const o of store.supplierOffers) {
    check(supplierIds.has(o.Supplier_id) && cmrIds.has(o.Company_material_request_id) && o.SOvalidity_days >= 0, `SupplierOffer ${o.SO_ID}: integrity`);
  }
  for (const line of store.offerContainsMaterials) {
    check(soIds.has(line.Supplier_offer_id) && matCodes.has(line.Material_code) && line.Qty > 0 && line.Unit_Price >= 0, "OCM: integrity");
  }

  const payRefs = new Set(store.payments.map((p) => p.PAY_ref));
  for (const pay of store.payments) {
    check(soIds.has(pay.Supplier_offer_id) && adminIds.has(pay.Admin_id) && pay.PAYamount >= 0, `Payment ${pay.PAY_ref}: integrity`);
  }
  for (const pp of store.paymentProjects) {
    check(payRefs.has(pp.PAY_ref) && projectIds.has(pp.Project_ID), `PaymentProject ${pp.PAY_ref}: integrity`);
  }

  const mtIds = new Set(store.materialTransfers.map((t) => t.MT_ID));
  for (const mt of store.materialTransfers) {
    check(adminIds.has(mt.Admin_id), `MaterialTransfer ${mt.MT_ID}: admin FK`);
  }
  for (const td of store.transferringDetails) {
    check(mtIds.has(td.Material_transfer_ID), `TransferringDetails ${td.Material_transfer_ID}: MT FK`);
  }
  for (const tm of store.transferredMaterials) {
    check(mtIds.has(tm.Material_transfer_ID) && matCodes.has(tm.Material_code) && tm.Quantity > 0, "TransferredMaterials: integrity");
  }

  for (const msg of store.messages) {
    check(userIds.has(msg.Sender_ID) && userIds.has(msg.Recipient_ID) && Boolean(msg.Msubject?.trim()), `Message ${msg.M_ID}: integrity`);
  }
  for (const cmp of store.complaints) {
    check(userIds.has(cmp.Comp_User_ID) && Boolean(cmp.COMsubject?.trim()), `Complaint ${cmp.COM_ID}: integrity`);
  }
  return errors;
}

export function createSchemaDemoStore({ environment } = {}) {
  if (!isDevPreviewEnabled(environment)) {
    throw Error("Schema preview data is restricted to local development.");
  }

  let state = createSchemaSeed({ environment });

  function update(mutator) {
    const next = mutator(structuredClone(state));
    const errors = auditSchemaStoreIntegrity(next);
    if (errors.length) {
      throw Error(`Schema integrity error: ${errors[0]}`);
    }
    state = next;
    return deepFreeze(structuredClone(state));
  }

  return {
    meta: Object.freeze({ mode: "dev-preview", persisted: false }),
    snapshot() {
      return deepFreeze(structuredClone(state));
    },
    registerClient(input) {
      const clean = validateClientSignUp(input);
      let createdUserId = null;
      const snap = update((draft) => {
        if (draft.userAccounts.some((u) => u.Uemail.toLowerCase() === clean.email.toLowerCase())) {
          throw Error("An account with this email already exists.");
        }
        createdUserId = nextId(draft.userAccounts, "User_ID");
        draft.userAccounts.push({
          User_ID: createdUserId,
          Uname: clean.name,
          Uphone_number: clean.phone,
          Uemail: clean.email,
          Ucreation_date: new Date().toISOString().slice(0, 19) + "Z",
          Uacc_status: "Pending",
        });
        draft.clients.push({ User_ID: createdUserId, Caddress: clean.address });
        return draft;
      });
      return { snapshot: snap, userId: createdUserId, accStatus: "Pending", role: "Client" };
    },
    registerApplicant(position, clean) {
      let createdUserId = null;
      const snap = update((draft) => {
        if (draft.userAccounts.some((u) => u.Uemail.toLowerCase() === clean.email.toLowerCase())) {
          throw Error("An account with this email already exists.");
        }
        createdUserId = nextId(draft.userAccounts, "User_ID");
        draft.userAccounts.push({
          User_ID: createdUserId,
          Uname: clean.name,
          Uphone_number: clean.phone,
          Uemail: clean.email,
          Ucreation_date: new Date().toISOString().slice(0, 19) + "Z",
          Uacc_status: "Pending",
        });
        if (position === "Worker") {
          draft.workers.push({ User_ID: createdUserId, Wsalary: 0, Wskills: clean.skills, Wavailability: true, Task_ID: null, Assignment_date: null });
        } else {
          draft.engineers.push({ User_ID: createdUserId, ENGspecialization: clean.specialization, ENGyear_of_exp: clean.yearsOfExp, ENGsalary: 0 });
        }
        return draft;
      });
      return { snapshot: snap, userId: createdUserId, accStatus: "Pending", role: position };
    },
    /** Rejects a job applicant: deletes a Pending Worker or Engineer account. */
    deleteApplicant(userId) {
      return update((draft) => {
        const user = draft.userAccounts.find((row) => row.User_ID === userId);
        if (!user) throw Error("User account not found.");
        const applicant = draft.workers.some((w) => w.User_ID === userId) || draft.engineers.some((e) => e.User_ID === userId);
        if (user.Uacc_status !== "Pending" || !applicant) throw Error("Only a Pending Worker or Engineer applicant can be rejected.");
        draft.userAccounts = draft.userAccounts.filter((row) => row.User_ID !== userId);
        draft.workers = draft.workers.filter((row) => row.User_ID !== userId);
        draft.engineers = draft.engineers.filter((row) => row.User_ID !== userId);
        return draft;
      });
    },
    registerSupplier(input) {
      const clean = validateSupplierSignUp(input);
      let createdUserId = null;
      const snap = update((draft) => {
        if (draft.userAccounts.some((u) => u.Uemail.toLowerCase() === clean.email.toLowerCase())) {
          throw Error("An account with this email already exists.");
        }
        createdUserId = nextId(draft.userAccounts, "User_ID");
        draft.userAccounts.push({
          User_ID: createdUserId,
          Uname: clean.name,
          Uphone_number: clean.phone,
          Uemail: clean.email,
          Ucreation_date: new Date().toISOString().slice(0, 19) + "Z",
          Uacc_status: "Pending",
        });
        draft.suppliers.push({
          User_ID: createdUserId,
          Stax_reg_no: clean.taxRegNo,
          Srating: null,
          Saddress: clean.address,
        });
        return draft;
      });
      return { snapshot: snap, userId: createdUserId, accStatus: "Pending", role: "Supplier" };
    },
    setAccountStatus(userId, nextStatus) {
      assertAccountStatus(nextStatus);
      return update((draft) => {
        const user = draft.userAccounts.find((row) => row.User_ID === userId);
        if (!user) throw Error("User account not found.");
        user.Uacc_status = nextStatus;
        const worker = draft.workers.find((row) => row.User_ID === userId);
        if (worker) {
          if (nextStatus === "Inactive") {
            worker.Wavailability = false;
            worker.Task_ID = null;
            worker.Assignment_date = null;
          } else if (nextStatus === "Active" && worker.Task_ID == null) {
            worker.Wavailability = true;
          }
        }
        return draft;
      });
    },
    createWorkRequest(clientId, input) {
      const clean = validateWorkRequestInput(input);
      return update((draft) => {
        draft.workRequests.unshift({
          WR_ID: nextId(draft.workRequests, "WR_ID"),
          WRtitle: clean.title,
          WRdescription: clean.description,
          WRsite_address: clean.siteAddress,
          WRsubmission_date: new Date().toISOString().slice(0, 19) + "Z",
          WRstatus: "Pending",
          Client_id: clientId,
        });
        return draft;
      });
    },
    updateWorkRequest(wrId, clientId, input) {
      const clean = validateWorkRequestInput(input);
      return update((draft) => {
        const wr = draft.workRequests.find((row) => row.WR_ID === wrId);
        if (!wr || wr.Client_id !== clientId) throw Error("Work request not found for this client.");
        if (wr.WRstatus !== "Pending") throw Error("Only Pending work requests can be edited.");
        wr.WRtitle = clean.title;
        wr.WRdescription = clean.description;
        wr.WRsite_address = clean.siteAddress;
        return draft;
      });
    },
    decideWorkRequest(wrId, decision) {
      if (!["Approved", "Rejected", "Cancelled"].includes(decision)) {
        throw Error("Work request status must be Approved, Rejected, or Cancelled.");
      }
      return update((draft) => {
        const wr = draft.workRequests.find((row) => row.WR_ID === wrId);
        if (!wr) throw Error("Work request not found.");
        if (wr.WRstatus !== "Pending") throw Error("Only Pending work requests can change status.");
        wr.WRstatus = decision;
        return draft;
      });
    },
    decideQuotation(cqId, clientId, decision) {
      if (!["Accepted", "Rejected"].includes(decision)) {
        throw Error("Quotation decision must be Accepted or Rejected.");
      }
      return update((draft) => {
        const quote = draft.clientQuotations.find((row) => row.CQ_ID === cqId);
        if (!quote) throw Error("Quotation not found.");
        const wr = draft.workRequests.find((row) => row.WR_ID === quote.Work_request_id);
        if (!wr || wr.Client_id !== clientId) throw Error("Only the owning client can decide this quotation.");
        if (quote.QCdecision_status !== "Pending") throw Error("This quotation has already been decided.");
        const siblingAccepted = draft.clientQuotations.some((row) => row.Work_request_id === quote.Work_request_id && row.QCdecision_status === "Accepted");
        if (siblingAccepted) throw Error("Another quotation for this work request has already been accepted.");
        quote.QCdecision_status = decision;
        return draft;
      });
    },
    createQuotation(adminId, input) {
      const clean = validateClientQuotationInput(input);
      return update((draft) => {
        draft.clientQuotations.unshift({
          CQ_ID: nextId(draft.clientQuotations, "CQ_ID"),
          CQissue_date: clean.issueDate,
          CQvalid_until_date: clean.validUntilDate,
          CQproposed_total_amount: clean.proposedTotalAmount,
          QCsummary: clean.summary,
          QCdecision_status: "Pending",
          Admin_id: adminId,
          Work_request_id: clean.workRequestId,
        });
        return draft;
      });
    },
    createProject(input) {
      const clean = validateProjectInput(input);
      return update((draft) => {
        const quote = draft.clientQuotations.find((row) => row.CQ_ID === clean.clientQuotationId);
        if (!quote || quote.QCdecision_status !== "Accepted") throw Error("A project requires an accepted client quotation.");
        if (draft.projects.some((row) => row.Client_quotation_id === clean.clientQuotationId)) {
          throw Error("This quotation is already linked to a project.");
        }
        draft.projects.unshift({
          P_ID: nextId(draft.projects, "P_ID"),
          Pname: clean.name,
          Plocation: clean.location,
          Papproved_budget: clean.approvedBudget,
          Pstatus: clean.status,
          Pcompletion_percent: clean.completionPercent,
          Pactual_end_date: clean.actualEndDate,
          Ptarget_date: clean.targetDate,
          Pstart_date: clean.startDate,
          Leader_eng_id: clean.leaderEngId,
          Assignment_date: clean.assignmentDate,
          Client_quotation_id: clean.clientQuotationId,
        });
        return draft;
      });
    },
    updateProject(projectId, patch) {
      return update((draft) => {
        const project = draft.projects.find((p) => p.P_ID === projectId);
        if (!project) throw Error("Project not found.");
        if (project.Pstatus === "Completed" && patch.status !== undefined && patch.status !== "Completed") {
          throw new MovementError("A completed project cannot be reopened or put on hold.", { status: 409, code: "PROJECT_COMPLETED" });
        }
        if (patch.status === "Completed" && project.Pstatus !== "Completed") {
          const open = describeOpenWork(draft, projectId);
          if (open) throw new MovementError(`Finish or close these first: ${open}.`, { status: 409, code: "PROJECT_HAS_OPEN_WORK" });
        }
        if (patch.status !== undefined) project.Pstatus = patch.status;
        if (patch.completionPercent !== undefined) {
          const pct = Number(patch.completionPercent);
          if (!Number.isFinite(pct) || pct < 0 || pct > 100) throw Error("Completion percentage must be between 0 and 100.");
          if ((patch.status ?? project.Pstatus) === "Completed" && pct !== 100) {
            throw Error("A completed project is 100% complete.");
          }
          project.Pcompletion_percent = pct;
        }
        // A completed project is fully done, whatever percentage was last reported.
        if (patch.status === "Completed") project.Pcompletion_percent = 100;
        if (patch.actualEndDate !== undefined) project.Pactual_end_date = patch.actualEndDate;
        return draft;
      });
    },
    createTask(input) {
      const clean = validateProjectTaskInput(input);
      return update((draft) => {
        const project = draft.projects.find((p) => p.P_ID === clean.projectId);
        if (!project || project.Pstatus === "On hold" || project.Pstatus === "Completed") {
          throw Error("Cannot add tasks to an On hold or Completed project.");
        }
        draft.projectTasks.unshift({
          PT_ID: nextId(draft.projectTasks, "PT_ID"),
          PTname: clean.name,
          PTdescription: clean.description,
          PTstart_date: clean.startDate,
          PTdeadline_date: clean.deadlineDate,
          PTtask_status: clean.taskStatus,
          Supervisor_eng_id: clean.supervisorEngId,
          Project_ID: clean.projectId,
        });
        return draft;
      });
    },
    updateTask(taskId, patch) {
      return update((draft) => {
        const task = draft.projectTasks.find((t) => t.PT_ID === taskId);
        if (!task) throw Error("Project task not found.");
        const project = draft.projects.find((p) => p.P_ID === task.Project_ID);
        if (!project || project.Pstatus === "On hold" || project.Pstatus === "Completed") {
          throw Error("Cannot modify tasks on an On hold or Completed project.");
        }
        if (patch.taskStatus !== undefined) task.PTtask_status = patch.taskStatus;
        if (patch.description !== undefined) task.PTdescription = patch.description;
        return draft;
      });
    },
    assignWorkerTask(workerUserId, input) {
      return update((draft) => {
        const user = draft.userAccounts.find((u) => u.User_ID === workerUserId);
        const worker = draft.workers.find((w) => w.User_ID === workerUserId);
        if (!user || !worker) throw Error("Worker record not found.");
        const clean = validateWorkerTaskAssignment(input, {
          accStatus: user.Uacc_status,
          availability: worker.Wavailability,
          taskId: worker.Task_ID,
        });
        worker.Task_ID = clean.taskId;
        worker.Assignment_date = clean.assignmentDate;
        worker.Wavailability = clean.taskId == null ? user.Uacc_status === "Active" : false;
        return draft;
      });
    },
    createSiteInspection(input) {
      const clean = validateSiteInspectionInput(input);
      return update((draft) => {
        const siId = nextId(draft.siteInspections, "SI_ID");
        draft.siteInspections.unshift({
          SI_ID: siId,
          SIdate: clean.date,
          SIdescription: clean.description,
          SInotes: clean.notes,
          SIestimated_cost: clean.estimatedCost,
          SIstatus: clean.status,
          Cond_Engineer_ID: clean.condEngineerId,
          Assignment_date: clean.assignmentDate,
          P_ID: clean.projectId ?? null,
        });
        if (clean.workRequestId != null) {
          draft.workRequestSiteInspections.push({ SI_ID: siId, WR_ID: clean.workRequestId });
        }
        return draft;
      });
    },
    updateSiteInspection(siId, patch) {
      return update((draft) => {
        const si = draft.siteInspections.find((s) => s.SI_ID === siId);
        if (!si) throw Error("Site inspection not found.");
        const project = draft.projects.find((p) => p.P_ID === si.P_ID);
        if (!project || project.Pstatus === "On hold" || project.Pstatus === "Completed") {
          throw Error("Cannot modify inspections on an On hold or Completed project.");
        }
        if (patch.notes !== undefined) si.SInotes = patch.notes;
        if (patch.estimatedCost !== undefined) si.SIestimated_cost = Number(patch.estimatedCost);
        if (patch.status !== undefined) si.SIstatus = patch.status;
        return draft;
      });
    },
    logProjectStockConsumption(input) {
      return update((draft) => {
        const project = draft.projects.find((p) => p.P_ID === input.projectId);
        if (!project || project.Pstatus === "On hold" || project.Pstatus === "Completed") {
          throw Error("Cannot log consumption on an On hold or Completed project.");
        }
        const stock = draft.projectStocks.find((s) => s.Project_ID === input.projectId && s.Material_code === input.materialCode);
        if (!stock) throw Error("Project stock balance record not found.");
        const clean = validateProjectStockConsumption(input, stock);
        stock.Consumed_Quantity = clean.consumedQuantity;
        return draft;
      });
    },
    createProjectMaterialRequest(input) {
      const clean = validateProjectMaterialRequestInput(input);
      return update((draft) => {
        const pmrId = nextId(draft.projectMaterialRequests, "PMR_ID");
        draft.projectMaterialRequests.unshift({
          PMR_ID: pmrId,
          PMRstatus: "Pending",
          PMRpriority: clean.priority,
          PMRdate: clean.date,
          PMRnotes: clean.notes,
          PMRneeded_by_date: clean.neededByDate,
          Project_ID: clean.projectId,
        });
        for (const line of clean.items) {
          draft.projectMaterialRequestsMaterials.push({
            Project_material_request_id: pmrId,
            Material_code: line.materialCode,
            Quantity: line.quantity,
          });
        }
        return draft;
      });
    },
    /** Only a Pending request can be rejected; the system moves it to Approved and Fulfilled itself (§5). */
    setProjectMaterialRequestStatus(pmrId, status) {
      if (status !== "Rejected") throw Error("Only Rejected can be set by hand; requests become Approved and Fulfilled by themselves.");
      return update((draft) => {
        const request = draft.projectMaterialRequests.find((r) => r.PMR_ID === pmrId);
        if (!request) throw Error("Project material request not found.");
        if (request.PMRstatus !== "Pending") {
          throw new MovementError("Only a Pending request can be rejected.", { status: 409, code: "REQUEST_STATUS_CONFLICT" });
        }
        request.PMRstatus = "Rejected";
        return draft;
      });
    },
    createCompanyMaterialRequest(input) {
      const clean = validateCompanyMaterialRequestInput(input);
      return update((draft) => {
        const cmrId = nextId(draft.companyMaterialRequests, "CMR_ID");
        draft.companyMaterialRequests.unshift({
          CMR_ID: cmrId,
          CMRissue_date: clean.issueDate,
          CMRclosing_date: clean.closingDate,
          CMR_status: "Open",
          Admin_id: clean.adminId,
          Warehouse_id: clean.warehouseId,
        });
        for (const line of clean.items) {
          draft.companyRequestContainsMaterials.push({
            Company_material_request_id: cmrId,
            Material_code: line.materialCode,
            Target_unit_price: line.targetUnitPrice,
          });
        }
        return draft;
      });
    },
    createSupplierOffer(input) {
      const clean = validateSupplierOfferInput(input);
      return update((draft) => {
        // The server's rules: an Open request, only its materials, and one Submitted offer per supplier.
        assertRequestOpen(draft, clean.companyMaterialRequestId);
        const asked = new Set(draft.companyRequestContainsMaterials.filter((l) => l.Company_material_request_id === clean.companyMaterialRequestId).map((l) => l.Material_code));
        for (const line of clean.items) {
          if (!asked.has(line.materialCode)) throw Error(`Material ${line.materialCode} is not requested in CMR-${clean.companyMaterialRequestId}.`);
        }
        if (draft.supplierOffers.some((o) => o.Supplier_id === clean.supplierId && o.Company_material_request_id === clean.companyMaterialRequestId && o.SOstatus === "Submitted")) {
          throw Error("You already have a submitted offer on this request. Edit or withdraw it instead.");
        }
        const soId = nextId(draft.supplierOffers, "SO_ID");
        draft.supplierOffers.unshift({
          SO_ID: soId,
          SOsubmission_date: new Date().toISOString().slice(0, 19) + "Z",
          SOstatus: "Submitted",
          SOvalidity_days: clean.validityDays,
          Supplier_id: clean.supplierId,
          Company_material_request_id: clean.companyMaterialRequestId,
        });
        for (const line of clean.items) {
          draft.offerContainsMaterials.push({
            Supplier_offer_id: soId,
            Material_code: line.materialCode,
            Qty: line.qty,
            Unit_Price: line.unitPrice,
          });
        }
        return draft;
      });
    },
    decideSupplierOffer(soId, status) {
      if (!["Accepted", "Rejected"].includes(status)) {
        throw Error("Offer status must be Accepted or Rejected.");
      }
      return update((draft) => {
        const offer = draft.supplierOffers.find((o) => o.SO_ID === soId);
        if (!offer) throw Error("Supplier offer not found.");
        offer.SOstatus = status;
        return draft;
      });
    },
    /** Preview of PATCH /supplier-offers/:soId: the supplier edits their own Submitted offer while the request is open. */
    updateSupplierOffer(soId, supplierId, changes) {
      return update((draft) => {
        const offer = ownSubmittedOffer(draft, soId, supplierId, "edited");
        assertRequestOpen(draft, offer.Company_material_request_id);
        if (changes.validityDays !== undefined) offer.SOvalidity_days = changes.validityDays;
        if (changes.items) {
          const asked = new Set(draft.companyRequestContainsMaterials.filter((l) => l.Company_material_request_id === offer.Company_material_request_id).map((l) => l.Material_code));
          for (const line of changes.items) {
            if (!asked.has(line.materialCode)) throw Error(`Material ${line.materialCode} is not requested in CMR-${offer.Company_material_request_id}.`);
          }
          draft.offerContainsMaterials = draft.offerContainsMaterials.filter((l) => l.Supplier_offer_id !== soId);
          for (const line of changes.items) {
            draft.offerContainsMaterials.push({ Supplier_offer_id: soId, Material_code: line.materialCode, Qty: line.qty, Unit_Price: line.unitPrice });
          }
        }
        return draft;
      });
    },
    /** Preview of POST /supplier-offers/:soId/withdraw: the supplier takes back a Submitted offer. */
    withdrawSupplierOffer(soId, supplierId) {
      return update((draft) => {
        const offer = ownSubmittedOffer(draft, soId, supplierId, "withdrawn");
        assertRequestOpen(draft, offer.Company_material_request_id);
        offer.SOstatus = "Withdrawn";
        return draft;
      });
    },
    /** Preview of PATCH /supplier-offers/:soId/order-status: Accepted -> Confirmed -> Shipped -> Delivered, with notes sent to the administrators. */
    updateSupplierOrderStatus(soId, supplierId, { status, deliveryNotes }) {
      const next = update((draft) => {
        const offer = draft.supplierOffers.find((o) => o.SO_ID === soId && o.Supplier_id === supplierId);
        if (!offer) throw Error("You have no supplier offer with that ID.");
        const from = Object.entries(ORDER_NEXT_STEP).find(([, step]) => step.status === status)?.[0];
        if (!from || offer.SOstatus !== from) throw Error(`This order is ${offer.SOstatus}; it cannot be set to ${status}.`);
        offer.SOstatus = status;
        return draft;
      });
      const admins = state.administrators.filter((row) => ["Super Admin", "Material Admin"].includes(row.Atitle)).map((row) => row.User_ID);
      const body = [`Order SO-${soId} was set to ${status}.`, deliveryNotes && `Delivery notes: ${deliveryNotes}`].filter(Boolean).join("\n\n");
      admins.forEach((recipientId) => this.sendMessage({ subject: `Order SO-${soId} - ${status}`, body, senderId: supplierId, recipientId }));
      return next;
    },
    /** ADM-019: a new warehouse with no stock, added last (the list is in WAR_ID order). */
    createWarehouse(input) {
      const clean = validateWarehouseInput(input);
      return update((draft) => {
        draft.warehouses.push({
          WAR_ID: nextId(draft.warehouses, "WAR_ID"),
          WARname: clean.name,
          WARaddress: clean.address,
          WARcapacity: clean.capacity,
          WARphone: clean.phone,
        });
        return draft;
      });
    },
    /** A manual transfer: Pending, with the acting admin, and only for stock that is really free (§4.3). */
    createMaterialTransfer(input) {
      const clean = validateMaterialTransferInput(input);
      return update((draft) => {
        const snapshot = movementSnapshotFromSchema(draft);
        for (const line of clean.items) {
          const free = clean.sourceProjectId != null
            ? projectRemaining(snapshot, clean.sourceProjectId, line.materialCode)
            : warehouseAtp(snapshot, clean.involvedWarehouseId, line.materialCode);
          if (line.quantity > free) {
            throw new MovementError(`Not enough stock of ${line.materialCode}: only ${free} is free to move.`, { status: 409, code: "INSUFFICIENT_STOCK" });
          }
        }
        insertTransfer(draft, {
          type: clean.type,
          status: "Pending",
          adminId: clean.adminId,
          sourceProjectId: clean.sourceProjectId,
          destinationProjectId: clean.destinationProjectId,
          warehouseId: clean.involvedWarehouseId,
          items: clean.items,
        });
        return draft;
      });
    },
    /** The live suggestions, shortages and surplus awaiting a decision, with every request line's coverage. */
    movementState() {
      return computeMovement(movementSnapshotFromSchema(state));
    },
    /** POST /material-movements/suggestions/decision: records an Approved or Rejected transfer for a suggestion. */
    decideMovementSuggestion({ key, decision, lines, sources }, adminId) {
      if (!["Approve", "Reject"].includes(decision)) throw Error("Decision must be Approve or Reject.");
      requirePositiveId(adminId, "Deciding administrator");
      const createdIds = [];
      const snap = update((draft) => {
        const suggestion = findSuggestion(computeMovement(movementSnapshotFromSchema(draft)), key, lines, sources);
        const approved = decision === "Approve";
        if (approved) assertDestinationActive(draft, suggestion.destinationProjectId);
        // One transfer per source, as the server records them.
        for (const source of suggestion.sources) {
          createdIds.push(
            insertTransfer(draft, {
              type: source.type,
              status: approved ? "Approved" : "Rejected",
              adminId,
              sourceProjectId: source.sourceProjectId,
              destinationProjectId: suggestion.destinationProjectId,
              warehouseId: source.warehouseId,
              items: source.lines,
            }),
          );
        }
        if (approved && suggestion.destinationProjectId != null) refreshProjectRequests(draft, [suggestion.destinationProjectId]);
        return draft;
      });
      return { snapshot: snap, mtIds: createdIds };
    },
    /** Pending → Approved or Rejected, then Approved → Completed, which moves the stock and refreshes the requests. */
    updateMaterialTransferStatus(mtId, nextStatus) {
      const from = { Approved: "Pending", Rejected: "Pending", Completed: "Approved" }[nextStatus];
      if (!from) throw Error("Invalid material transfer status.");
      return update((draft) => {
        const transfer = draft.materialTransfers.find((t) => t.MT_ID === mtId);
        if (!transfer) throw Error("Material transfer not found.");
        if (transfer.MTstatus !== from) throw Error(`Only a ${from} transfer can become ${nextStatus}.`);
        const details = draft.transferringDetails.find((d) => d.Material_transfer_ID === mtId);
        if (nextStatus !== "Rejected") assertDestinationActive(draft, details?.Destination_project);
        if (nextStatus === "Completed") {
          const insufficient = (what) => new MovementError(`Insufficient ${what}.`, { status: 409, code: "INSUFFICIENT_STOCK" });
          for (const line of draft.transferredMaterials.filter((l) => l.Material_transfer_ID === mtId)) {
            const qty = requirePositiveNumber(line.Quantity, "Transfer quantity");
            if (details?.Source_project) {
              const src = draft.projectStocks.find((s) => s.Project_ID === details.Source_project && s.Material_code === line.Material_code);
              if (!src || src.Allocated_Quantity - src.Consumed_Quantity < qty) throw insufficient("remaining project stock");
              src.Allocated_Quantity = Number((src.Allocated_Quantity - qty).toFixed(3));
            } else if (details?.Involved_warehouse_id && details?.Destination_project) {
              const ws = draft.warehouseMaterials.find((s) => s.Warehouse_id === details.Involved_warehouse_id && s.Material_code === line.Material_code);
              if (!ws || ws.Available_Quantity < qty) throw insufficient("available warehouse stock");
              ws.Available_Quantity = Number((ws.Available_Quantity - qty).toFixed(3));
            }
            if (details?.Destination_project) {
              let dst = draft.projectStocks.find((s) => s.Project_ID === details.Destination_project && s.Material_code === line.Material_code);
              if (!dst) {
                dst = { Project_ID: details.Destination_project, Material_code: line.Material_code, Allocated_Quantity: 0, Consumed_Quantity: 0 };
                draft.projectStocks.push(dst);
              }
              dst.Allocated_Quantity = Number((dst.Allocated_Quantity + qty).toFixed(3));
            } else if (details?.Source_project && details?.Involved_warehouse_id) {
              let ws = draft.warehouseMaterials.find((s) => s.Warehouse_id === details.Involved_warehouse_id && s.Material_code === line.Material_code);
              if (!ws) {
                ws = { Warehouse_id: details.Involved_warehouse_id, Material_code: line.Material_code, Available_Quantity: 0 };
                draft.warehouseMaterials.push(ws);
              }
              ws.Available_Quantity = Number((ws.Available_Quantity + qty).toFixed(3));
            }
          }
        }
        transfer.MTstatus = nextStatus;
        if (nextStatus === "Completed" && details?.Destination_project != null) refreshProjectRequests(draft, [details.Destination_project]);
        return draft;
      });
    },
    createPayment(input) {
      const clean = validatePaymentInput(input);
      return update((draft) => {
        if (draft.payments.some((p) => p.PAY_ref === clean.payRef)) {
          throw Error("A payment with this PAY_ref already exists.");
        }
        draft.payments.unshift({
          PAY_ref: clean.payRef,
          PAYamount: clean.amount,
          PAYdate: clean.date,
          PAYstatus: "Pending",
          PAYvalidation_link: clean.validationLink,
          Supplier_offer_id: clean.supplierOfferId,
          Admin_id: clean.adminId,
          Verification_date: null,
        });
        return draft;
      });
    },
    createClientPayment(input, clientId) {
      const clean = validateClientPaymentInput(input);
      return update((draft) => {
        if (draft.payments.some((p) => p.PAY_ref === clean.payRef)) {
          throw Error("A payment with this PAY_ref already exists.");
        }
        if (clientId != null) {
          const own = draft.projects.find((p) => p.P_ID === clean.projectId);
          const quote = own && draft.clientQuotations.find((q) => q.CQ_ID === own.Client_quotation_id);
          const request = quote && draft.workRequests.find((w) => w.WR_ID === quote.Work_request_id);
          if (request?.Client_id !== clientId) throw Error("You have no project with that ID.");
        }
        // No offer, and no administrator until one verifies or rejects it.
        draft.payments.unshift({
          PAY_ref: clean.payRef,
          PAYamount: clean.amount,
          PAYdate: clean.date,
          PAYstatus: "Pending",
          PAYvalidation_link: clean.validationLink,
          Supplier_offer_id: null,
          Admin_id: null,
          Verification_date: null,
        });
        draft.paymentProjects.push({ PAY_ref: clean.payRef, Project_ID: clean.projectId });
        return draft;
      });
    },
    verifyPayment(payRef, deciderId, nextStatus) {
      if (!["Verified", "Rejected"].includes(nextStatus)) {
        throw Error("Payment decision must be Verified or Rejected.");
      }
      requirePositiveId(deciderId, "Deciding account");
      return update((draft) => {
        const payment = draft.payments.find((p) => p.PAY_ref === payRef);
        if (!payment) throw Error("Payment record not found.");
        if (payment.PAYstatus !== "Pending") throw Error(`This payment is already ${payment.PAYstatus}.`);
        payment.PAYstatus = nextStatus;
        // A client payment records the deciding admin; a supplier payment keeps its recording admin.
        if (payment.Supplier_offer_id == null) payment.Admin_id = deciderId;
        payment.Verification_date = new Date().toISOString().slice(0, 19) + "Z";
        return draft;
      });
    },
    sendMessage(input) {
      const clean = validateMessageInput(input);
      return update((draft) => {
        draft.messages.push({
          M_ID: nextId(draft.messages, "M_ID"),
          Msubject: clean.subject,
          Mbody: clean.body,
          Msent_time: new Date().toISOString().slice(0, 19) + "Z",
          Sender_ID: clean.senderId,
          Recipient_ID: clean.recipientId,
        });
        return draft;
      });
    },
    /** Preview of POST /tasks/:id/worker-requests: a message from the task's supervisor to every administrator. */
    requestWorkers(taskId, input) {
      const task = state.projectTasks.find((t) => t.PT_ID === taskId);
      if (!task) throw Error("Project task not found.");
      const admins = state.administrators.map((row) => row.User_ID);
      if (!admins.length) throw Error("No administrator is available to receive the request.");
      const subject = `Worker request - ${task.PTname} (${input.count})`;
      const body = [`Please assign ${input.count} more worker(s) to "${task.PTname}".`, input.skills && `Skills: ${input.skills}`, input.notes && `Notes: ${input.notes}`].filter(Boolean).join("\n");
      admins.forEach((recipientId) => this.sendMessage({ subject, body, senderId: task.Supervisor_eng_id, recipientId }));
      return { items: admins.map((recipientId) => ({ recipientId, subject })), total: admins.length };
    },
    /** Preview of POST /workers/me/reports: a message from the assigned worker to the task's supervisor. */
    reportTaskProgress(input) {
      const task = state.projectTasks.find((t) => t.PT_ID === input.taskId);
      const reporter = state.workers.find((w) => w.Task_ID === input.taskId);
      if (!task || !reporter) throw Error("You can only report on the task you are currently assigned to.");
      const subject = `${input.kind === "completed" ? "Task report: completed" : "Task problem"} - ${task.PTname}`;
      this.sendMessage({ subject, body: input.details, senderId: reporter.User_ID, recipientId: task.Supervisor_eng_id });
      return { items: [{ recipientId: task.Supervisor_eng_id, subject }], total: 1 };
    },
    createComplaint(input) {
      const clean = validateComplaintInput(input);
      return update((draft) => {
        draft.complaints.unshift({
          COM_ID: nextId(draft.complaints, "COM_ID"),
          COMsubject: clean.subject,
          COMbody: clean.body,
          COMsent_date: new Date().toISOString().slice(0, 19) + "Z",
          COMstatus: "Open",
          Comp_User_ID: clean.compUserId,
        });
        return draft;
      });
    },
    resolveComplaint(comId, nextStatus = "Resolved") {
      if (!["Open", "Resolved"].includes(nextStatus)) {
        throw Error("Complaint status must be Open or Resolved.");
      }
      return update((draft) => {
        const cmp = draft.complaints.find((c) => c.COM_ID === comId);
        if (!cmp) throw Error("Complaint not found.");
        cmp.COMstatus = nextStatus;
        return draft;
      });
    },
    assertRole(userId, expectedRole) {
      assertRoleSubtype(expectedRole);
      return resolveAccountRole(state, userId) === expectedRole;
    },
  };
}
