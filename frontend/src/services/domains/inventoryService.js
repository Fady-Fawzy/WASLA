// This service manages Warehouse, Material, WarehouseMaterial, ProjectStock, PMR and MaterialTransfer operations.
import { validateProjectMaterialRequestInput, validateProjectStockConsumption, validateMaterialTransferInput } from "../schema/waslaSchema.js";
import { mapMaterialDto, mapMaterialTransferDto, mapMovementSuggestionsDto, mapProjectMaterialRequestDto, mapProjectStockDto, mapWarehouseDto, mapWarehouseStockDto } from "../api/mappers.js";
import { normalizePage, runDomainOperation } from "./serviceRuntime.js";

/** Adds the store's coverage to a mapped request (the server sends it with every line). */
function withCoverage(request, coverage) {
  return {
    ...request,
    items: request.items.map((line) => {
      const c = coverage.get(`${request.id}|${line.materialCode}`);
      return c ? { ...line, coveredQuantity: c.covered, deliveredQuantity: c.delivered, shortageQuantity: c.shortage } : line;
    }),
  };
}

export async function listWarehouses({ page, pageSize, ...options } = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => normalizePage(await http.request("/api/v1/warehouses", { method: "GET", query: { page, pageSize }, signal: options.signal }), mapWarehouseDto),
    devCall: (store) => {
      const items = store.snapshot().warehouses.map(mapWarehouseDto);
      return { items, total: items.length, page: 1, pageSize: items.length || 20 };
    },
  });
}

export async function listMaterials({ page, pageSize, ...options } = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => normalizePage(await http.request("/api/v1/materials", { method: "GET", query: { page, pageSize }, signal: options.signal }), mapMaterialDto),
    devCall: (store) => {
      const items = store.snapshot().materials.map(mapMaterialDto);
      return { items, total: items.length, page: 1, pageSize: items.length || 20 };
    },
  });
}

export async function listWarehouseStock({ warehouseId, materialCode, ...options } = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => normalizePage(await http.request("/api/v1/inventory/warehouse-stock", { method: "GET", query: { warehouseId, materialCode }, signal: options.signal }), mapWarehouseStockDto),
    devCall: (store) => {
      const items = store.snapshot().warehouseMaterials
        .filter((row) => (!warehouseId || row.Warehouse_id === warehouseId) && (!materialCode || row.Material_code === materialCode))
        .map(mapWarehouseStockDto);
      return { items, total: items.length, page: 1, pageSize: items.length || 20 };
    },
  });
}

export async function listProjectStock({ projectId, materialCode, page, pageSize, ...options } = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => normalizePage(await http.request("/api/v1/inventory/project-stock", { method: "GET", query: { projectId, materialCode, page, pageSize }, signal: options.signal }), mapProjectStockDto),
    devCall: (store) => {
      const items = store.snapshot().projectStocks
        .filter((row) => (!projectId || row.Project_ID === projectId) && (!materialCode || row.Material_code === materialCode))
        .map(mapProjectStockDto);
      return { items, total: items.length, page: 1, pageSize: items.length || 20 };
    },
  });
}

export async function logProjectStockConsumption(input, options = {}) {
  const clean = validateProjectStockConsumption(input, options.currentStock);
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapProjectStockDto(await http.request(`/api/v1/inventory/project-stock/${clean.projectId}/${encodeURIComponent(clean.materialCode)}/consumption`, { method: "PATCH", body: { consumedQuantity: clean.consumedQuantity }, signal: options.signal })),
    devCall: (store) => {
      const snap = store.logProjectStockConsumption(clean);
      return mapProjectStockDto(snap.projectStocks.find((s) => s.Project_ID === clean.projectId && s.Material_code === clean.materialCode));
    },
  });
}

export async function listProjectMaterialRequests({ projectId, status, page, pageSize, ...options } = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => normalizePage(await http.request("/api/v1/project-material-requests", { method: "GET", query: { projectId, status, page, pageSize }, signal: options.signal }), (dto) => mapProjectMaterialRequestDto(dto)),
    devCall: (store) => {
      const snap = store.snapshot();
      const { coverage } = store.movementState();
      const items = snap.projectMaterialRequests
        .filter((r) => (!projectId || r.Project_ID === projectId) && (!status || r.PMRstatus === status))
        .map((r) => withCoverage(mapProjectMaterialRequestDto(r, snap.projectMaterialRequestsMaterials), coverage));
      return { items, total: items.length, page: 1, pageSize: items.length || 20 };
    },
  });
}

export async function createProjectMaterialRequest(input, options = {}) {
  const clean = validateProjectMaterialRequestInput(input);
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapProjectMaterialRequestDto(await http.request("/api/v1/project-material-requests", { method: "POST", body: clean, signal: options.signal })),
    devCall: (store) => {
      const snap = store.createProjectMaterialRequest(clean);
      return withCoverage(mapProjectMaterialRequestDto(snap.projectMaterialRequests[0], snap.projectMaterialRequestsMaterials), store.movementState().coverage);
    },
  });
}

export async function listMaterialTransfers({ projectId, warehouseId, status, page, pageSize, ...options } = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => normalizePage(await http.request("/api/v1/material-transfers", { method: "GET", query: { projectId, warehouseId, status, page, pageSize }, signal: options.signal }), (dto) => mapMaterialTransferDto(dto)),
    devCall: (store) => {
      const snap = store.snapshot();
      const items = snap.materialTransfers
        .map((mt) => mapMaterialTransferDto(mt, snap.transferringDetails.find((d) => d.Material_transfer_ID === mt.MT_ID), snap.transferredMaterials))
        .filter((mt) => (!status || mt.status === status) && (!warehouseId || mt.involvedWarehouseId === warehouseId) && (!projectId || mt.sourceProjectId === projectId || mt.destinationProjectId === projectId));
      return { items, total: items.length, page: 1, pageSize: items.length || 20 };
    },
  });
}

export async function createMaterialTransfer(input, options = {}) {
  const clean = validateMaterialTransferInput(input);
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapMaterialTransferDto(await http.request("/api/v1/material-transfers", { method: "POST", body: clean, signal: options.signal })),
    devCall: (store) => {
      const snap = store.createMaterialTransfer(clean);
      const mt = snap.materialTransfers[0];
      return mapMaterialTransferDto(mt, snap.transferringDetails.find((d) => d.Material_transfer_ID === mt.MT_ID), snap.transferredMaterials);
    },
  });
}

export async function updateMaterialTransferStatus(mtId, status, options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapMaterialTransferDto(await http.request(`/api/v1/material-transfers/${mtId}/status`, { method: "PATCH", body: { status }, signal: options.signal })),
    devCall: (store) => {
      const snap = store.updateMaterialTransferStatus(mtId, status);
      const mt = snap.materialTransfers.find((t) => t.MT_ID === mtId);
      return mapMaterialTransferDto(mt, snap.transferringDetails.find((d) => d.Material_transfer_ID === mtId), snap.transferredMaterials);
    },
  });
}

/**
 * GET /material-movements/suggestions (Super and Material Admin only): the movements the system proposes
 * from open requests and closed-project surplus, the shortages no suggestion can source, and surplus
 * awaiting a decision.
 */
export async function listMovementSuggestions(options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapMovementSuggestionsDto(await http.request("/api/v1/material-movements/suggestions", { method: "GET", signal: options.signal })),
    devCall: (store) => {
      const { suggestions, shortages, awaitingDecision } = store.movementState();
      return mapMovementSuggestionsDto({ suggestions, shortages, awaitingDecision });
    },
  });
}

/**
 * POST /material-movements/suggestions/decision: records the suggestion as an Approved or Rejected
 * transfer. `lines` are the lines the admin saw; the server answers 409 SUGGESTION_CHANGED when they
 * no longer match and 404 SUGGESTION_NOT_FOUND when the suggestion is gone. In the dev preview the
 * deciding admin is `options.adminId`; the server takes it from the session.
 */
export async function decideMovementSuggestion({ key, decision, lines }, options = {}) {
  if (!key || !["Approve", "Reject"].includes(decision)) throw Error("Choose a suggestion and Approve or Reject.");
  const body = { key, decision, lines: lines.map((l) => ({ materialCode: l.materialCode, quantity: Number(l.quantity) })) };
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapMaterialTransferDto(await http.request("/api/v1/material-movements/suggestions/decision", { method: "POST", body, signal: options.signal })),
    devCall: (store) => {
      const { snapshot, mtId } = store.decideMovementSuggestion(body, options.adminId ?? 1);
      const mt = snapshot.materialTransfers.find((t) => t.MT_ID === mtId);
      return mapMaterialTransferDto(mt, snapshot.transferringDetails.find((d) => d.Material_transfer_ID === mtId), snapshot.transferredMaterials);
    },
  });
}

/** ADM-017: an administrator can only reject a Pending request; the system approves and fulfils them itself. */
export async function updateProjectMaterialRequestStatus(pmrId, status, options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapProjectMaterialRequestDto(await http.request(`/api/v1/project-material-requests/${pmrId}/status`, { method: "PATCH", body: { status }, signal: options.signal })),
    devCall: (store) => {
      const snap = store.setProjectMaterialRequestStatus(pmrId, status);
      return withCoverage(mapProjectMaterialRequestDto(snap.projectMaterialRequests.find((r) => r.PMR_ID === pmrId), snap.projectMaterialRequestsMaterials), store.movementState().coverage);
    },
  });
}
