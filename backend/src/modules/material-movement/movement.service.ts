import { and, eq, inArray, sql } from "drizzle-orm";
import type { Database, DbTx } from "../../config/database.js";
import { projectMaterialRequest } from "../../db/index.js";
import { ConflictError, NotFoundError } from "../../shared/errors/app-error.js";
import { lockProjectShared } from "../projects/projects.repository.js";
import { insertTransfer } from "../material-transfers/transfer-records.js";
import {
  computeCoverage,
  fromQty,
  lineKey,
  nextRequestStatus,
  planMovements,
  toQty,
  type LineCoverage,
  type Plan,
  type Qty,
  type Suggestion,
} from "./allocation.js";
import {
  loadCommittedOutbound,
  loadInboundLines,
  loadLatestSuppliers,
  loadProjectRemaining,
  loadRejectedDecisions,
  loadRequestLines,
  loadWarehouseIds,
  loadWarehouseStock,
  type Reader,
} from "./movement.queries.js";

export type { Plan, Suggestion } from "./allocation.js";

/** Takes the per-material advisory locks of the transaction, in ascending code order so two callers cannot deadlock. */
export async function lockMaterialCodes(tx: DbTx, codes: readonly string[]) {
  for (const code of [...new Set(codes)].sort()) {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('wasla:material:' || ${code}))`);
  }
}

/** `rows` minus what is committed against the same id and code, never below zero. */
function net<K extends "warehouseId" | "projectId", R extends { code: string; quantity: Qty } & Record<K, number>>(rows: readonly R[], committed: readonly R[], idKey: K): R[] {
  const taken = new Map<string, Qty>();
  for (const c of committed) taken.set(`${c[idKey]}|${c.code}`, (taken.get(`${c[idKey]}|${c.code}`) ?? 0) + c.quantity);
  return rows.map((row) => ({ ...row, quantity: Math.max(0, row.quantity - (taken.get(`${row[idKey]}|${row.code}`) ?? 0)) }));
}

interface Snapshot {
  plan: Plan;
  requestLines: Awaited<ReturnType<typeof loadRequestLines>>;
  coverage: Map<string, LineCoverage>;
}

/**
 * Reads everything the planner needs (a handful of set-based queries) and runs it in memory. The
 * queries run one after the other: the handle may be a transaction, whose connection runs one query at a time.
 */
async function loadSnapshot(db: Reader): Promise<Snapshot> {
  const requestLines = await loadRequestLines(db);
  const inbound = await loadInboundLines(db);
  const stock = await loadWarehouseStock(db);
  const outbound = await loadCommittedOutbound(db);
  const closed = await loadProjectRemaining(db, { completedOnly: true });
  const rejected = await loadRejectedDecisions(db);
  const warehouseIds = await loadWarehouseIds(db);
  const lastSupplier = await loadLatestSuppliers(db);

  const coverage = computeCoverage(requestLines, inbound);
  const demand = requestLines
    .filter((l) => (l.status === "Pending" || l.status === "Approved") && l.projectStatus === "In progress")
    .map((l) => ({
      pmrId: l.pmrId,
      projectId: l.projectId,
      code: l.code,
      open: l.requested - (coverage.get(lineKey(l.pmrId, l.code))?.covered ?? 0),
      priority: l.priority,
      neededBy: l.neededBy,
      requestedOn: l.requestedOn,
    }))
    .filter((l) => l.open > 0);

  const plan = planMovements({
    demand,
    atp: net(stock, outbound.fromWarehouses, "warehouseId"),
    surplus: net(closed, outbound.fromProjects, "projectId"),
    rejected,
    warehouseIds,
    lastSupplier,
  });
  return { plan, requestLines, coverage };
}

/** The live suggestions, shortages and surplus awaiting a decision, in thousandths. */
export async function computeSuggestions(db: Reader): Promise<Plan> {
  return (await loadSnapshot(db)).plan;
}

/** A suggestion as the API sends it (§4.1): quantities as numbers. */
function toSuggestionDto(s: Suggestion) {
  const toLines = (lines: Suggestion["lines"]) => lines.map((l) => ({ materialCode: l.materialCode, quantity: fromQty(l.quantity) }));
  return { ...s, sources: s.sources.map((source) => ({ ...source, lines: toLines(source.lines) })), lines: toLines(s.lines) };
}

/** The `GET /material-movements/suggestions` body (§4.1). */
export function toPlanDto(plan: Plan) {
  return {
    suggestions: plan.suggestions.map(toSuggestionDto),
    shortages: plan.shortages.map((s) => ({ ...s, quantity: fromQty(s.quantity) })),
    awaitingDecision: plan.awaitingDecision.map((a) => ({ ...a, quantity: fromQty(a.quantity) })),
  };
}

export interface LineProgress {
  coveredQuantity: number;
  deliveredQuantity: number;
  shortageQuantity: number;
}

/**
 * Covered, delivered and shortage quantity of every non-Rejected request line, keyed by
 * `lineKey(pmrId, code)`. A line missing from the map (a Rejected request) has none of them.
 */
export async function requestCoverage(db: Reader): Promise<Map<string, LineProgress>> {
  const { plan, requestLines, coverage } = await loadSnapshot(db);
  const shortages = new Map(plan.shortages.map((s) => [lineKey(s.pmrId, s.materialCode), s.quantity]));
  return new Map(
    requestLines.map((l) => {
      const key = lineKey(l.pmrId, l.code);
      const done = coverage.get(key);
      return [key, { coveredQuantity: fromQty(done?.covered ?? 0), deliveredQuantity: fromQty(done?.delivered ?? 0), shortageQuantity: fromQty(shortages.get(key) ?? 0) }];
    }),
  );
}

/**
 * §5 (monotonic): re-derives the status of the projects' Pending and Approved requests from what
 * reached them. Never downgrades a status and never touches a Rejected request.
 */
export async function refreshProjectRequests(tx: DbTx, projectIds: readonly number[]) {
  const ids = [...new Set(projectIds)];
  if (!ids.length) return;
  const lines = await loadRequestLines(tx, ids);
  const inbound = await loadInboundLines(tx, ids);
  const coverage = computeCoverage(lines, inbound);

  const byRequest = new Map<number, { status: (typeof lines)[number]["status"]; lines: { requested: Qty; covered: Qty; delivered: Qty }[] }>();
  for (const l of lines) {
    const entry = byRequest.get(l.pmrId) ?? { status: l.status, lines: [] };
    entry.lines.push({ requested: l.requested, ...coverage.get(lineKey(l.pmrId, l.code))! });
    byRequest.set(l.pmrId, entry);
  }
  const moves = { Fulfilled: [] as number[], Approved: [] as number[] };
  for (const [pmrId, { status, lines: requested }] of byRequest) {
    const next = nextRequestStatus(status, requested);
    if (next === "Fulfilled" || next === "Approved") moves[next].push(pmrId);
  }
  if (moves.Fulfilled.length) {
    await tx
      .update(projectMaterialRequest)
      .set({ PMRstatus: "Fulfilled" })
      .where(and(inArray(projectMaterialRequest.PMR_ID, moves.Fulfilled), inArray(projectMaterialRequest.PMRstatus, ["Pending", "Approved"])));
  }
  if (moves.Approved.length) {
    await tx
      .update(projectMaterialRequest)
      .set({ PMRstatus: "Approved" })
      .where(and(inArray(projectMaterialRequest.PMR_ID, moves.Approved), eq(projectMaterialRequest.PMRstatus, "Pending")));
  }
}

/**
 * Manual transfers (§4.3): every line must fit in what the source can still give, after the
 * transfers already committed against it. The caller holds the code locks.
 */
export async function assertSourceCanGive(tx: DbTx, source: { warehouseId: number | null; projectId: number | null }, items: readonly { materialCode: string; quantity: number }[]) {
  const codes = items.map((i) => i.materialCode);
  const outbound = await loadCommittedOutbound(tx, codes);
  let available: { code: string; quantity: Qty }[];
  if (source.projectId !== null) {
    const rows = await loadProjectRemaining(tx, { completedOnly: false, projectId: source.projectId, codes });
    available = net(rows, outbound.fromProjects, "projectId");
  } else {
    const rows = (await loadWarehouseStock(tx, codes)).filter((r) => r.warehouseId === source.warehouseId);
    available = net(rows, outbound.fromWarehouses, "warehouseId");
  }
  const have = new Map(available.map((a) => [a.code, a.quantity]));
  for (const item of items) {
    if (toQty(item.quantity) > (have.get(item.materialCode) ?? 0)) {
      throw new ConflictError(`The source does not have ${item.quantity} of ${item.materialCode} free; the rest is held by transfers already recorded.`, "INSUFFICIENT_STOCK");
    }
  }
}

export interface SuggestionDecision {
  key: string;
  decision: "Approve" | "Reject";
  lines: { materialCode: string; quantity: number }[];
  /** The sources the admin saw: one transfer is recorded per source. */
  sources: { sourceProjectId: number | null; warehouseId: number | null; lines: { materialCode: string; quantity: number }[] }[];
}

/** True when both line lists hold the same codes with the same thousandths. */
function sameLines(planned: Suggestion["lines"], seen: SuggestionDecision["lines"]) {
  if (planned.length !== seen.length) return false;
  const wanted = new Map(seen.map((l) => [l.materialCode, toQty(l.quantity)]));
  return planned.every((l) => wanted.get(l.materialCode) === l.quantity);
}

/** True when the planned sources match the ones the admin saw: same ends, same lines. */
function sameSources(planned: Suggestion["sources"], seen: SuggestionDecision["sources"]) {
  if (planned.length !== seen.length) return false;
  return planned.every((p) => seen.some((s) => s.sourceProjectId === p.sourceProjectId && s.warehouseId === p.warehouseId && sameLines(p.lines, s.lines)));
}

/**
 * §4.2: records the admin's decision on a live suggestion as ordinary transfers, Approved or
 * Rejected, with that admin on them: one per source, because a transfer holds one quantity per
 * material. One transaction: the material locks are taken, the planner is run again, and the
 * suggestion must still be there with the lines and sources the admin saw. Approving refreshes the
 * destination project's requests.
 */
export async function decideSuggestion(db: Database, adminId: number, input: SuggestionDecision) {
  return db.transaction(async (tx) => {
    await lockMaterialCodes(tx, [...input.lines, ...input.sources.flatMap((s) => s.lines)].map((l) => l.materialCode));
    const found = (await computeSuggestions(tx)).suggestions.find((s) => s.key === input.key);
    if (!found) throw new NotFoundError("This movement is no longer suggested.", "SUGGESTION_NOT_FOUND");
    if (!sameLines(found.lines, input.lines) || !sameSources(found.sources, input.sources)) {
      throw new ConflictError("This movement changed since you opened it. Reload the suggestions.", "SUGGESTION_CHANGED");
    }

    const approve = input.decision === "Approve";
    if (approve) await assertEndsStillValid(tx, found);
    const transfers = [];
    for (const source of found.sources) {
      transfers.push(
        await insertTransfer(
          tx,
          {
            adminId,
            type: source.type,
            sourceProjectId: source.sourceProjectId,
            destinationProjectId: found.destinationProjectId,
            involvedWarehouseId: source.warehouseId,
            items: source.lines.map((l) => ({ materialCode: l.materialCode, quantity: fromQty(l.quantity) })),
          },
          approve ? "Approved" : "Rejected",
        ),
      );
    }
    if (approve && found.destinationProjectId !== null) await refreshProjectRequests(tx, [found.destinationProjectId]);
    return { transfers };
  });
}

/** Approving needs a destination still In progress and every source project still Completed (a close or reopen can race the planner). */
async function assertEndsStillValid(tx: DbTx, suggestion: Suggestion) {
  if (suggestion.destinationProjectId !== null) {
    const destination = await lockProjectShared(tx, suggestion.destinationProjectId);
    if (destination.Pstatus !== "In progress") throw new ConflictError("The destination project is no longer In progress.", "TRANSFER_DESTINATION_INACTIVE");
  }
  for (const { sourceProjectId } of suggestion.sources) {
    if (sourceProjectId === null) continue;
    const source = await lockProjectShared(tx, sourceProjectId);
    if (source.Pstatus !== "Completed") throw new ConflictError("The source project is no longer closed. Reload the suggestions.", "SUGGESTION_CHANGED");
  }
}
