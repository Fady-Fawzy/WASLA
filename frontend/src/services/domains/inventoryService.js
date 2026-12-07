// This service manages Warehouse, Material, WarehouseMaterial, ProjectStock, PMR and MaterialTransfer operations.
import { validateProjectMaterialRequestInput, validateProjectStockConsumption, validateMaterialTransferInput } from "../schema/waslaSchema.js";
import { mapMaterialDto, mapMaterialTransferDto, mapProjectMaterialRequestDto, mapProjectStockDto, mapWarehouseDto, mapWarehouseStockDto } from "../api/mappers.js";
import { normalizePage, runDomainOperation } from "./serviceRuntime.js";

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
      const items = snap.projectMaterialRequests
        .filter((r) => (!projectId || r.Project_ID === projectId) && (!status || r.PMRstatus === status))
        .map((r) => mapProjectMaterialRequestDto(r, snap.projectMaterialRequestsMaterials));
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
      return mapProjectMaterialRequestDto(snap.projectMaterialRequests[0], snap.projectMaterialRequestsMaterials);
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

/** ADM-017: Pending → Approved or Rejected, then Approved → Fulfilled. */
export async function updateProjectMaterialRequestStatus(pmrId, status, options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapProjectMaterialRequestDto(await http.request(`/api/v1/project-material-requests/${pmrId}/status`, { method: "PATCH", body: { status }, signal: options.signal })),
    devCall: (store) => {
      const snap = store.setProjectMaterialRequestStatus(pmrId, status);
      return mapProjectMaterialRequestDto(snap.projectMaterialRequests.find((r) => r.PMR_ID === pmrId), snap.projectMaterialRequestsMaterials);
    },
  });
}
