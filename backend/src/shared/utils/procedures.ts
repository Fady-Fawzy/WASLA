import type { SQL } from "drizzle-orm";
import type { Database, DbTx } from "../../config/database.js";
import { ConflictError, NotFoundError } from "../errors/app-error.js";

/** A refusal raised by a stored procedure: the message for the user, and the API error code in `detail`. */
function toAppError(error: unknown) {
  // Drizzle wraps the driver's error and keeps the original as `cause`.
  const raised = (error instanceof Error && error.cause ? error.cause : error) as { code?: string; message?: string; detail?: string };
  if (raised?.code === "WA404") return new NotFoundError(raised.message, raised.detail);
  if (raised?.code === "WA409") return new ConflictError(raised.message ?? "This action is not allowed now.", raised.detail);
  return error;
}

/**
 * Runs a `CALL dbo.sp_…(…)` statement from database/stored-procedures.sql and returns the row of its
 * INOUT parameters. A refusal (SQLSTATE WA404 or WA409) becomes the matching HTTP error.
 */
export async function callProcedure<T extends Record<string, unknown> = Record<string, never>>(db: Pick<Database | DbTx, "execute">, statement: SQL): Promise<T> {
  try {
    const result = await db.execute<T>(statement);
    return (result.rows[0] ?? {}) as T;
  } catch (error) {
    throw toAppError(error);
  }
}
