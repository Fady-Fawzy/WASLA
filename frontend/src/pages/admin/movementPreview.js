// The admin preview (no server) keeps its own workspace shape (demoData.js). This adapter lets it run the
// same movement rules as the server, through the shared pure planner, so the preview's suggestions,
// decisions and request statuses behave like the real thing.
import { MovementError, computeMovement, findSuggestion, refreshRequestStatuses } from "../../services/demo/movementPlanner.js";
import { day } from "./demoData.js";
import { buildMovementView } from "./movementModel.js";

const requestNumber = (request) => request.numericId ?? (Number(String(request.id).replace(/\D/g, "")) || 0);

/** The planner's snapshot of a preview workspace. */
export function previewSnapshot(db) {
  const projectByRef = new Map(db.projects.map((p) => [p.id, p]));
  const warehouseByName = new Map((db.warehouses ?? []).map((w) => [w.name, w]));
  const projectId = (ref) => projectByRef.get(ref)?.numericId ?? null;
  const warehouseId = (name) => warehouseByName.get(name)?.id ?? null;
  return {
    projects: db.projects.map((p) => ({ id: p.numericId, status: p.status })),
    requests: db.requests.map((r) => ({
      id: requestNumber(r),
      projectId: projectId(r.project),
      status: r.status ?? "Pending",
      priority: r.priority ?? "Normal",
      date: r.date,
      neededBy: r.neededBy,
      items: (r.items ?? [{ code: r.code, qty: r.qty }]).map((i) => ({ code: i.code, quantity: i.qty })),
    })),
    warehouses: (db.warehouses ?? []).map((w) => ({ id: w.id })),
    warehouseStock: db.stocks.filter((s) => s.warehouseId != null).map((s) => ({ warehouseId: s.warehouseId, code: s.code, available: s.availableQuantity })),
    projectStock: db.stocks.filter((s) => s.projectId != null).map((s) => ({ projectId: s.projectId, code: s.code, allocated: s.allocated, consumed: s.consumed })),
    transfers: db.records
      .filter((r) => r.kind === "transfer")
      .map((r, index) => {
        const warehouse = warehouseId(r.from) ?? warehouseId(r.to);
        return {
          id: r.mtId ?? index + 1,
          type: r.transferType,
          status: r.status,
          date: r.date,
          sourceProjectId: projectId(r.from),
          destinationProjectId: projectId(r.to),
          warehouseId: warehouse,
          items: (r.items ?? [{ code: r.code, qty: r.qty }]).map((i) => ({ code: i.code, quantity: i.qty })),
        };
      }),
  };
}

/**
 * The preview workspace with what the server adds: every request line's covered, delivered and shortage
 * quantities, and the movement queue (`movement`) ready for the Material Transfers page.
 */
export function withPreviewMovement(db) {
  const { suggestions, shortages, awaitingDecision, coverage } = computeMovement(previewSnapshot(db));
  const requests = db.requests.map((r) => ({
    ...r,
    items: (r.items ?? [{ code: r.code, qty: r.qty }]).map((i) => {
      const line = coverage.get(`${requestNumber(r)}|${i.code}`);
      return { ...i, covered: line?.covered ?? 0, delivered: line?.delivered ?? 0, shortage: line?.shortage ?? 0 };
    }),
  }));
  return { ...db, requests, movement: buildMovementView({ suggestions, shortages, awaitingDecision }, { ...db, requests }) };
}

/** Re-derives the statuses of the requests of `projectIds` (§5), returning the preview's request rows. */
export function refreshPreviewRequests(db, projectIds) {
  const changes = new Map(refreshRequestStatuses(previewSnapshot(db), projectIds).map((c) => [c.id, c.status]));
  if (!changes.size) return db.requests;
  return db.requests.map((r) => (changes.has(requestNumber(r)) ? { ...r, status: changes.get(requestNumber(r)) } : r));
}

/**
 * The `decideSuggestion` command: records the suggestion as an Approved or Rejected transfer by the acting
 * admin. Approving also refreshes the destination project's requests. Throws like the server does when the
 * suggestion has gone or changed.
 */
export function decidePreviewSuggestion(db, actor, { key, decision, lines, sources }) {
  if (!["Approve", "Reject"].includes(decision)) throw Error("Choose Approve or Reject.");
  const snapshot = previewSnapshot(db);
  const suggestion = findSuggestion(computeMovement(snapshot), key, lines, sources);
  const refOf = (projectId) => db.projects.find((p) => p.numericId === projectId)?.id;
  const warehouseNameOf = (id) => db.warehouses?.find((w) => w.id === id)?.name;
  if (decision === "Approve" && suggestion.destinationProjectId != null) {
    if (db.projects.find((p) => p.numericId === suggestion.destinationProjectId)?.status !== "In progress") {
      throw new MovementError("The destination project is not In progress, so this transfer cannot go ahead.", { status: 409, code: "TRANSFER_DESTINATION_INACTIVE" });
    }
  }
  const approved = decision === "Approve";
  let mtId = Math.max(0, ...db.records.filter((r) => r.kind === "transfer").map((r) => r.mtId ?? 0), 100);
  // One transfer per source, as the server records them.
  const created = suggestion.sources.map((source) => {
    mtId += 1;
    const from = source.sourceProjectId != null ? refOf(source.sourceProjectId) : warehouseNameOf(source.warehouseId);
    const to = suggestion.destinationProjectId != null ? refOf(suggestion.destinationProjectId) : warehouseNameOf(source.warehouseId);
    const items = source.lines.map((l) => ({ code: l.materialCode, qty: l.quantity }));
    return {
      id: `MT-${mtId}`,
      kind: "transfer",
      title: `${source.type}: ${items.map((i) => i.code).join(", ")}`,
      who: `${db.projects.find((p) => p.id === from)?.name ?? from} → ${db.projects.find((p) => p.id === to)?.name ?? to}`,
      date: day(),
      priority: "Normal",
      status: approved ? "Approved" : "Rejected",
      fields: {},
      mtId,
      transferType: source.type,
      from,
      to,
      code: items[0]?.code ?? "",
      qty: items[0]?.qty ?? 0,
      items,
      reviewer: actor.name,
      history: [{ action: decision, by: actor.name, date: day(), at: Date.now() }],
    };
  });
  const next = { ...db, records: [...created.reverse(), ...db.records] };
  if (approved && suggestion.destinationProjectId != null) next.requests = refreshPreviewRequests(next, [suggestion.destinationProjectId]);
  return next;
}
