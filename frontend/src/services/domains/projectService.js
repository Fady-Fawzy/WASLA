// This service manages WorkRequest, ClientQuotation and Project operations against the SQL schema.
import { validateClientQuotationInput, validateProjectInput, validateWorkRequestInput } from "../schema/waslaSchema.js";
import { mapClientQuotationDto, mapProjectDto, mapWorkRequestDto } from "../api/mappers.js";
import { buildDirectoryMap, normalizePage, runDomainOperation } from "./serviceRuntime.js";

export async function listWorkRequests({ clientId, status, q, page = 1, pageSize = 20, ...options } = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => {
      const payload = await http.request("/api/v1/work-requests", {
        method: "GET",
        query: { clientId, status, q, page, pageSize },
        signal: options.signal,
      });
      return normalizePage(payload, (dto) => mapWorkRequestDto(dto));
    },
    devCall: (store) => {
      const snap = store.snapshot();
      const directory = buildDirectoryMap(snap);
      const term = String(q ?? "").trim().toLowerCase();
      const items = snap.workRequests
        .filter((wr) => (!clientId || wr.Client_id === clientId) && (!status || wr.WRstatus === status))
        .map((wr) => mapWorkRequestDto(wr, directory))
        .filter((wr) => !term || `${wr.displayRef} ${wr.title} ${wr.siteAddress}`.toLowerCase().includes(term));
      return { items, total: items.length, page, pageSize };
    },
  });
}

export async function createWorkRequest(clientId, input, options = {}) {
  const clean = validateWorkRequestInput(input);
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapWorkRequestDto(await http.request("/api/v1/work-requests", { method: "POST", body: clean, signal: options.signal })),
    devCall: (store) => {
      const snap = store.createWorkRequest(clientId, clean);
      return mapWorkRequestDto(snap.workRequests[0], buildDirectoryMap(snap));
    },
  });
}

/** A Client edits their own Pending work request (only while it has no quotation). */
export async function updateWorkRequest(wrId, input, options = {}) {
  const clean = validateWorkRequestInput(input);
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapWorkRequestDto(await http.request(`/api/v1/work-requests/${wrId}`, { method: "PATCH", body: clean, signal: options.signal })),
    devCall: () => {
      throw Error("Editing a work request in preview mode is handled by the Client preview workspace.");
    },
  });
}

/** A Client cancels their own Pending work request; its open inspections are cancelled with it. */
export async function cancelWorkRequest(wrId, options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapWorkRequestDto(await http.request(`/api/v1/work-requests/${wrId}/cancel`, { method: "POST", signal: options.signal })),
    devCall: () => {
      throw Error("Cancelling a work request in preview mode is handled by the Client preview workspace.");
    },
  });
}

export async function decideWorkRequest(wrId, decision, options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapWorkRequestDto(await http.request(`/api/v1/work-requests/${wrId}/decision`, { method: "POST", body: { status: decision }, signal: options.signal })),
    devCall: (store) => {
      const snap = store.decideWorkRequest(wrId, decision);
      return mapWorkRequestDto(snap.workRequests.find((r) => r.WR_ID === wrId), buildDirectoryMap(snap));
    },
  });
}

export async function listQuotations({ clientId, workRequestId, status, page = 1, pageSize = 20, ...options } = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => {
      const payload = await http.request("/api/v1/quotations", {
        method: "GET",
        query: { workRequestId, status, page, pageSize },
        signal: options.signal,
      });
      return normalizePage(payload, (dto) => mapClientQuotationDto(dto));
    },
    devCall: (store) => {
      const snap = store.snapshot();
      const ownedWrIds = clientId ? new Set(snap.workRequests.filter((w) => w.Client_id === clientId).map((w) => w.WR_ID)) : null;
      const items = snap.clientQuotations
        .filter((q) => (!ownedWrIds || ownedWrIds.has(q.Work_request_id)) && (!workRequestId || q.Work_request_id === workRequestId) && (!status || q.QCdecision_status === status))
        .map((q) => {
          const hasAcceptedSibling = snap.clientQuotations.some((other) => other.Work_request_id === q.Work_request_id && other.QCdecision_status === "Accepted" && other.CQ_ID !== q.CQ_ID);
          return mapClientQuotationDto(q, { hasAcceptedSibling });
        });
      return { items, total: items.length, page, pageSize };
    },
  });
}

export async function createQuotation(adminId, input, options = {}) {
  const clean = validateClientQuotationInput(input);
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapClientQuotationDto(await http.request("/api/v1/quotations", { method: "POST", body: clean, signal: options.signal })),
    devCall: (store) => {
      const snap = store.createQuotation(adminId, clean);
      return mapClientQuotationDto(snap.clientQuotations[0]);
    },
  });
}

/**
 * Changes a quotation while it is still Pending. Only the fields given are sent; the server checks
 * the dates against what is stored. The preview store has no edit, so this is API-only.
 */
export async function updateQuotation(cqId, patch, options = {}) {
  const clean = {};
  for (const key of ["issueDate", "validUntilDate", "proposedTotalAmount", "summary"]) {
    if (patch?.[key] !== undefined) clean[key] = patch[key];
  }
  if (clean.issueDate && clean.validUntilDate && clean.validUntilDate < clean.issueDate) {
    throw Error("Quotation validity date cannot precede the issue date.");
  }
  if (clean.proposedTotalAmount !== undefined && !(Number(clean.proposedTotalAmount) >= 0)) {
    throw Error("Proposed total amount must be zero or more.");
  }
  if (!Object.keys(clean).length) throw Error("Change at least one field.");
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapClientQuotationDto(await http.request(`/api/v1/quotations/${cqId}`, { method: "PATCH", body: clean, signal: options.signal })),
    devCall: () => {
      throw Error("Editing a quotation needs the server.");
    },
  });
}

export async function decideQuotation(cqId, clientId, decision, options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapClientQuotationDto(await http.request(`/api/v1/quotations/${cqId}/decision`, { method: "POST", body: { decision }, signal: options.signal })),
    devCall: (store) => {
      const snap = store.decideQuotation(cqId, clientId, decision);
      return mapClientQuotationDto(snap.clientQuotations.find((q) => q.CQ_ID === cqId));
    },
  });
}

export async function listProjects({ status, leaderEngId, clientId, page = 1, pageSize = 20, ...options } = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => {
      const payload = await http.request("/api/v1/projects", {
        method: "GET",
        query: { status, page, pageSize },
        signal: options.signal,
      });
      return normalizePage(payload, mapProjectDto);
    },
    devCall: (store) => {
      const snap = store.snapshot();
      const allowedQuotes = clientId
        ? new Set(snap.clientQuotations.filter((q) => snap.workRequests.some((w) => w.WR_ID === q.Work_request_id && w.Client_id === clientId)).map((q) => q.CQ_ID))
        : null;
      const items = snap.projects
        .filter((p) =>
          (!status || p.Pstatus === status) &&
          (!leaderEngId || p.Leader_eng_id === leaderEngId) &&
          (!allowedQuotes || allowedQuotes.has(p.Client_quotation_id)),
        )
        .map(mapProjectDto);
      return { items, total: items.length, page, pageSize };
    },
  });
}

export async function createProject(input, options = {}) {
  const clean = validateProjectInput(input);
  return runDomainOperation({
    ...options,
    apiCall: async (http) => {
      // The server sets the status (In progress), completion (0) and actual end itself.
      const { clientQuotationId, name, location, approvedBudget, startDate, targetDate, leaderEngId, assignmentDate } = clean;
      const body = { clientQuotationId, name, location, approvedBudget, startDate, targetDate, leaderEngId, assignmentDate };
      return mapProjectDto(await http.request("/api/v1/projects", { method: "POST", body, signal: options.signal }));
    },
    devCall: (store) => {
      const snap = store.createProject(clean);
      return mapProjectDto(snap.projects[0]);
    },
  });
}

export async function updateProject(projectId, patch, options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapProjectDto(await http.request(`/api/v1/projects/${projectId}`, { method: "PATCH", body: patch, signal: options.signal })),
    devCall: (store) => {
      const snap = store.updateProject(projectId, patch);
      return mapProjectDto(snap.projects.find((p) => p.P_ID === projectId));
    },
  });
}
