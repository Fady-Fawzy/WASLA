/**
 * Approved account status values from schema.txt and the owner decision register.
 */
export const ACCOUNT_STATUSES = ["Active", "Inactive", "Pending"] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

/**
 * Approved disjoint user subtype roles modeled in schema.txt.
 */
export const USER_ROLES = [
  "Administrator",
  "Client",
  "Engineer",
  "Supplier",
  "Worker",
] as const;
export type UserRole = (typeof USER_ROLES)[number];

/**
 * Project statuses that enforce strictly read-only operational behavior.
 */
export const READ_ONLY_PROJECT_STATUSES = ["On hold", "Completed"] as const;
export type ReadOnlyProjectStatus = (typeof READ_ONLY_PROJECT_STATUSES)[number];

/** Site inspection statuses that are not finished: booked, not yet done, or being carried out. */
export const UNFINISHED_INSPECTION_STATUSES = ["Requested", "Scheduled", "In progress"] as const;

/**
 * Supplier offer statuses (SupplierOffer.SOstatus). An offer an administrator has Accepted is the
 * purchase order, and the supplier then moves it forward: Submitted -> Accepted (order issued) ->
 * Confirmed (the supplier accepts the order) -> Shipped -> Delivered. Rejected (administrator) and
 * Withdrawn (supplier, only from Submitted) end an offer.
 */
export const OFFER_STATUSES = ["Submitted", "Accepted", "Confirmed", "Shipped", "Delivered", "Rejected", "Withdrawn"] as const;
export type OfferStatus = (typeof OFFER_STATUSES)[number];

/**
 * The statuses of an offer that has been awarded (a purchase order exists): everywhere "Accepted"
 * once meant awarded, all four count. The frontend keeps the same list in supplierOffersModel.js.
 */
export const AWARDED_OFFER_STATUSES = ["Accepted", "Confirmed", "Shipped", "Delivered"] as const;
export type AwardedOfferStatus = (typeof AWARDED_OFFER_STATUSES)[number];

/** The statuses a supplier sets on a purchase order, each reachable from exactly one earlier status. */
export const ORDER_STATUS_STEPS = {
  Confirmed: "Accepted",
  Shipped: "Confirmed",
  Delivered: "Shipped",
} as const satisfies Partial<Record<OfferStatus, OfferStatus>>;
export type OrderStatusStep = keyof typeof ORDER_STATUS_STEPS;
