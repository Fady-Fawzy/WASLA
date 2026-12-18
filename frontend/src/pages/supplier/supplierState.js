// This file enforces Supplier portal isolation, SQL offer/payment rules and mutations.
import { day } from "../admin/demoData.js";
import { toIsoDatePart } from "../../utils/dateFormat.js";
import {
  deriveDisplayRef,
  groupMessagesIntoThreads,
  mapCompanyMaterialRequestDto,
  mapComplaintDto,
  mapPaymentDto,
  mapSupplierOfferDto,
} from "../../services/api/mappers.js";
import { isAwardedOffer, nextOrderStep } from "../../services/schema/offerStatus.js";
import {
  validateComplaintInput,
  validateMessageInput,
  validateOrderStatusInput,
  validateSupplierOfferChangeInput,
  validateSupplierOfferInput,
} from "../../services/schema/waslaSchema.js";
import { adminContacts, materialsCatalog, supplierAccounts, warehouses } from "./demoData.js";

function immutableView(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  Object.values(value).forEach(immutableView);
  return Object.freeze(value);
}

function nextIntId(rows) {
  return rows.reduce((max, row) => Math.max(max, Number(row.id ?? 0)), 0) + 1;
}

function buildDirectoryMap() {
  const map = new Map();
  for (const admin of adminContacts) map.set(admin.userId, admin);
  for (const sup of supplierAccounts) map.set(sup.userId, sup);
  return map;
}

function requireActiveSupplier(supplierId) {
  const numericId = Number(supplierId);
  const supplier = supplierAccounts.find((entry) => entry.userId === numericId);
  if (!supplier || supplier.accStatus !== "Active") {
    throw Error("Only an Active Supplier account can access this workspace.");
  }
  return supplier;
}

export const supplierPolicy = {
  canSubmitOffer: (cmr, today = day()) =>
    Boolean(cmr && cmr.status === "Open" && (!cmr.closingDate || cmr.closingDate >= today)),
};

export function offerLineDefaults(item, catalog, editing) {
  const sent = editing?.items.find((line) => line.materialCode === item.materialCode);
  const saved = catalog.find((line) => line.materialCode === item.materialCode);
  return {
    materialCode: item.materialCode,
    qty: sent ? String(sent.qty) : "",
    unitPrice: String(sent?.unitPrice ?? saved?.unitPrice ?? item.targetUnitPrice ?? 0),
  };
}

/**
 * Adds what the screens need to know about each offer and request: whether an offer is a purchase
 * order, the step the supplier can take on it, whether it can still be edited or withdrawn, and the
 * Submitted offer the supplier already has on each request. Used by both the live and preview shells.
 */
export function withOfferActions(companyRequests, offers) {
  const requestById = new Map(companyRequests.map((request) => [request.id, request]));
  const decorated = offers.map((offer) => {
    const canChange = offer.status === "Submitted" && Boolean(requestById.get(offer.companyMaterialRequestId)?.canSubmitOffer);
    return { ...offer, isOrder: isAwardedOffer(offer.status), nextStep: nextOrderStep(offer.status), canEdit: canChange, canWithdraw: canChange };
  });
  const activeOfferByRequest = new Map(decorated.filter((offer) => offer.status === "Submitted").map((offer) => [offer.companyMaterialRequestId, offer.id]));
  const requests = companyRequests.map((request) => ({
    ...request,
    status: request.status === "Open" && !request.canSubmitOffer ? "Closed" : request.status,
    activeOfferId: activeOfferByRequest.get(request.id) ?? null,
  }));
  return { companyRequests: requests, offers: decorated };
}

export function supplierView(state, supplierId, today = day()) {
  const supplier = structuredClone(requireActiveSupplier(supplierId));
  const warehouseById = Object.fromEntries(warehouses.map((w) => [w.id, w]));
  const materialByCode = Object.fromEntries(materialsCatalog.map((m) => [m.code, m]));
  const directory = buildDirectoryMap();

  const companyRequests = state.companyRequests.map((cmr) => {
    const mapped = mapCompanyMaterialRequestDto(cmr);
    const war = warehouseById[mapped.warehouseId];
    return {
      ...mapped,
      warehouseName: war?.name ?? `WAR-${mapped.warehouseId}`,
      warehouseAddress: war?.address ?? "—",
      adminName: directory.get(mapped.adminId)?.name ?? "WASLA Admin",
      canSubmitOffer: supplierPolicy.canSubmitOffer(mapped, today),
      items: mapped.items.map((line) => ({
        ...line,
        materialName: materialByCode[line.materialCode]?.name ?? line.materialCode,
        unit: materialByCode[line.materialCode]?.unitOfMeasure ?? "",
      })),
    };
  });

  const cmrById = Object.fromEntries(companyRequests.map((r) => [r.id, r]));

  const offers = state.supplierOffers
    .filter((o) => o.supplierId === supplier.userId)
    .map((o) => {
      const mapped = mapSupplierOfferDto(o, [], { today });
      const cmr = cmrById[mapped.companyMaterialRequestId];
      return {
        ...mapped,
        companyRequestRef: cmr?.displayRef ?? deriveDisplayRef("CMR", mapped.companyMaterialRequestId),
        warehouseName: cmr?.warehouseName ?? "—",
        items: mapped.items.map((line) => ({
          ...line,
          materialName: materialByCode[line.materialCode]?.name ?? line.materialCode,
          unit: materialByCode[line.materialCode]?.unitOfMeasure ?? "",
        })),
      };
    });

  const withActions = withOfferActions(companyRequests, offers);
  const offerById = Object.fromEntries(withActions.offers.map((o) => [o.id, o]));
  const ownedOfferIds = new Set(offers.map((o) => o.id));

  const payments = state.payments
    .filter((p) => ownedOfferIds.has(p.supplierOfferId))
    .map((p) => {
      const mapped = mapPaymentDto(p);
      return {
        ...mapped,
        id: mapped.payRef,
        offerRef: offerById[mapped.supplierOfferId]?.displayRef ?? deriveDisplayRef("SO", mapped.supplierOfferId),
        projectRef: mapped.projectId != null ? deriveDisplayRef("PR", mapped.projectId) : null,
        recorderName: directory.get(mapped.adminId)?.name ?? "WASLA Administration",
      };
    });

  const complaints = state.complaints
    .filter((c) => c.compUserId === supplier.userId)
    .map((c) => mapComplaintDto(c));

  const conversations = groupMessagesIntoThreads(state.messages, supplier.userId, directory);

  const activityItems = [
    ...withActions.offers
      .filter((o) => o.isOrder && o.nextStep)
      .map((o) => ({ id: `sup-act-order-${o.id}`, kind: "orders", recordId: o.id, title: `${o.displayRef} purchase order: ${o.nextStep.label.toLowerCase()}`, date: toIsoDatePart(o.submissionDate) })),
    ...companyRequests
      .filter((r) => r.canSubmitOffer)
      .map((r) => ({ id: `sup-act-cmr-${r.id}`, kind: "requests", recordId: r.id, title: `${r.displayRef} open · ${r.warehouseName}`, date: r.closingDate ?? r.issueDate })),
    ...payments
      .filter((p) => p.status === "Pending")
      .map((p) => ({ id: `sup-act-pay-${p.payRef}`, kind: "payments", recordId: p.payRef, title: `${p.payRef} payment pending verification`, date: toIsoDatePart(p.date) })),
  ];

  return immutableView({
    supplier,
    companyRequests: withActions.companyRequests,
    offers: withActions.offers,
    payments,
    complaints,
    conversations,
    recipients: structuredClone(adminContacts),
    warehouses: structuredClone(warehouses),
    materials: structuredClone(materialsCatalog),
    activityItems,
  });
}

function resolveRecipientId(id, values, conversations) {
  if (values?.recipientId != null && values.recipientId !== "") return Number(values.recipientId);
  if (typeof id === "string" && id.startsWith("THREAD-")) return Number(id.slice("THREAD-".length));
  const found = conversations.find((t) => t.id === id);
  return found ? found.counterpartyId : Number(id);
}

/** The supplier's own offer, or an error that does not reveal other suppliers' offers. */
function ownOffer(state, supplier, id) {
  const offer = state.supplierOffers.find((o) => o.id === Number(id) && o.supplierId === supplier.userId);
  if (!offer) throw Error("You have no supplier offer with that ID.");
  return offer;
}

function requireSubmitted(offer, verb) {
  if (offer.status !== "Submitted") throw Error(`Only Submitted offers can be ${verb}; this one is ${offer.status}.`);
}

function requireLinesInRequest(cmr, items) {
  const allowedCodes = new Set(cmr.items.map((line) => line.materialCode));
  for (const item of items) {
    if (!allowedCodes.has(item.materialCode)) {
      throw Error(`Material ${item.materialCode} is not requested in CMR-${cmr.id}.`);
    }
  }
}

export function updateSupplierDemo(state, supplierId, { action, id, status, values = {} }) {
  const supplier = requireActiveSupplier(supplierId);
  const directory = buildDirectoryMap();

  switch (action) {
    case "submitOffer": {
      const clean = validateSupplierOfferInput({
        supplierId: supplier.userId,
        companyMaterialRequestId: values.companyMaterialRequestId ?? values.cmrId ?? id,
        validityDays: values.validityDays,
        items: values.items,
      });
      const cmr = state.companyRequests.find((r) => r.id === clean.companyMaterialRequestId);
      if (!cmr || !supplierPolicy.canSubmitOffer(cmr)) {
        throw Error("Offers can only be submitted for open company material requests before their closing date.");
      }
      requireLinesInRequest(cmr, clean.items);
      if (state.supplierOffers.some((o) => o.supplierId === supplier.userId && o.companyMaterialRequestId === cmr.id && o.status === "Submitted")) {
        throw Error("You already have a submitted offer on this request. Edit or withdraw it instead.");
      }
      const nextId = nextIntId(state.supplierOffers);
      const created = {
        id: nextId,
        displayRef: `SO-${nextId}`,
        submissionDate: new Date().toISOString().slice(0, 19) + "Z",
        status: "Submitted",
        validityDays: clean.validityDays,
        supplierId: clean.supplierId,
        companyMaterialRequestId: clean.companyMaterialRequestId,
        items: clean.items,
      };
      return { ...state, supplierOffers: [created, ...state.supplierOffers] };
    }

    // The supplier edits their own Submitted offer while its request is still open.
    case "updateOffer": {
      const offer = ownOffer(state, supplier, id);
      requireSubmitted(offer, "edited");
      const cmr = state.companyRequests.find((r) => r.id === offer.companyMaterialRequestId);
      if (!cmr || !supplierPolicy.canSubmitOffer(cmr)) {
        throw Error("The material request is not open for offers (it is closed or past its closing date).");
      }
      const changes = validateSupplierOfferChangeInput({ validityDays: values.validityDays, items: values.items });
      if (changes.items) requireLinesInRequest(cmr, changes.items);
      return { ...state, supplierOffers: state.supplierOffers.map((o) => (o === offer ? { ...o, ...changes } : o)) };
    }

    // Withdrawal follows the same deadline as editing.
    case "withdrawOffer": {
      const offer = ownOffer(state, supplier, id);
      requireSubmitted(offer, "withdrawn");
      if (!supplierPolicy.canSubmitOffer(state.companyRequests.find((r) => r.id === offer.companyMaterialRequestId))) {
        throw Error("The material request is not open for offers (it is closed or past its closing date).");
      }
      return { ...state, supplierOffers: state.supplierOffers.map((o) => (o === offer ? { ...o, status: "Withdrawn" } : o)) };
    }

    // The supplier moves an awarded offer (the purchase order) one step on; notes go to the administrators as messages.
    case "updateOrderStatus": {
      const offer = ownOffer(state, supplier, id);
      const clean = validateOrderStatusInput({ status: values.status ?? status, deliveryNotes: values.deliveryNotes });
      if (nextOrderStep(offer.status)?.status !== clean.status) {
        throw Error(`This order is ${offer.status}; it cannot be set to ${clean.status}.`);
      }
      const sentTime = new Date().toISOString().slice(0, 19) + "Z";
      let nextMessageId = nextIntId(state.messages);
      const sent = adminContacts
        .filter((admin) => ["Super Admin", "Material Admin"].includes(admin.title))
        .map((admin) => ({
          id: nextMessageId++,
          subject: `Order ${offer.displayRef} — ${clean.status}`,
          body: [`${supplier.name} set order ${offer.displayRef} to ${clean.status}.`, clean.deliveryNotes && `Delivery notes: ${clean.deliveryNotes}`].filter(Boolean).join("\n\n"),
          sentTime,
          senderId: supplier.userId,
          recipientId: admin.userId,
        }));
      return {
        ...state,
        supplierOffers: state.supplierOffers.map((o) => (o === offer ? { ...o, status: clean.status } : o)),
        messages: [...state.messages, ...sent],
      };
    }

    case "message": {
      const conversations = groupMessagesIntoThreads(state.messages, supplier.userId, directory);
      const recipientId = resolveRecipientId(id, values, conversations);
      if (!adminContacts.some((admin) => admin.userId === recipientId)) {
        throw Error("Suppliers can only message WASLA Administrators.");
      }
      const clean = validateMessageInput({
        senderId: supplier.userId,
        recipientId,
        subject: values.subject,
        body: values.text ?? values.body,
      });
      const created = {
        id: nextIntId(state.messages),
        subject: clean.subject,
        body: clean.body,
        sentTime: new Date().toISOString().slice(0, 19) + "Z",
        senderId: clean.senderId,
        recipientId: clean.recipientId,
      };
      return { ...state, messages: [...state.messages, created] };
    }

    case "complaint": {
      const clean = validateComplaintInput({
        compUserId: supplier.userId,
        subject: values.subject,
        body: values.body,
      });
      const nextId = nextIntId(state.complaints);
      const created = {
        id: nextId,
        displayRef: `CMP-${String(nextId).padStart(2, "0")}`,
        subject: clean.subject,
        body: clean.body,
        sentDate: new Date().toISOString().slice(0, 19) + "Z",
        status: "Open",
        compUserId: clean.compUserId,
      };
      return { ...state, complaints: [created, ...state.complaints] };
    }

    // The supplier confirms (or rejects) a payment an administrator recorded for one of their offers.
    case "verifyPayment": {
      if (!["Verified", "Rejected"].includes(status)) throw Error("Payment decision must be Verified or Rejected.");
      const ownOffers = new Set(state.supplierOffers.filter((o) => o.supplierId === supplier.userId).map((o) => o.id));
      const target = state.payments.find((p) => p.payRef === id && ownOffers.has(p.supplierOfferId));
      if (!target) throw Error("No payment for your offers has that reference.");
      if (target.status !== "Pending") throw Error(`This payment is already ${target.status}.`);
      const decided = { ...target, status, verificationDate: new Date().toISOString().slice(0, 19) + "Z" };
      return { ...state, payments: state.payments.map((p) => (p === target ? decided : p)) };
    }

    case "decideOffer":
    case "acceptOffer":
    case "rejectOffer":
    case "updateCompanyRequest":
    case "createCompanyRequest":
    case "createPayment":
    case "resolveComplaint":
      throw Error("This operation requires WASLA Administrator authorization.");

    default:
      throw Error("This action is unavailable for supplier accounts.");
  }
}
