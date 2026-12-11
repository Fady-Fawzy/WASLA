// Pure rules of the automatic material movement (IMPLEMENTATION-CONTRACT §2, §3, §5): no database,
// no clock. Every quantity here is an integer count of thousandths, which matches NUMERIC(18,3)
// exactly; the service converts at the API edge.

/** Integer thousandths of a unit. */
export type Qty = number;

export const PRIORITY_RANK = { Urgent: 0, High: 1, Normal: 2, Low: 3 } as const;
export type Priority = keyof typeof PRIORITY_RANK;

export type MovementType = "Warehouse to Project" | "Project to Project" | "Project to Warehouse";

/** A NUMERIC string or number as integer thousandths. */
export const toQty = (value: string | number): Qty => Math.round(Number(value) * 1000);

/** Integer thousandths as the number sent on the wire (at most 3 decimals). */
export const fromQty = (qty: Qty): number => qty / 1000;

/** Three-way compare for strings and numbers (plain code-point order, never locale dependent). */
const compare = (a: string | number, b: string | number) => (a < b ? -1 : a > b ? 1 : 0);

// ---- Demand -----------------------------------------------------------------------------------

export interface DemandLine {
  pmrId: number;
  projectId: number;
  code: string;
  /** Open demand: requested − covered, more than zero. */
  open: Qty;
  priority: Priority;
  /** YYYY-MM-DD */
  neededBy: string;
  /** YYYY-MM-DD (PMRdate) */
  requestedOn: string;
}

/** §3.1: priority, then needed-by date, then request date, then request ID, then material code. */
export function compareDemand(a: DemandLine, b: DemandLine): number {
  return (
    PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
    compare(a.neededBy, b.neededBy) ||
    compare(a.requestedOn, b.requestedOn) ||
    a.pmrId - b.pmrId ||
    compare(a.code, b.code)
  );
}

// ---- Warehouse picking ------------------------------------------------------------------------

export interface WarehousePick {
  warehouseId: number;
  quantity: Qty;
}

/**
 * §3.2 step 2: one warehouse that covers the whole need is preferred (highest ATP, ties to the
 * lowest ID); otherwise the need is split from the highest ATP down. Whatever is left is the shortage.
 */
export function pickWarehouses(need: Qty, candidates: readonly { warehouseId: number; atp: Qty }[]): { picks: WarehousePick[]; shortage: Qty } {
  const ranked = candidates.filter((c) => c.atp > 0).sort((a, b) => b.atp - a.atp || a.warehouseId - b.warehouseId);
  const picks: WarehousePick[] = [];
  let remaining = need;
  for (const candidate of ranked) {
    if (remaining <= 0) break;
    const quantity = Math.min(remaining, candidate.atp);
    picks.push({ warehouseId: candidate.warehouseId, quantity });
    remaining -= quantity;
  }
  return { picks, shortage: Math.max(0, remaining) };
}

// ---- The planner ------------------------------------------------------------------------------

export interface PlanInput {
  /** Open-demand lines (open > 0); the planner orders them itself. */
  demand: readonly DemandLine[];
  /** ATP per warehouse and code. */
  atp: readonly { warehouseId: number; code: string; quantity: Qty }[];
  /** Surplus of closed projects per project and code. */
  surplus: readonly { projectId: number; code: string; quantity: Qty }[];
  /** Rejected transfers, as §3.4 reads them. */
  rejected: RejectedDecisions;
  /** Every warehouse ID (the lowest is the fallback return warehouse). */
  warehouseIds: readonly number[];
  /** The warehouse of the latest Completed Warehouse to Project transfer per project and code. */
  lastSupplier: readonly { projectId: number; code: string; warehouseId: number }[];
}

export interface RejectedDecisions {
  warehouseToProject: readonly { warehouseId: number; projectId: number; code: string; /** YYYY-MM-DD */ date: string }[];
  projectToProject: readonly { sourceProjectId: number; destinationProjectId: number; code: string }[];
  projectToWarehouse: readonly { sourceProjectId: number; code: string }[];
}

export interface SuggestionReason {
  kind: "request" | "closing";
  /** Present for closing suggestions. */
  projectId?: number;
  pmrIds: number[];
}

export interface Suggestion {
  key: string;
  type: MovementType;
  sourceProjectId: number | null;
  destinationProjectId: number | null;
  warehouseId: number | null;
  lines: { materialCode: string; quantity: Qty }[];
  reason: SuggestionReason;
  priority: Priority | null;
}

export interface Shortage {
  pmrId: number;
  projectId: number;
  materialCode: string;
  quantity: Qty;
}

export interface AwaitingDecision {
  projectId: number;
  materialCode: string;
  quantity: Qty;
  reason: "rejected" | "no-warehouse";
}

export interface Plan {
  suggestions: Suggestion[];
  shortages: Shortage[];
  awaitingDecision: AwaitingDecision[];
}

/** One unit of material moved, before allocations are grouped into suggestions. */
interface Allocation {
  type: MovementType;
  sourceProjectId: number | null;
  destinationProjectId: number | null;
  warehouseId: number | null;
  code: string;
  quantity: Qty;
  pmrId: number | null;
  priority: Priority | null;
}

type Pool = Map<string, Map<number, Qty>>;

/** `code → id → quantity`, summing repeated entries and dropping non-positive ones. */
function buildPool(entries: readonly { id: number; code: string; quantity: Qty }[]): Pool {
  const pool: Pool = new Map();
  for (const { id, code, quantity } of entries) {
    const byId = pool.get(code) ?? new Map<number, Qty>();
    byId.set(id, (byId.get(id) ?? 0) + quantity);
    pool.set(code, byId);
  }
  return pool;
}

const positiveEntries = (byId: Map<number, Qty> | undefined) => [...(byId ?? [])].filter(([, quantity]) => quantity > 0);

/**
 * The whole §3.2 and §3.3 algorithm. Demand is served in priority order from closed-project surplus,
 * then from warehouses; what no one can serve is a shortage; surplus nobody took returns to a
 * warehouse. Deterministic: the same input always gives the same output.
 */
export function planMovements(input: PlanInput): Plan {
  const surplus = buildPool(input.surplus.map((s) => ({ id: s.projectId, code: s.code, quantity: s.quantity })));
  const atp = buildPool(input.atp.map((s) => ({ id: s.warehouseId, code: s.code, quantity: s.quantity })));
  const rejectedPP = new Set(input.rejected.projectToProject.map((r) => `${r.sourceProjectId}|${r.destinationProjectId}|${r.code}`));
  const rejectedPW = new Set(input.rejected.projectToWarehouse.map((r) => `${r.sourceProjectId}|${r.code}`));
  const latestRejectedWP = new Map<string, string>();
  for (const r of input.rejected.warehouseToProject) {
    const key = `${r.warehouseId}|${r.projectId}|${r.code}`;
    const known = latestRejectedWP.get(key);
    if (known === undefined || r.date > known) latestRejectedWP.set(key, r.date);
  }

  const allocations: Allocation[] = [];
  const shortages: Shortage[] = [];

  for (const line of [...input.demand].filter((d) => d.open > 0).sort(compareDemand)) {
    const base = { code: line.code, pmrId: line.pmrId, priority: line.priority };
    let remaining = line.open;

    const surplusPool = surplus.get(line.code);
    const sources = positiveEntries(surplusPool)
      .filter(([projectId]) => projectId !== line.projectId && !rejectedPP.has(`${projectId}|${line.projectId}|${line.code}`))
      .sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    for (const [projectId, available] of sources) {
      if (remaining <= 0) break;
      const quantity = Math.min(remaining, available);
      allocations.push({ ...base, type: "Project to Project", sourceProjectId: projectId, destinationProjectId: line.projectId, warehouseId: null, quantity });
      surplusPool!.set(projectId, available - quantity);
      remaining -= quantity;
    }

    if (remaining > 0) {
      const atpPool = atp.get(line.code);
      const candidates = positiveEntries(atpPool)
        .filter(([warehouseId]) => {
          const rejectedOn = latestRejectedWP.get(`${warehouseId}|${line.projectId}|${line.code}`);
          return rejectedOn === undefined || rejectedOn < line.requestedOn;
        })
        .map(([warehouseId, quantity]) => ({ warehouseId, atp: quantity }));
      const { picks, shortage } = pickWarehouses(remaining, candidates);
      for (const pick of picks) {
        allocations.push({ ...base, type: "Warehouse to Project", sourceProjectId: null, destinationProjectId: line.projectId, warehouseId: pick.warehouseId, quantity: pick.quantity });
        atpPool!.set(pick.warehouseId, atpPool!.get(pick.warehouseId)! - pick.quantity);
      }
      remaining = shortage;
    }
    if (remaining > 0) shortages.push({ pmrId: line.pmrId, projectId: line.projectId, materialCode: line.code, quantity: remaining });
  }

  const { returns, awaitingDecision } = planSurplusReturn(surplus, rejectedPW, input);
  allocations.push(...returns);
  return { suggestions: groupSuggestions(allocations), shortages, awaitingDecision };
}

/** §3.3: surplus left after serving demand returns to a warehouse, or waits for a decision. */
function planSurplusReturn(surplus: Pool, rejectedPW: Set<string>, input: PlanInput) {
  const lastSupplier = new Map(input.lastSupplier.map((s) => [`${s.projectId}|${s.code}`, s.warehouseId]));
  const fallback = input.warehouseIds.length ? Math.min(...input.warehouseIds) : null;
  const leftovers = [...surplus]
    .flatMap(([code, byProject]) => positiveEntries(byProject).map(([projectId, quantity]) => ({ projectId, code, quantity })))
    .sort((a, b) => a.projectId - b.projectId || compare(a.code, b.code));

  const returns: Allocation[] = [];
  const awaitingDecision: AwaitingDecision[] = [];
  for (const { projectId, code, quantity } of leftovers) {
    if (rejectedPW.has(`${projectId}|${code}`)) {
      awaitingDecision.push({ projectId, materialCode: code, quantity, reason: "rejected" });
      continue;
    }
    const warehouseId = lastSupplier.get(`${projectId}|${code}`) ?? fallback;
    if (warehouseId === null) {
      awaitingDecision.push({ projectId, materialCode: code, quantity, reason: "no-warehouse" });
      continue;
    }
    returns.push({ type: "Project to Warehouse", sourceProjectId: projectId, destinationProjectId: null, warehouseId, code, quantity, pmrId: null, priority: null });
  }
  return { returns, awaitingDecision };
}

/** §3.5 key of an allocation: one suggestion per key. */
function keyOf(a: Allocation): string {
  switch (a.type) {
    case "Warehouse to Project":
      return `WP:w${a.warehouseId}:p${a.destinationProjectId}:pmr${a.pmrId}`;
    case "Project to Project":
      return `PP:p${a.sourceProjectId}:p${a.destinationProjectId}`;
    case "Project to Warehouse":
      return `PW:p${a.sourceProjectId}:w${a.warehouseId}`;
  }
}

/** The more urgent of two priorities (`null` means none). */
const higher = (a: Priority | null, b: Priority | null): Priority | null => (a === null ? b : b === null || PRIORITY_RANK[a] <= PRIORITY_RANK[b] ? a : b);

/** Suggestions sort by priority (none last), then key. */
const rankOf = (priority: Priority | null) => (priority === null ? Number.MAX_SAFE_INTEGER : PRIORITY_RANK[priority]);

/** §3.5: allocations of one key become one suggestion; same-code quantities add up. */
function groupSuggestions(allocations: readonly Allocation[]): Suggestion[] {
  const groups = new Map<string, { suggestion: Suggestion; quantities: Map<string, Qty>; pmrIds: Set<number> }>();
  for (const a of allocations) {
    const key = keyOf(a);
    let group = groups.get(key);
    if (!group) {
      const closing = a.type !== "Warehouse to Project";
      group = {
        suggestion: {
          key,
          type: a.type,
          sourceProjectId: a.sourceProjectId,
          destinationProjectId: a.destinationProjectId,
          warehouseId: a.warehouseId,
          lines: [],
          reason: closing ? { kind: "closing", projectId: a.sourceProjectId!, pmrIds: [] } : { kind: "request", pmrIds: [] },
          priority: null,
        },
        quantities: new Map(),
        pmrIds: new Set(),
      };
      groups.set(key, group);
    }
    group.quantities.set(a.code, (group.quantities.get(a.code) ?? 0) + a.quantity);
    if (a.pmrId !== null) group.pmrIds.add(a.pmrId);
    group.suggestion.priority = higher(group.suggestion.priority, a.priority);
  }

  return [...groups.values()]
    .map(({ suggestion, quantities, pmrIds }) => ({
      ...suggestion,
      lines: [...quantities].map(([materialCode, quantity]) => ({ materialCode, quantity })).sort((a, b) => compare(a.materialCode, b.materialCode)),
      // A Project to Warehouse suggestion serves no request, so its list stays empty.
      reason: { ...suggestion.reason, pmrIds: suggestion.type === "Project to Warehouse" ? [] : [...pmrIds].sort((a, b) => a - b) },
    }))
    .sort((a, b) => rankOf(a.priority) - rankOf(b.priority) || compare(a.key, b.key));
}

// ---- Coverage (FIFO) --------------------------------------------------------------------------

/**
 * §2 FIFO: pours `inbound` into `lines` in the order given, each taking at most what it requested.
 * Returns how much each request (by ID) received.
 */
export function fifoCoverage(lines: readonly { pmrId: number; requested: Qty }[], inbound: Qty): Map<number, Qty> {
  const covered = new Map<number, Qty>();
  let left = Math.max(0, inbound);
  for (const line of lines) {
    const taken = Math.min(left, line.requested);
    covered.set(line.pmrId, taken);
    left -= taken;
  }
  return covered;
}

export interface RequestLine {
  pmrId: number;
  projectId: number;
  code: string;
  requested: Qty;
  /** YYYY-MM-DD */
  requestedOn: string;
}

export interface InboundLine {
  projectId: number;
  code: string;
  quantity: Qty;
  /** MTdate as YYYY-MM-DD */
  date: string;
  /** Approved counts as covered; Completed counts as covered and delivered. */
  status: "Approved" | "Completed";
}

export interface LineCoverage {
  covered: Qty;
  delivered: Qty;
}

/** Map key of a request line. */
export const lineKey = (pmrId: number, code: string) => `${pmrId}|${code}`;

/**
 * Covered and delivered quantity of every non-Rejected request line. Per project and code the lines
 * are ordered by (request date, request ID); only inbound dated on or after the earliest of them
 * counts (§2).
 */
export function computeCoverage(lines: readonly RequestLine[], inbound: readonly InboundLine[]): Map<string, LineCoverage> {
  const linesByTarget = new Map<string, RequestLine[]>();
  for (const line of lines) {
    const target = `${line.projectId}|${line.code}`;
    linesByTarget.set(target, [...(linesByTarget.get(target) ?? []), line]);
  }

  const result = new Map<string, LineCoverage>();
  for (const [target, group] of linesByTarget) {
    group.sort((a, b) => compare(a.requestedOn, b.requestedOn) || a.pmrId - b.pmrId);
    const earliest = group[0]!.requestedOn;
    const counted = inbound.filter((i) => `${i.projectId}|${i.code}` === target && i.date >= earliest);
    const coveredTotal = counted.reduce((sum, i) => sum + i.quantity, 0);
    const deliveredTotal = counted.filter((i) => i.status === "Completed").reduce((sum, i) => sum + i.quantity, 0);
    const ordered = group.map((l) => ({ pmrId: l.pmrId, requested: l.requested }));
    const covered = fifoCoverage(ordered, coveredTotal);
    const delivered = fifoCoverage(ordered, deliveredTotal);
    for (const line of group) {
      result.set(lineKey(line.pmrId, line.code), { covered: covered.get(line.pmrId) ?? 0, delivered: delivered.get(line.pmrId) ?? 0 });
    }
  }
  return result;
}

// ---- Status refresh ---------------------------------------------------------------------------

export type RequestStatus = "Pending" | "Approved" | "Rejected" | "Fulfilled";

/**
 * §5 (monotonic): the status a request moves to, or null to leave it. Fulfilled when every line is
 * delivered; Approved when still Pending and every line is covered; never a downgrade, never Rejected.
 */
export function nextRequestStatus(status: RequestStatus, lines: readonly { requested: Qty; covered: Qty; delivered: Qty }[]): RequestStatus | null {
  if (status !== "Pending" && status !== "Approved") return null;
  if (lines.length && lines.every((l) => l.delivered >= l.requested)) return "Fulfilled";
  if (status === "Pending" && lines.length && lines.every((l) => l.covered >= l.requested)) return "Approved";
  return null;
}
