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
