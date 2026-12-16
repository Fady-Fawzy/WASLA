// A pure JavaScript port of the automatic material movement rules the server runs (contract §2, §3 and
// §5). The demo store and the admin preview use it, so a demo behaves like the real API. It touches no
// store and no clock: everything it needs comes in as a plain snapshot.
//
// Quantities are compared in integer thousandths (Math.round(x * 1000)) and returned as thousandths / 1000.

export const PRIORITY_RANK = { Urgent: 0, High: 1, Normal: 2, Low: 3 };
const COMMITTED = new Set(["Pending", "Approved"]);
const TYPE_WP = "Warehouse to Project";
const TYPE_PP = "Project to Project";
const TYPE_PW = "Project to Warehouse";

export const toThousandths = (value) => Math.round(Number(value) * 1000);
export const fromThousandths = (value) => value / 1000;

/** An error the way the API reports one: `status` and `code` ("SUGGESTION_CHANGED", ...). */
export class MovementError extends Error {
  constructor(message, { status, code }) {
    super(message);
    this.name = "MovementError";
    this.status = status;
    this.code = code;
  }
}

const rankOf = (priority) => PRIORITY_RANK[priority] ?? PRIORITY_RANK.Normal;
const compareText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const dayOf = (value) => String(value ?? "").slice(0, 10);

/** §3.1: priority, needed-by date, request date, request id, material code. */
export function compareDemand(a, b) {
  return (
    rankOf(a.priority) - rankOf(b.priority) ||
    compareText(a.neededBy, b.neededBy) ||
    compareText(a.requestedOn, b.requestedOn) ||
    a.pmrId - b.pmrId ||
    compareText(a.code, b.code)
  );
}

/**
 * §3.2 step 2: a single warehouse that covers the whole need (highest ATP, then lowest id), else a split
 * from the highest ATP down. `atp` rows are `{ warehouseId, atp }` in thousandths, all above zero.
 */
export function pickWarehouses(need, atp) {
  const ordered = [...atp].sort((a, b) => b.atp - a.atp || a.warehouseId - b.warehouseId);
  if (need <= 0 || !ordered.length) return { picks: [], shortage: Math.max(need, 0) };
  const whole = ordered.find((row) => row.atp >= need);
  if (whole) return { picks: [{ warehouseId: whole.warehouseId, quantity: need }], shortage: 0 };
  const picks = [];
  let remaining = need;
  for (const row of ordered) {
    if (remaining <= 0) break;
    const quantity = Math.min(remaining, row.atp);
    picks.push({ warehouseId: row.warehouseId, quantity });
    remaining -= quantity;
  }
  return { picks, shortage: remaining };
}

/**
 * §2: pours `inbound` into the lines in the order given, each taking at most its requested quantity.
 * Returns a Map of request id to the quantity that line has taken.
 */
export function fifoCoverage(lines, inbound) {
  const covered = new Map();
  let left = Math.max(inbound, 0);
  for (const line of lines) {
    const take = Math.min(left, line.requested);
    covered.set(line.pmrId, take);
    left -= take;
  }
  return covered;
}

const pairKey = (a, b) => `${a}|${b}`;

/**
 * §3.2 to §3.5 on prepared inputs (the pure part of the planner).
 *
 * input: {
 *   demand:    [{ pmrId, projectId, code, open, priority, neededBy, requestedOn }]  open > 0, thousandths
 *   atp:       [{ warehouseId, code, atp }]                                         thousandths
 *   surplus:   [{ projectId, code, surplus }]                                       thousandths
 *   rejected:  { wp: [{ warehouseId, projectId, code, date }], pp: [{ sourceProjectId, projectId, code }],
 *                pw: [{ sourceProjectId, code }] }
 *   warehouseIds: [ids]                       every warehouse
 *   returnWarehouse: (projectId, code) => id | null   the warehouse that last supplied the code, if any
 * }
 */
export function planMovements(input) {
  const rejected = input.rejected ?? { wp: [], pp: [], pw: [] };
  const rejectedWp = (rejected.wp ?? []).map((r) => ({ ...r, date: dayOf(r.date) }));
  const rejectedPp = new Set((rejected.pp ?? []).map((r) => `${r.sourceProjectId}|${r.projectId}|${r.code}`));
  const rejectedPw = new Set((rejected.pw ?? []).map((r) => pairKey(r.sourceProjectId, r.code)));

  const surplusPool = new Map(input.surplus.filter((s) => s.surplus > 0).map((s) => [pairKey(s.projectId, s.code), s.surplus]));
  const atpPool = new Map(input.atp.filter((a) => a.atp > 0).map((a) => [pairKey(a.warehouseId, a.code), a.atp]));

  // Allocations, before grouping: one row per (source, destination, code, request).
  const allocations = [];
  const shortages = [];

  const lines = [...input.demand].filter((line) => line.open > 0).sort(compareDemand);
  const remaining = new Map(lines.map((line) => [line, line.open]));

  // Pass 1: closed-project surplus is offered to every eligible request. The pool is not reduced between
  // requests: whichever card is approved first commits the surplus, and the planner recomputes the rest.
  for (const line of lines) {
    const sources = [...surplusPool.entries()]
      .map(([key, quantity]) => {
        const [projectId, code] = key.split("|");
        return { projectId: Number(projectId), code, quantity };
      })
      .filter((s) => s.code === line.code && s.quantity > 0 && s.projectId !== line.projectId && !rejectedPp.has(`${s.projectId}|${line.projectId}|${line.code}`))
      .sort((a, b) => b.quantity - a.quantity || a.projectId - b.projectId);
    for (const source of sources) {
      const left = remaining.get(line);
      if (left <= 0) break;
      const quantity = Math.min(left, source.quantity);
      remaining.set(line, left - quantity);
      allocations.push({ type: TYPE_PP, sourceProjectId: source.projectId, destinationProjectId: line.projectId, warehouseId: null, code: line.code, quantity, line });
    }
  }

  // Pass 2: warehouses fill what is still open, in the plain demand order.
  for (const line of lines) {
    let left = remaining.get(line);
    if (left > 0) {
      const candidates = [...atpPool.entries()]
        .map(([key, atp]) => {
          const [warehouseId, code] = key.split("|");
          return { warehouseId: Number(warehouseId), code, atp };
        })
        .filter(
          (w) =>
            w.code === line.code &&
            w.atp > 0 &&
            !rejectedWp.some((r) => r.warehouseId === w.warehouseId && r.projectId === line.projectId && r.code === line.code && r.date >= dayOf(line.requestedOn)),
        );
      const { picks, shortage } = pickWarehouses(left, candidates);
      for (const pick of picks) {
        const key = pairKey(pick.warehouseId, line.code);
        atpPool.set(key, atpPool.get(key) - pick.quantity);
        allocations.push({ type: TYPE_WP, sourceProjectId: null, destinationProjectId: line.projectId, warehouseId: pick.warehouseId, code: line.code, quantity: pick.quantity, line });
      }
      left = shortage;
    }
    // Anything still unmet is a shortage.
    if (left > 0) shortages.push({ pmrId: line.pmrId, projectId: line.projectId, code: line.code, quantity: left });
  }

  // §3.3: leftover surplus returns to a warehouse, unless that was already declined.
  const awaitingDecision = [];
  const leftovers = [...surplusPool.entries()]
    .map(([key, quantity]) => {
      const [projectId, code] = key.split("|");
      return { projectId: Number(projectId), code, quantity };
    })
    // Only the part no open request could use returns: surplus is offered to every eligible request.
    .map((s) => {
      const usable = lines
        .filter((l) => l.code === s.code && l.projectId !== s.projectId && !rejectedPp.has(`${s.projectId}|${l.projectId}|${s.code}`))
        .reduce((sum, l) => sum + l.open, 0);
      return { ...s, quantity: s.quantity - Math.min(s.quantity, usable) };
    })
    .filter((s) => s.quantity > 0)
    .sort((a, b) => a.projectId - b.projectId || compareText(a.code, b.code));
  const lowestWarehouse = [...input.warehouseIds].sort((a, b) => a - b)[0] ?? null;
  for (const left of leftovers) {
    if (rejectedPw.has(pairKey(left.projectId, left.code))) {
      awaitingDecision.push({ projectId: left.projectId, code: left.code, quantity: left.quantity, reason: "rejected" });
      continue;
    }
    const warehouseId = input.returnWarehouse?.(left.projectId, left.code) ?? lowestWarehouse;
    if (warehouseId == null) {
      awaitingDecision.push({ projectId: left.projectId, code: left.code, quantity: left.quantity, reason: "no-warehouse" });
      continue;
    }
    allocations.push({ type: TYPE_PW, sourceProjectId: left.projectId, destinationProjectId: null, warehouseId, code: left.code, quantity: left.quantity, line: null });
  }

  return { suggestions: groupSuggestions(allocations), shortages, awaitingDecision };
}

const sortedLines = (quantities) => [...quantities.entries()].sort(([a], [b]) => compareText(a, b)).map(([materialCode, quantity]) => ({ materialCode, quantity: fromThousandths(quantity) }));

/**
 * §3.5: allocations become suggestions with a deterministic key. A request's sources (closed projects
 * and warehouses) share one suggestion, `RQ:pmr{id}`; a return to a warehouse has its own `PW:` key.
 */
function groupSuggestions(allocations) {
  const groups = new Map();
  for (const a of allocations) {
    const key = a.type === TYPE_PW ? `PW:p${a.sourceProjectId}:w${a.warehouseId}` : `RQ:pmr${a.line.pmrId}`;
    let group = groups.get(key);
    if (!group) {
      group = { key, first: a, totals: new Map(), sources: new Map(), rank: null };
      groups.set(key, group);
    }
    group.totals.set(a.code, (group.totals.get(a.code) ?? 0) + a.quantity);
    const sourceKey = `${a.sourceProjectId ?? ""}|${a.warehouseId ?? ""}`;
    const source = group.sources.get(sourceKey) ?? { type: a.type, sourceProjectId: a.sourceProjectId, warehouseId: a.warehouseId, quantities: new Map() };
    source.quantities.set(a.code, (source.quantities.get(a.code) ?? 0) + a.quantity);
    group.sources.set(sourceKey, source);
    if (a.line) {
      const rank = rankOf(a.line.priority);
      if (group.rank == null || rank < group.rank) group.rank = rank;
    }
  }
  const priorityOf = (rank) => Object.keys(PRIORITY_RANK).find((name) => PRIORITY_RANK[name] === rank) ?? null;
  return [...groups.values()]
    .map((g) => {
      // Projects first (by id), then warehouses (by id).
      const sources = [...g.sources.values()]
        .sort((a, b) => Number(a.sourceProjectId == null) - Number(b.sourceProjectId == null) || (a.sourceProjectId ?? 0) - (b.sourceProjectId ?? 0) || (a.warehouseId ?? 0) - (b.warehouseId ?? 0))
        .map(({ type, sourceProjectId, warehouseId, quantities }) => ({ type, sourceProjectId, warehouseId, lines: sortedLines(quantities) }));
      const single = sources.length === 1 ? sources[0] : null;
      const returning = g.first.type === TYPE_PW;
      return {
        key: g.key,
        type: single ? single.type : "Combined to Project",
        sourceProjectId: single?.sourceProjectId ?? null,
        destinationProjectId: g.first.destinationProjectId,
        warehouseId: single?.warehouseId ?? null,
        sources,
        lines: sortedLines(g.totals),
        reason: returning ? { kind: "closing", projectId: g.first.sourceProjectId, pmrIds: [] } : { kind: "request", pmrIds: [g.first.line.pmrId] },
        priority: returning ? null : priorityOf(g.rank),
      };
    })
    .sort((a, b) => (a.priority == null ? 99 : rankOf(a.priority)) - (b.priority == null ? 99 : rankOf(b.priority)) || compareText(a.key, b.key));
}

/**
 * The whole computation on a snapshot of the entities (natural units, camelCase):
 *   projects:       [{ id, status }]
 *   requests:       [{ id, projectId, status, priority, date, neededBy, items: [{ code, quantity }] }]
 *   warehouses:     [{ id }]
 *   warehouseStock: [{ warehouseId, code, available }]
 *   projectStock:   [{ projectId, code, allocated, consumed }]
 *   transfers:      [{ id, type, status, date, sourceProjectId, destinationProjectId, warehouseId, items: [{ code, quantity }] }]
 *
 * Returns the API's `{ suggestions, shortages, awaitingDecision }` plus `coverage`, a Map keyed
 * `${pmrId}|${code}` to `{ requested, covered, delivered, shortage }` (natural units) for every
 * non-rejected request line.
 */
export function computeMovement(snapshot) {
  const projectStatus = new Map(snapshot.projects.map((p) => [p.id, p.status]));
  const transferLines = snapshot.transfers.flatMap((t) => t.items.map((item) => ({ transfer: t, code: item.code, quantity: toThousandths(item.quantity) })));

  // §2 coverage, per (project, code).
  const coverage = new Map();
  const live = snapshot.requests.filter((r) => r.status !== "Rejected");
  const byProjectCode = new Map();
  for (const request of live) {
    for (const item of request.items) {
      const key = pairKey(request.projectId, item.code);
      if (!byProjectCode.has(key)) byProjectCode.set(key, []);
      byProjectCode.get(key).push({ pmrId: request.id, requested: toThousandths(item.quantity), date: request.date });
    }
  }
  for (const [key, lines] of byProjectCode) {
    const [projectIdText, code] = key.split("|");
    const projectId = Number(projectIdText);
    lines.sort((a, b) => compareText(dayOf(a.date), dayOf(b.date)) || a.pmrId - b.pmrId);
    const earliest = dayOf(lines[0].date);
    const inbound = (statuses) =>
      transferLines
        .filter((l) => l.code === code && l.transfer.destinationProjectId === projectId && statuses.has(l.transfer.status) && dayOf(l.transfer.date) >= earliest)
        .reduce((sum, l) => sum + l.quantity, 0);
    const covered = fifoCoverage(lines, inbound(new Set(["Approved", "Completed"])));
    const delivered = fifoCoverage(lines, inbound(new Set(["Completed"])));
    for (const line of lines) {
      coverage.set(`${line.pmrId}|${code}`, { requested: line.requested, covered: covered.get(line.pmrId) ?? 0, delivered: delivered.get(line.pmrId) ?? 0, shortage: 0 });
    }
  }

  // Open demand: only Pending or Approved requests of In progress projects.
  const demand = [];
  for (const request of live) {
    if (!["Pending", "Approved"].includes(request.status) || projectStatus.get(request.projectId) !== "In progress") continue;
    for (const item of request.items) {
      const line = coverage.get(`${request.id}|${item.code}`);
      const open = line ? line.requested - line.covered : toThousandths(item.quantity);
      if (open > 0) {
        demand.push({ pmrId: request.id, projectId: request.projectId, code: item.code, open, priority: request.priority, neededBy: request.neededBy, requestedOn: request.date });
      }
    }
  }

  // ATP and surplus subtract the committed outbound transfers.
  const committedLines = transferLines.filter((l) => COMMITTED.has(l.transfer.status));
  const atp = snapshot.warehouseStock.map((row) => {
    const committed = committedLines
      .filter((l) => l.transfer.type === TYPE_WP && l.transfer.warehouseId === row.warehouseId && l.code === row.code)
      .reduce((sum, l) => sum + l.quantity, 0);
    return { warehouseId: row.warehouseId, code: row.code, atp: Math.max(toThousandths(row.available) - committed, 0) };
  });
  const surplus = snapshot.projectStock
    .filter((row) => projectStatus.get(row.projectId) === "Completed")
    .map((row) => {
      const committed = committedLines.filter((l) => l.transfer.sourceProjectId === row.projectId && l.code === row.code).reduce((sum, l) => sum + l.quantity, 0);
      return { projectId: row.projectId, code: row.code, surplus: Math.max(toThousandths(row.allocated) - toThousandths(row.consumed) - committed, 0) };
    });

  // §3.4 rejected decisions, one row per line.
  const rejected = { wp: [], pp: [], pw: [] };
  for (const l of transferLines) {
    const t = l.transfer;
    if (t.status !== "Rejected") continue;
    if (t.type === TYPE_WP) rejected.wp.push({ warehouseId: t.warehouseId, projectId: t.destinationProjectId, code: l.code, date: t.date });
    else if (t.type === TYPE_PP) rejected.pp.push({ sourceProjectId: t.sourceProjectId, projectId: t.destinationProjectId, code: l.code });
    else if (t.type === TYPE_PW) rejected.pw.push({ sourceProjectId: t.sourceProjectId, code: l.code });
  }

  // §3.3 step 2: the warehouse of the latest Completed Warehouse to Project transfer into the project.
  const returnWarehouse = (projectId, code) => {
    const latest = snapshot.transfers
      .filter((t) => t.type === TYPE_WP && t.status === "Completed" && t.destinationProjectId === projectId && t.items.some((item) => item.code === code))
      .sort((a, b) => compareText(dayOf(b.date), dayOf(a.date)) || b.id - a.id)[0];
    return latest?.warehouseId ?? null;
  };

  const plan = planMovements({ demand, atp, surplus, rejected, warehouseIds: snapshot.warehouses.map((w) => w.id), returnWarehouse });
  for (const shortage of plan.shortages) {
    const line = coverage.get(`${shortage.pmrId}|${shortage.code}`);
    if (line) line.shortage += shortage.quantity;
  }
  const natural = new Map(
    [...coverage].map(([key, v]) => [key, { requested: fromThousandths(v.requested), covered: fromThousandths(v.covered), delivered: fromThousandths(v.delivered), shortage: fromThousandths(v.shortage) }]),
  );
  return {
    suggestions: plan.suggestions,
    shortages: plan.shortages.map((s) => ({ pmrId: s.pmrId, projectId: s.projectId, materialCode: s.code, quantity: fromThousandths(s.quantity) })),
    awaitingDecision: plan.awaitingDecision.map((a) => ({ projectId: a.projectId, materialCode: a.code, quantity: fromThousandths(a.quantity), reason: a.reason })),
    coverage: natural,
  };
}

/**
 * §5: the status changes the refresh makes. Looks at Pending and Approved requests of `projectIds`
 * (every project when omitted); never downgrades and never touches Rejected. Returns `[{ id, status }]`.
 */
export function refreshRequestStatuses(snapshot, projectIds = null) {
  const { coverage } = computeMovement(snapshot);
  const only = projectIds ? new Set(projectIds) : null;
  const changes = [];
  for (const request of snapshot.requests) {
    if (only && !only.has(request.projectId)) continue;
    if (!["Pending", "Approved"].includes(request.status) || !request.items.length) continue;
    const lines = request.items.map((item) => coverage.get(`${request.id}|${item.code}`));
    if (lines.some((line) => !line)) continue;
    if (lines.every((line) => line.delivered >= line.requested)) changes.push({ id: request.id, status: "Fulfilled" });
    else if (request.status === "Pending" && lines.every((line) => line.covered >= line.requested)) changes.push({ id: request.id, status: "Approved" });
  }
  return changes;
}

const committedOutbound = (snapshot, match, code) =>
  snapshot.transfers
    .filter((t) => COMMITTED.has(t.status) && match(t))
    .flatMap((t) => t.items.filter((item) => item.code === code).map((item) => toThousandths(item.quantity)))
    .reduce((sum, quantity) => sum + quantity, 0);

/** §2 ATP(w, c) in natural units, never below 0. */
export function warehouseAtp(snapshot, warehouseId, code) {
  const row = snapshot.warehouseStock.find((s) => s.warehouseId === warehouseId && s.code === code);
  const committed = committedOutbound(snapshot, (t) => t.type === TYPE_WP && t.warehouseId === warehouseId, code);
  return fromThousandths(Math.max((row ? toThousandths(row.available) : 0) - committed, 0));
}

/** What a project can still send out: Allocated - Consumed - committed outbound, never below 0 (§4.3 manual transfers). */
export function projectRemaining(snapshot, projectId, code) {
  const row = snapshot.projectStock.find((s) => s.projectId === projectId && s.code === code);
  const committed = committedOutbound(snapshot, (t) => t.sourceProjectId === projectId, code);
  return fromThousandths(Math.max((row ? toThousandths(row.allocated) - toThousandths(row.consumed) : 0) - committed, 0));
}

const sameLines = (seen, current) => {
  if (seen.length !== current.length) return false;
  const wanted = new Map(current.map((l) => [l.materialCode, toThousandths(l.quantity)]));
  return seen.every((l) => wanted.get(l.materialCode) === toThousandths(l.quantity));
};

const sameSources = (seen, current) =>
  seen.length === current.length &&
  current.every((c) => seen.some((s) => (s.sourceProjectId ?? null) === c.sourceProjectId && (s.warehouseId ?? null) === c.warehouseId && sameLines(s.lines ?? [], c.lines)));

/**
 * §4.2 steps 3: finds the suggestion a decision refers to. Throws a 404 `SUGGESTION_NOT_FOUND` when the
 * key is gone and a 409 `SUGGESTION_CHANGED` when the lines or sources the admin saw no longer match.
 */
export function findSuggestion(state, key, lines, sources) {
  const found = state.suggestions.find((s) => s.key === key);
  if (!found) throw new MovementError("This suggestion is no longer available. The list has been refreshed.", { status: 404, code: "SUGGESTION_NOT_FOUND" });
  if (!sameLines(lines ?? [], found.lines) || !sameSources(sources ?? [], found.sources)) {
    throw new MovementError("This suggestion changed while you were looking at it. The list has been refreshed.", { status: 409, code: "SUGGESTION_CHANGED" });
  }
  return found;
}
