// This service manages SupplierOffer Payment and PaymentProject records.
import { validatePaymentInput } from "../schema/waslaSchema.js";
import { mapPaymentDto } from "../api/mappers.js";
import { normalizePage, runDomainOperation } from "./serviceRuntime.js";

export async function listPayments({ supplierId, supplierOfferId, projectId, status, ...options } = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => normalizePage(await http.request("/api/v1/payments", { method: "GET", query: { supplierOfferId, projectId, status }, signal: options.signal }), (dto) => mapPaymentDto(dto)),
    devCall: (store) => {
      const snap = store.snapshot();
      const offerIdsBySupplier = supplierId
        ? new Set(snap.supplierOffers.filter((o) => o.Supplier_id === supplierId).map((o) => o.SO_ID))
        : null;
      const items = snap.payments
        .map((p) => mapPaymentDto(p, snap.paymentProjects.find((pp) => pp.PAY_ref === p.PAY_ref)))
        .filter((p) =>
          (!supplierOfferId || p.supplierOfferId === supplierOfferId) &&
          (!offerIdsBySupplier || offerIdsBySupplier.has(p.supplierOfferId)) &&
          (!projectId || p.projectId === projectId) &&
          (!status || p.status === status),
        );
      return { items, total: items.length, page: 1, pageSize: items.length || 20 };
    },
  });
}

export async function createPayment(input, options = {}) {
  const clean = validatePaymentInput(input);
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapPaymentDto(await http.request("/api/v1/payments", { method: "POST", body: clean, signal: options.signal })),
    devCall: (store) => {
      const snap = store.createPayment(clean);
      const row = snap.payments[0];
      return mapPaymentDto(row, snap.paymentProjects.find((pp) => pp.PAY_ref === row.PAY_ref));
    },
  });
}

export async function verifyPayment(payRef, adminId, status, options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapPaymentDto(await http.request(`/api/v1/payments/${encodeURIComponent(payRef)}/verify`, { method: "PATCH", body: { status }, signal: options.signal })),
    devCall: (store) => {
      const snap = store.verifyPayment(payRef, adminId, status);
      const row = snap.payments.find((p) => p.PAY_ref === payRef);
      return mapPaymentDto(row, snap.paymentProjects.find((pp) => pp.PAY_ref === payRef));
    },
  });
}
