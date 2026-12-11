import { z } from "zod";
import type { AuthState } from "../../middleware/authenticate.js";
import { ValidationError } from "../errors/app-error.js";

// Zod fields shared by request bodies, plus the rule for actor IDs the frontend still sends.

/** A positive INT identifier in a body or path. */
export const positiveId = z.coerce.number().int().min(1).max(2_147_483_647);

/** Required, trimmed text of at most `max` characters. */
export const requiredText = (label: string, max: number) =>
  z.string().trim().min(1, `${label} is required.`).max(max, `${label} must be at most ${max} characters.`);

/** A real calendar date as YYYY-MM-DD (DATE columns). */
export const isoDate = z.iso.date("Use a valid date in YYYY-MM-DD format.");

/** NUMERIC(18,2) amount that must be 0 or greater, sent as a JSON number (BD-13 still open). */
export const nonNegativeMoney = z
  .number()
  .finite()
  .min(0, "Must be 0 or greater.")
  .max(9_999_999_999_999_999.99, "Is too large.");

/**
 * The frontend validators still send who is acting (`senderId`, `adminId`). The server takes the
 * actor from the session only; a different value is refused rather than silently ignored.
 */
export const actorId = positiveId.optional();

export function assertActorIsSession(value: number | undefined, auth: AuthState, field: string): void {
  if (value !== undefined && value !== auth.userId) {
    throw new ValidationError({ [field]: ["Must be your own account; the server takes it from your session."] });
  }
}

/** NUMERIC(18,3) quantity: more than zero, at most three decimals. */
export const positiveQuantity = z
  .number({ error: "Quantity must be a number." })
  .finite()
  .gt(0, "Must be more than 0.")
  .max(999_999_999_999_999, "Is too large.")
  .refine((v) => Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-6, "Use at most 3 decimal places.");

/** NUMERIC(18,2) unit price: 0 or more, at most two decimals. */
export const unitPrice = nonNegativeMoney.refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "Use at most 2 decimal places.");
