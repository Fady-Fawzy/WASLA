// This service manages Payment and PaymentProject records. Supplier payments (for a supplier offer)
// are recorded by an Administrator and verified by that offer's supplier; client payments (no offer,
// always linked to a project) are recorded by the Client and verified by an Administrator.
import { validateClientPaymentInput, validatePaymentInput } from "../schema/waslaSchema.js";
import { mapPaymentDto } from "../api/mappers.js";
import { normalizePage, runDomainOperation } from "./serviceRuntime.js";

export async function listPayments({ kind, supplierId, supplierOfferId, projectId, status, page, pageSize, ...options } = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => normalizePage(await http.request("/api/v1/payments", { method: "GET", query: { kind, supplierOfferId, projectId, status, page, pageSize }, signal: options.signal }), (dto) => mapPaymentDto(dto)),
    devCall: (store) => {
      const snap = store.snapshot();
      const offerIdsBySupplier = supplierId
        ? new Set(snap.supplierOffers.filter((o) => o.Supplier_id === supplierId).map((o) => o.SO_ID))
        : null;
      const items = snap.payments
        .map((p) => mapPaymentDto(p, snap.paymentProjects.find((pp) => pp.PAY_ref === p.PAY_ref)))
        .filter((p) =>
          (!kind || p.kind === kind) &&
          (!supplierOfferId || p.supplierOfferId === supplierOfferId) &&
          (!offerIdsBySupplier || offerIdsBySupplier.has(p.supplierOfferId)) &&
          (!projectId || p.projectId === projectId) &&
          (!status || p.status === status),
        );
      return { items, total: items.length, page: 1, pageSize: items.length || 20 };
    },
  });
}

/** An Administrator records a supplier payment. */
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

/** A Client records a payment for one of their own projects (`clientId` is used by the demo store only). */
export async function createClientPayment(input, { clientId, ...options } = {}) {
  const clean = validateClientPaymentInput(input);
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapPaymentDto(await http.request("/api/v1/payments", { method: "POST", body: clean, signal: options.signal })),
    devCall: (store) => {
      const snap = store.createClientPayment(clean, clientId);
      const row = snap.payments[0];
      return mapPaymentDto(row, snap.paymentProjects.find((pp) => pp.PAY_ref === row.PAY_ref));
    },
  });
}

/**
 * Verifies or rejects a Pending payment. The server decides who may: an Administrator for a client
 * payment, the offer's supplier for a supplier payment. `deciderId` is the signed-in account.
 */
export async function verifyPayment(payRef, deciderId, status, options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapPaymentDto(await http.request(`/api/v1/payments/${encodeURIComponent(payRef)}/verify`, { method: "PATCH", body: { status }, signal: options.signal })),
    devCall: (store) => {
      const snap = store.verifyPayment(payRef, deciderId, status);
      const row = snap.payments.find((p) => p.PAY_ref === payRef);
      return mapPaymentDto(row, snap.paymentProjects.find((pp) => pp.PAY_ref === payRef));
    },
  });
}
