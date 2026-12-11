// What an engineer sees for each material on a request: how far the system has got with it. The server
// derives covered, delivered and shortage quantities from the transfers recorded for the project, so an
// engineer needs no access to the transfers themselves.

/**
 * The status of one request line.
 * - delivered at least what was requested: Delivered
 * - covered by approved movements (on their way): In transit
 * - some of it cannot be sourced right now: Shortage
 * - otherwise: Awaiting approval
 * A line of a request an administrator rejected reads Rejected.
 */
export function requestLineStatus(line, requestStatus = null) {
  if (requestStatus === "Rejected") return "Rejected";
  const requested = Number(line.quantity ?? 0);
  if (Number(line.deliveredQuantity ?? 0) >= requested) return "Delivered";
  if (Number(line.coveredQuantity ?? 0) >= requested) return "In transit";
  if (Number(line.shortageQuantity ?? 0) > 0) return "Shortage";
  return "Awaiting approval";
}
