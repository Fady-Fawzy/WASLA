// Pure rules of the automatic material movement (IMPLEMENTATION-CONTRACT §2, §3, §5): no database,
// no clock. Every quantity here is an integer count of thousandths, which matches NUMERIC(18,3)
// exactly; the service converts at the API edge.

/** Integer thousandths of a unit. */
export type Qty = number;

export const PRIORITY_RANK = { Urgent: 0, High: 1, Normal: 2, Low: 3 } as const;
export type Priority = keyof typeof PRIORITY_RANK;

export type MovementType = "Warehouse to Project" | "Project to Project" | "Project to Warehouse";

/** A suggestion that draws on more than one source (surplus of a closed project and/or warehouses). */
export type SuggestionType = MovementType | "Combined to Project";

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

/** One place a suggestion takes material from, and how much of each code. */
export interface SuggestionSource {
  type: "Project to Project" | "Warehouse to Project" | "Project to Warehouse";
  sourceProjectId: number | null;
  warehouseId: number | null;
  lines: { materialCode: string; quantity: Qty }[];
}

export interface Suggestion {
  key: string;
  type: SuggestionType;
  /** Filled only when there is exactly one source. */
  sourceProjectId: number | null;
  destinationProjectId: number | null;
  /** Filled only when there is exactly one source. */
  warehouseId: number | null;
  /** Projects first (by ID), then warehouses (by ID). */
  sources: SuggestionSource[];
  /** Per-code totals across every source. */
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
 * The whole §3.2 and §3.3 algorithm. Closed-project surplus is offered to every eligible request
 * (not reserved); warehouses are then allocated exclusively in priority order; what no one can
 * serve is a shortage; surplus no open request could use returns to a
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

  const lines = [...input.demand].filter((d) => d.open > 0).sort(compareDemand);
  const remaining = new Map(lines.map((l) => [l, l.open]));
  const allocate = (line: DemandLine, a: Pick<Allocation, "type" | "sourceProjectId" | "warehouseId" | "quantity">) =>
    allocations.push({ ...a, code: line.code, pmrId: line.pmrId, priority: line.priority, destinationProjectId: line.projectId });

  // Pass 1: closed-project surplus is offered to every eligible request. The pool is not reduced
  // between requests: whichever card is approved first commits the surplus, and the planner then
  // recomputes the others live.
  for (const line of lines) {
    const sources = positiveEntries(surplus.get(line.code))
      .filter(([projectId]) => projectId !== line.projectId && !rejectedPP.has(`${projectId}|${line.projectId}|${line.code}`))
      .sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    for (const [projectId, available] of sources) {
      const left = remaining.get(line)!;
      if (left <= 0) break;
      const quantity = Math.min(left, available);
      allocate(line, { type: "Project to Project", sourceProjectId: projectId, warehouseId: null, quantity });
      remaining.set(line, left - quantity);
    }
  }

  // Pass 2: warehouses fill what is still open, in the plain demand order.
  for (const line of lines) {
    let left = remaining.get(line)!;
    if (left > 0) {
      const atpPool = atp.get(line.code);
      const candidates = positiveEntries(atpPool)
        .filter(([warehouseId]) => {
          const rejectedOn = latestRejectedWP.get(`${warehouseId}|${line.projectId}|${line.code}`);
          return rejectedOn === undefined || rejectedOn < line.requestedOn;
        })
        .map(([warehouseId, quantity]) => ({ warehouseId, atp: quantity }));
      const { picks, shortage } = pickWarehouses(left, candidates);
      for (const pick of picks) {
        allocate(line, { type: "Warehouse to Project", sourceProjectId: null, warehouseId: pick.warehouseId, quantity: pick.quantity });
        atpPool!.set(pick.warehouseId, atpPool!.get(pick.warehouseId)! - pick.quantity);
      }
      left = shortage;
    }
    if (left > 0) shortages.push({ pmrId: line.pmrId, projectId: line.projectId, materialCode: line.code, quantity: left });
  }

  const { returns, awaitingDecision } = planSurplusReturn(surplus, rejectedPW, rejectedPP, lines, input);
  allocations.push(...returns);
  return { suggestions: groupSuggestions(allocations), shortages, awaitingDecision };
}

/** §3.3: surplus left after serving demand returns to a warehouse, or waits for a decision. */
function planSurplusReturn(surplus: Pool, rejectedPW: Set<string>, rejectedPP: Set<string>, lines: readonly DemandLine[], input: PlanInput) {
  const lastSupplier = new Map(input.lastSupplier.map((s) => [`${s.projectId}|${s.code}`, s.warehouseId]));
  const fallback = input.warehouseIds.length ? Math.min(...input.warehouseIds) : null;
  // Surplus is offered to every eligible request, so only the part no open request could use returns.
  const usable = (projectId: number, code: string) =>
    lines.filter((l) => l.code === code && l.projectId !== projectId && !rejectedPP.has(`${projectId}|${l.projectId}|${code}`)).reduce((sum, l) => sum + l.open, 0);
  const leftovers = [...surplus]
    .flatMap(([code, byProject]) => positiveEntries(byProject).map(([projectId, quantity]) => ({ projectId, code, quantity: quantity - Math.min(quantity, usable(projectId, code)) })))
    .filter((l) => l.quantity > 0)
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

/** §3.5 key of an allocation: a request's sources share one suggestion, a return has its own. */
function keyOf(a: Allocation): string {
  return a.type === "Project to Warehouse" ? `PW:p${a.sourceProjectId}:w${a.warehouseId}` : `RQ:pmr${a.pmrId}`;
}

/** The more urgent of two priorities (`null` means none). */
const higher = (a: Priority | null, b: Priority | null): Priority | null => (a === null ? b : b === null || PRIORITY_RANK[a] <= PRIORITY_RANK[b] ? a : b);

/** Suggestions sort by priority (none last), then key. */
const rankOf = (priority: Priority | null) => (priority === null ? Number.MAX_SAFE_INTEGER : PRIORITY_RANK[priority]);

const sortedLines = (quantities: Map<string, Qty>) =>
  [...quantities].map(([materialCode, quantity]) => ({ materialCode, quantity })).sort((a, b) => compare(a.materialCode, b.materialCode));

/** §3.5: allocations of one key become one suggestion; same-code quantities add up per source and in total. */
function groupSuggestions(allocations: readonly Allocation[]): Suggestion[] {
  interface Group {
    first: Allocation;
    priority: Priority | null;
    totals: Map<string, Qty>;
    sources: Map<string, { type: SuggestionSource["type"]; sourceProjectId: number | null; warehouseId: number | null; quantities: Map<string, Qty> }>;
  }
  const groups = new Map<string, Group>();
  for (const a of allocations) {
    const key = keyOf(a);
    const group = groups.get(key) ?? { first: a, priority: null, totals: new Map(), sources: new Map() };
    groups.set(key, group);
    group.priority = higher(group.priority, a.priority);
    group.totals.set(a.code, (group.totals.get(a.code) ?? 0) + a.quantity);
    const sourceKey = `${a.sourceProjectId ?? ""}|${a.warehouseId ?? ""}`;
    const source = group.sources.get(sourceKey) ?? { type: a.type, sourceProjectId: a.sourceProjectId, warehouseId: a.warehouseId, quantities: new Map() };
    source.quantities.set(a.code, (source.quantities.get(a.code) ?? 0) + a.quantity);
    group.sources.set(sourceKey, source);
  }

  return [...groups].map(([key, group]): Suggestion => {
    // Projects first (by ID), then warehouses (by ID).
    const sources: SuggestionSource[] = [...group.sources.values()]
      .sort((a, b) => Number(a.sourceProjectId === null) - Number(b.sourceProjectId === null) || (a.sourceProjectId ?? 0) - (b.sourceProjectId ?? 0) || (a.warehouseId ?? 0) - (b.warehouseId ?? 0))
      .map(({ type, sourceProjectId, warehouseId, quantities }) => ({ type, sourceProjectId, warehouseId, lines: sortedLines(quantities) }));
    const single = sources.length === 1 ? sources[0]! : null;
    const returning = group.first.type === "Project to Warehouse";
    return {
      key,
      type: single ? single.type : "Combined to Project",
      sourceProjectId: single?.sourceProjectId ?? null,
      destinationProjectId: group.first.destinationProjectId,
      warehouseId: single?.warehouseId ?? null,
      sources,
      lines: sortedLines(group.totals),
      // A Project to Warehouse suggestion serves no request, so its list stays empty.
      reason: returning ? { kind: "closing", projectId: group.first.sourceProjectId!, pmrIds: [] } : { kind: "request", pmrIds: [group.first.pmrId!] },
      priority: group.priority,
    };
  }).sort((a, b) => rankOf(a.priority) - rankOf(b.priority) || compare(a.key, b.key));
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
