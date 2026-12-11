// Turns the server's material movement queue (GET /material-movements/suggestions) into what the admin
// Material Transfers page renders: names instead of IDs, units on every line, and the reason in words.
import { deriveDisplayRef } from "../../services/api/mappers.js";
import { material } from "./operations.js";

export const EMPTY_MOVEMENT = Object.freeze({ suggestions: [], shortages: [], awaitingDecision: [] });

/** Error codes that mean "the queue you were looking at is out of date". */
export const STALE_SUGGESTION_CODES = ["SUGGESTION_CHANGED", "SUGGESTION_NOT_FOUND"];

const TYPE_LABELS = {
  "Warehouse to Project": "Warehouse → Project",
  "Project to Project": "Project → Project",
  "Project to Warehouse": "Project → Warehouse",
};

/** The message shown when a decision hits a queue that has moved on; the page reloads the queue too. */
export function staleSuggestionMessage(code) {
  return code === "SUGGESTION_NOT_FOUND"
    ? "This movement is no longer needed, so it was taken off the list. The queue has been refreshed."
    : "This movement changed while you were looking at it. The queue has been refreshed, so check the new quantities and decide again.";
}

/**
 * `db` only needs `projects` ({ id: "PR-01", numericId, name }), `warehouses` ({ id, name }) and `requests`
 * ({ id: "PMR-12", numericId }); both the live workspace and the preview have them.
 */
export function buildMovementView(raw, db) {
  const movement = raw ?? EMPTY_MOVEMENT;
  const projects = new Map((db.projects ?? []).map((p) => [p.numericId, p]));
  const warehouses = new Map((db.warehouses ?? []).map((w) => [w.id, w]));
  const requests = new Map((db.requests ?? []).filter((r) => r.numericId != null).map((r) => [r.numericId, r]));
  const projectRef = (id) => projects.get(id)?.id ?? deriveDisplayRef("PR", id);
  const projectLabel = (id) => {
    const project = projects.get(id);
    return project ? `${project.id} · ${project.name}` : projectRef(id);
  };
  const warehouseLabel = (id) => warehouses.get(id)?.name ?? deriveDisplayRef("WAR", id);
  const requestRef = (id) => requests.get(id)?.id ?? deriveDisplayRef("PMR", id);
  const line = (materialCode, quantity) => {
    const known = material(materialCode);
    return { code: materialCode, name: known?.name ?? materialCode, unit: known?.unit ?? "", quantity };
  };
  const refs = (ids) => ids.map(requestRef).join(", ");

  const suggestions = movement.suggestions.map((s) => {
    const fromProject = s.sourceProjectId != null;
    const toProject = s.destinationProjectId != null;
    const reason =
      s.reason.kind === "request"
        ? `Request ${refs(s.reason.pmrIds)}${s.priority ? ` · ${s.priority}` : ""}`
        : s.reason.pmrIds.length
          ? `Project ${projectRef(s.reason.projectId)} closed · serves ${refs(s.reason.pmrIds)}${s.priority ? ` · ${s.priority}` : ""}`
          : `Project ${projectRef(s.reason.projectId)} closed · no open request needs it`;
    return {
      key: s.key,
      type: s.type,
      typeLabel: TYPE_LABELS[s.type] ?? s.type,
      priority: s.priority,
      reason,
      from: fromProject ? projectLabel(s.sourceProjectId) : warehouseLabel(s.warehouseId),
      to: toProject ? projectLabel(s.destinationProjectId) : warehouseLabel(s.warehouseId),
      lines: s.lines.map((l) => line(l.materialCode, l.quantity)),
      // Sent back with the decision, so the server can tell whether it still matches what was on screen.
      seen: s.lines.map((l) => ({ materialCode: l.materialCode, quantity: l.quantity })),
    };
  });
  const shortages = movement.shortages.map((s) => ({
    key: `${s.pmrId}:${s.materialCode}`,
    request: requestRef(s.pmrId),
    project: projectLabel(s.projectId),
    ...line(s.materialCode, s.quantity),
  }));
  const awaiting = movement.awaitingDecision.map((a) => ({
    key: `${a.projectId}:${a.materialCode}`,
    project: projectLabel(a.projectId),
    reason: a.reason === "no-warehouse" ? "No warehouse exists to return it to." : "Its return to a warehouse was rejected.",
    ...line(a.materialCode, a.quantity),
  }));
  return { suggestions, shortages, awaiting };
}

/** Suggestions waiting for a decision, for the Overview's "Pending transfers" count. */
export const suggestionCount = (db) => db?.movement?.suggestions?.length ?? 0;

/** "12 t", "3.5 bags": a quantity with its unit. */
export const quantityText = (quantity, unit) => `${quantity}${unit ? ` ${unit}` : ""}`;
