// Supplier offer statuses and the purchase-order steps stored in SupplierOffer.SOstatus.
// An offer an administrator Accepted is the purchase order; the supplier then moves it on:
// Submitted -> Accepted (order issued) -> Confirmed -> Shipped -> Delivered.
// Rejected (administrator) and Withdrawn (supplier, only from Submitted) end an offer.
// The backend keeps the same lists in backend/src/shared/constants/domain.ts.

/** Every status that means the offer was awarded, i.e. a purchase order exists. */
export const AWARDED_OFFER_STATUSES = Object.freeze(["Accepted", "Confirmed", "Shipped", "Delivered"]);

export const isAwardedOffer = (status) => AWARDED_OFFER_STATUSES.includes(status);

/**
 * Which whole offer a row belongs to. A supplier offer can price several materials and is shown as
 * one row per material (`SO-03/AG-010`, `SO-03/CM-042`); they all share `offerRef` (`SO-03`). An
 * administrator accepts or rejects the whole offer, so choices are keyed by this, never by a line.
 */
export const offerKeyOf = (row) => row?.offerRef ?? row?.id ?? null;

/** An offer can still be decided: Submitted (the preview says Pending) and not past its validity. */
export const isOpenOffer = (row, today) =>
  (row.status == null || row.status === "Submitted" || row.status === "Pending") && !(row.valid && row.valid < today);

/** The status a supplier may set on an order, keyed by the status it must be in now. */
export const ORDER_NEXT_STEP = Object.freeze({
  Accepted: Object.freeze({ status: "Confirmed", label: "Accept purchase order" }),
  Confirmed: Object.freeze({ status: "Shipped", label: "Mark shipped" }),
  Shipped: Object.freeze({ status: "Delivered", label: "Mark delivered" }),
});

/** The statuses a supplier may set. */
export const SUPPLIER_ORDER_STATUSES = Object.freeze(Object.values(ORDER_NEXT_STEP).map((step) => step.status));

/** The step a supplier can take on an order in this status, or null (nothing left, or not an order). */
export const nextOrderStep = (status) => ORDER_NEXT_STEP[status] ?? null;
