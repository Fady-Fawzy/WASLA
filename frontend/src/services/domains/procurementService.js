// This service manages CompanyMaterialRequest and SupplierOffer procurement records.
import {
  validateCompanyMaterialRequestInput,
  validateOrderStatusInput,
  validateSupplierOfferChangeInput,
  validateSupplierOfferInput,
} from "../schema/waslaSchema.js";
import { mapCompanyMaterialRequestDto, mapSupplierOfferDto } from "../api/mappers.js";
import { normalizePage, runDomainOperation } from "./serviceRuntime.js";

export function listSupplierCatalog(options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => (await http.request("/api/v1/supplier-catalog", { signal: options.signal })).items,
  });
}

export function saveCatalogEntry(item, options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: (http) => http.request("/api/v1/supplier-catalog", { method: "POST", body: item }),
  });
}

export function removeCatalogEntry(materialCode, options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: (http) => http.request("/api/v1/supplier-catalog/remove", { method: "POST", body: { materialCode } }),
  });
}

export async function listCompanyMaterialRequests({ status, warehouseId, page, pageSize, ...options } = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => normalizePage(await http.request("/api/v1/company-material-requests", { method: "GET", query: { status, warehouseId, page, pageSize }, signal: options.signal }), (dto) => mapCompanyMaterialRequestDto(dto)),
    devCall: (store) => {
      const snap = store.snapshot();
      const items = snap.companyMaterialRequests
        .filter((r) => (!status || r.CMR_status === status) && (!warehouseId || r.Warehouse_id === warehouseId))
        .map((r) => mapCompanyMaterialRequestDto(r, snap.companyRequestContainsMaterials));
      return { items, total: items.length, page: 1, pageSize: items.length || 20 };
    },
  });
}

export async function createCompanyMaterialRequest(input, options = {}) {
  const clean = validateCompanyMaterialRequestInput(input);
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapCompanyMaterialRequestDto(await http.request("/api/v1/company-material-requests", { method: "POST", body: clean, signal: options.signal })),
    devCall: (store) => {
      const snap = store.createCompanyMaterialRequest(clean);
      return mapCompanyMaterialRequestDto(snap.companyMaterialRequests[0], snap.companyRequestContainsMaterials);
    },
  });
}

export async function listSupplierOffers({ companyMaterialRequestId, supplierId, status, page, pageSize, ...options } = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => normalizePage(await http.request("/api/v1/supplier-offers", { method: "GET", query: { companyMaterialRequestId, supplierId, status, page, pageSize }, signal: options.signal }), (dto) => mapSupplierOfferDto(dto)),
    devCall: (store) => {
      const snap = store.snapshot();
      const items = snap.supplierOffers
        .filter((o) => (!companyMaterialRequestId || o.Company_material_request_id === companyMaterialRequestId) && (!supplierId || o.Supplier_id === supplierId) && (!status || o.SOstatus === status))
        .map((o) => mapSupplierOfferDto(o, snap.offerContainsMaterials));
      return { items, total: items.length, page: 1, pageSize: items.length || 20 };
    },
  });
}

export async function createSupplierOffer(input, options = {}) {
  const clean = validateSupplierOfferInput(input);
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapSupplierOfferDto(await http.request("/api/v1/supplier-offers", { method: "POST", body: clean, signal: options.signal })),
    devCall: (store) => {
      const snap = store.createSupplierOffer(clean);
      return mapSupplierOfferDto(snap.supplierOffers[0], snap.offerContainsMaterials);
    },
  });
}

export async function decideSupplierOffer(soId, status, options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapSupplierOfferDto(await http.request(`/api/v1/supplier-offers/${soId}/decision`, { method: "POST", body: { status }, signal: options.signal })),
    devCall: (store) => {
      const snap = store.decideSupplierOffer(soId, status);
      return mapSupplierOfferDto(snap.supplierOffers.find((o) => o.SO_ID === soId), snap.offerContainsMaterials);
    },
  });
}

/**
 * SUP-005: a supplier changes their own Submitted offer (its validity and/or all of its lines).
 * `supplierId` is the signed-in supplier; only the preview store needs it, the server uses the session.
 */
export async function updateSupplierOffer(soId, input, { supplierId, ...options } = {}) {
  const clean = validateSupplierOfferChangeInput(input);
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapSupplierOfferDto(await http.request(`/api/v1/supplier-offers/${soId}`, { method: "PATCH", body: clean, signal: options.signal })),
    devCall: (store) => {
      const snap = store.updateSupplierOffer(soId, supplierId, clean);
      return mapSupplierOfferDto(snap.supplierOffers.find((o) => o.SO_ID === soId), snap.offerContainsMaterials);
    },
  });
}

/** A supplier withdraws their own Submitted offer. */
export async function withdrawSupplierOffer(soId, { supplierId, ...options } = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapSupplierOfferDto(await http.request(`/api/v1/supplier-offers/${soId}/withdraw`, { method: "POST", body: {}, signal: options.signal })),
    devCall: (store) => {
      const snap = store.withdrawSupplierOffer(soId, supplierId);
      return mapSupplierOfferDto(snap.supplierOffers.find((o) => o.SO_ID === soId), snap.offerContainsMaterials);
    },
  });
}

/**
 * A supplier moves their purchase order one step on (Accepted -> Confirmed -> Shipped -> Delivered).
 * `input` is `{ status, deliveryNotes? }`; the server also sends the notes to the administrators.
 */
export async function updateSupplierOrderStatus(soId, input, { supplierId, ...options } = {}) {
  const clean = validateOrderStatusInput(input);
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapSupplierOfferDto(await http.request(`/api/v1/supplier-offers/${soId}/order-status`, { method: "PATCH", body: clean, signal: options.signal })),
    devCall: (store) => {
      const snap = store.updateSupplierOrderStatus(soId, supplierId, clean);
      return mapSupplierOfferDto(snap.supplierOffers.find((o) => o.SO_ID === soId), snap.offerContainsMaterials);
    },
  });
}
