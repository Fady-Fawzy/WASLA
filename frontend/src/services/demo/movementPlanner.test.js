// Unit tests for the pure material movement planner (contract §2, §3 and §5).
import assert from "node:assert/strict";
import test from "node:test";
import {
  MovementError,
  compareDemand,
  computeMovement,
  fifoCoverage,
  findSuggestion,
  pickWarehouses,
  planMovements,
  refreshRequestStatuses,
} from "./movementPlanner.js";

const T = (n) => Math.round(n * 1000);

function demandLine(pmrId, overrides = {}) {
  return { pmrId, projectId: 1, code: "ST", open: T(10), priority: "Normal", neededBy: "2026-02-10", requestedOn: "2026-02-01", ...overrides };
}

function plan(overrides = {}) {
  return planMovements({ demand: [], atp: [], surplus: [], rejected: { wp: [], pp: [], pw: [] }, warehouseIds: [1], ...overrides });
}

test("demand is ordered by priority, needed-by date, request date, request id and code", () => {
  const lines = [
    demandLine(5, { priority: "Low" }),
    demandLine(4, { priority: "Normal", neededBy: "2026-02-20" }),
    demandLine(3, { priority: "Normal", neededBy: "2026-02-10", requestedOn: "2026-02-03" }),
    demandLine(2, { priority: "Normal", neededBy: "2026-02-10", requestedOn: "2026-02-01" }),
    demandLine(9, { priority: "Urgent" }),
    demandLine(1, { priority: "Normal", neededBy: "2026-02-10", requestedOn: "2026-02-01", code: "ZZ" }),
  ];
  assert.deepEqual(lines.sort(compareDemand).map((l) => l.pmrId), [9, 1, 2, 3, 4, 5]);
  assert.ok(compareDemand(demandLine(1, { code: "AA" }), demandLine(1, { code: "BB" })) < 0);
});

test("the higher priority request gets the limited stock and the other shows a shortage", () => {
  const result = plan({
    demand: [demandLine(1, { priority: "Normal", open: T(8) }), demandLine(2, { priority: "Urgent", open: T(8), projectId: 2 })],
    atp: [{ warehouseId: 1, code: "ST", atp: T(10) }],
  });
  assert.deepEqual(result.suggestions.map((s) => [s.key, s.lines[0].quantity, s.priority]), [
    ["RQ:pmr2", 8, "Urgent"],
    ["RQ:pmr1", 2, "Normal"],
  ]);
  assert.deepEqual(result.shortages, [{ pmrId: 1, projectId: 1, code: "ST", quantity: T(6) }]);
});

test("a single warehouse that covers the whole line wins over the lowest id; ties go to the lowest id", () => {
  const atp = [
    { warehouseId: 1, code: "ST", atp: T(5) },
    { warehouseId: 2, code: "ST", atp: T(20) },
    { warehouseId: 3, code: "ST", atp: T(20) },
  ];
  assert.deepEqual(pickWarehouses(T(8), atp), { picks: [{ warehouseId: 2, quantity: T(8) }], shortage: 0 });
  const result = plan({ demand: [demandLine(1, { open: T(8) })], atp });
  assert.deepEqual(result.suggestions.map((s) => [s.key, s.warehouseId]), [["RQ:pmr1", 2]]);
});

test("a line no single warehouse covers is split from the highest ATP down", () => {
  const atp = [
    { warehouseId: 1, code: "ST", atp: T(20) },
    { warehouseId: 2, code: "ST", atp: T(10) },
  ];
  assert.deepEqual(pickWarehouses(T(25), atp), {
    picks: [{ warehouseId: 1, quantity: T(20) }, { warehouseId: 2, quantity: T(5) }],
    shortage: 0,
  });
  assert.deepEqual(pickWarehouses(T(40), atp), {
    picks: [{ warehouseId: 1, quantity: T(20) }, { warehouseId: 2, quantity: T(10) }],
    shortage: T(10),
  });
  const result = plan({ demand: [demandLine(7, { open: T(25) })], atp: atp.map((a) => ({ ...a })) });
  // One suggestion for the request, two warehouse sources, the total on top.
  assert.deepEqual(result.suggestions.map((s) => [s.key, s.type, s.lines[0].quantity, s.sources.map((x) => [x.warehouseId, x.lines[0].quantity])]), [
    ["RQ:pmr7", "Combined to Project", 25, [[1, 20], [2, 5]]],
  ]);
  assert.deepEqual(result.shortages, []);
});

test("closed-project surplus serves demand before any warehouse, largest surplus first", () => {
  const surplus = [
    { projectId: 8, code: "ST", surplus: T(4) },
    { projectId: 9, code: "ST", surplus: T(4) },
    { projectId: 7, code: "ST", surplus: T(3) },
  ];
  // All three closed projects are drained before the warehouse is touched, and the warehouse only covers the rest.
  const sourcesOf = (result) => result.suggestions.map((s) => [s.key, s.sources.map((x) => [x.sourceProjectId ?? `w${x.warehouseId}`, x.lines[0].quantity])]);
  const result = plan({ demand: [demandLine(1, { open: T(12) })], atp: [{ warehouseId: 1, code: "ST", atp: T(100) }], surplus });
  assert.deepEqual(sourcesOf(result), [["RQ:pmr1", [[7, 3], [8, 4], [9, 4], ["w1", 1]]]]);
  // Equal surplus goes to the lower project id first: with a need of 5, p8 gives 4 and p9 gives 1. The request could have used all the surplus, so nothing returns.
  const small = plan({ demand: [demandLine(1, { open: T(5) })], atp: [{ warehouseId: 1, code: "ST", atp: T(100) }], surplus });
  assert.deepEqual(sourcesOf(small), [["RQ:pmr1", [[8, 4], [9, 1]]]]);
});

test("one surplus bag is offered to both requests; the bigger one adds the warehouse", () => {
  const result = plan({
    demand: [demandLine(3, { projectId: 2, code: "CM", open: T(3) }), demandLine(4, { projectId: 3, code: "CM", open: T(1) })],
    atp: [{ warehouseId: 1, code: "CM", atp: T(50) }],
    surplus: [{ projectId: 1, code: "CM", surplus: T(1) }],
  });
  const view = result.suggestions.map((s) => [s.key, s.type, s.lines[0].quantity, s.sources.map((x) => [x.type, x.sourceProjectId, x.warehouseId, x.lines[0].quantity])]);
  assert.deepEqual(view, [
    ["RQ:pmr3", "Combined to Project", 3, [["Project to Project", 1, null, 1], ["Warehouse to Project", null, 1, 2]]],
    ["RQ:pmr4", "Project to Project", 1, [["Project to Project", 1, null, 1]]],
  ]);
  assert.equal(result.suggestions[0].warehouseId, null);
  // Once the bag is committed, the other request is served by the warehouse alone.
  const after = plan({ demand: [demandLine(4, { projectId: 3, code: "CM", open: T(1) })], atp: [{ warehouseId: 1, code: "CM", atp: T(49) }], surplus: [] });
  assert.deepEqual(after.suggestions.map((s) => [s.key, s.type, s.warehouseId]), [["RQ:pmr4", "Warehouse to Project", 1]]);
});

test("only the surplus no open request could use returns to a warehouse", () => {
  const result = plan({ demand: [demandLine(1, { projectId: 10, open: T(2) })], surplus: [{ projectId: 3, code: "ST", surplus: T(5) }] });
  assert.deepEqual(result.suggestions.map((s) => [s.key, s.lines[0].quantity]), [["RQ:pmr1", 2], ["PW:p3:w1", 3]]);
});

test("a rejected Project to Project for one destination still lets another receive the surplus", () => {
  const result = plan({
    demand: [demandLine(1, { projectId: 10, open: T(2) }), demandLine(2, { projectId: 11, open: T(2) })],
    surplus: [{ projectId: 3, code: "ST", surplus: T(5) }],
    rejected: { wp: [], pp: [{ sourceProjectId: 3, projectId: 10, code: "ST" }], pw: [] },
  });
  assert.deepEqual(result.suggestions.map((s) => [s.key, s.lines[0].quantity]), [["RQ:pmr2", 2], ["PW:p3:w1", 3]]);
  assert.deepEqual(result.shortages, [{ pmrId: 1, projectId: 10, code: "ST", quantity: T(2) }]);
});

test("surplus leftovers go to the warehouse that last supplied the code, else the lowest warehouse id", () => {
  const surplus = [{ projectId: 5, code: "ST", surplus: T(6) }];
  const viaLastSupplier = plan({ surplus, warehouseIds: [1, 2, 3], returnWarehouse: () => 3 });
  assert.deepEqual(viaLastSupplier.suggestions.map((s) => [s.key, s.type, s.priority]), [["PW:p5:w3", "Project to Warehouse", null]]);
  assert.deepEqual(viaLastSupplier.suggestions[0].reason, { kind: "closing", projectId: 5, pmrIds: [] });

  const fallback = plan({ surplus, warehouseIds: [4, 2, 9], returnWarehouse: () => null });
  assert.deepEqual(fallback.suggestions.map((s) => s.key), ["PW:p5:w2"]);

  const none = plan({ surplus, warehouseIds: [] });
  assert.deepEqual(none.suggestions, []);
  assert.deepEqual(none.awaitingDecision, [{ projectId: 5, code: "ST", quantity: T(6), reason: "no-warehouse" }]);
});

test("rejected decisions: PP, WP (with the request date rule) and PW", () => {
  // A rejected PP(8 -> 1) skips that source; the next source and then the warehouse serve the line.
  const pp = plan({
    demand: [demandLine(1, { open: T(10) })],
    atp: [{ warehouseId: 1, code: "ST", atp: T(10) }],
    surplus: [{ projectId: 8, code: "ST", surplus: T(9) }, { projectId: 9, code: "ST", surplus: T(3) }],
    rejected: { wp: [], pp: [{ sourceProjectId: 8, projectId: 1, code: "ST" }], pw: [] },
  });
  assert.deepEqual(pp.suggestions.map((s) => s.key).sort(), ["PW:p8:w1", "RQ:pmr1"]);
  assert.deepEqual(pp.suggestions.find((s) => s.key === "RQ:pmr1").sources.map((x) => [x.sourceProjectId, x.warehouseId, x.lines[0].quantity]), [[9, null, 3], [null, 1, 7]]);

  // A WP rejection dated on or after the request's date hides that warehouse; an earlier one does not.
  const wpAfter = plan({
    demand: [demandLine(1, { open: T(5), requestedOn: "2026-02-01" })],
    atp: [{ warehouseId: 1, code: "ST", atp: T(50) }, { warehouseId: 2, code: "ST", atp: T(10) }],
    rejected: { wp: [{ warehouseId: 1, projectId: 1, code: "ST", date: "2026-02-01T09:00:00Z" }], pp: [], pw: [] },
  });
  assert.deepEqual(wpAfter.suggestions.map((s) => [s.key, s.warehouseId]), [["RQ:pmr1", 2]]);
  const wpBefore = plan({
    demand: [demandLine(1, { open: T(5), requestedOn: "2026-02-01" })],
    atp: [{ warehouseId: 1, code: "ST", atp: T(50) }, { warehouseId: 2, code: "ST", atp: T(10) }],
    rejected: { wp: [{ warehouseId: 1, projectId: 1, code: "ST", date: "2026-01-31" }], pp: [], pw: [] },
  });
  assert.deepEqual(wpBefore.suggestions.map((s) => [s.key, s.warehouseId]), [["RQ:pmr1", 1]]);
  // Only that warehouse, so the line becomes a shortage.
  const onlyWarehouse = plan({
    demand: [demandLine(1, { open: T(5) })],
    atp: [{ warehouseId: 1, code: "ST", atp: T(50) }],
    rejected: { wp: [{ warehouseId: 1, projectId: 1, code: "ST", date: "2026-03-01" }], pp: [], pw: [] },
  });
  assert.deepEqual(onlyWarehouse.shortages, [{ pmrId: 1, projectId: 1, code: "ST", quantity: T(5) }]);

  // A rejected PW leaves the stock on the closed project, awaiting a decision.
  const pw = plan({ surplus: [{ projectId: 5, code: "ST", surplus: T(2) }], rejected: { wp: [], pp: [], pw: [{ sourceProjectId: 5, code: "ST" }] } });
  assert.deepEqual(pw.suggestions, []);
  assert.deepEqual(pw.awaitingDecision, [{ projectId: 5, code: "ST", quantity: T(2), reason: "rejected" }]);
});

test("grouping: keys, summed lines, sorted lines, reasons and suggestion order", () => {
  const result = plan({
    demand: [
      demandLine(12, { projectId: 3, code: "CM", open: T(2), priority: "High" }),
      demandLine(12, { projectId: 3, code: "AA", open: T(1), priority: "High" }),
      demandLine(14, { projectId: 3, code: "CM", open: T(3), priority: "Low" }),
      demandLine(20, { projectId: 4, code: "ST", open: T(5), priority: "Urgent" }),
    ],
    atp: [{ warehouseId: 2, code: "ST", atp: T(5) }],
    surplus: [{ projectId: 6, code: "CM", surplus: T(7) }, { projectId: 6, code: "AA", surplus: T(1) }, { projectId: 5, code: "ST", surplus: T(9) }],
    warehouseIds: [1],
  });
  const keys = result.suggestions.map((s) => s.key);
  // One suggestion per request, by priority; the surplus nobody took returns to a warehouse.
  assert.deepEqual(keys, ["RQ:pmr20", "RQ:pmr12", "RQ:pmr14", "PW:p5:w1", "PW:p6:w1"]);
  const [urgent, high, low, pw, pw6] = result.suggestions;
  assert.equal(urgent.priority, "Urgent");
  assert.deepEqual(urgent.reason, { kind: "request", pmrIds: [20] });
  assert.equal(urgent.sourceProjectId, 5);
  assert.equal(high.priority, "High");
  assert.deepEqual(high.reason, { kind: "request", pmrIds: [12] });
  assert.deepEqual(high.lines, [{ materialCode: "AA", quantity: 1 }, { materialCode: "CM", quantity: 2 }]);
  assert.deepEqual(high.sources, [{ type: "Project to Project", sourceProjectId: 6, warehouseId: null, lines: [{ materialCode: "AA", quantity: 1 }, { materialCode: "CM", quantity: 2 }] }]);
  assert.equal(low.priority, "Low");
  assert.deepEqual(low.lines, [{ materialCode: "CM", quantity: 3 }]);
  assert.deepEqual(high.destinationProjectId, 3);
  assert.equal(pw.priority, null);
  assert.deepEqual(pw.lines, [{ materialCode: "ST", quantity: 4 }]);
  assert.equal(pw.sourceProjectId, 5);
  assert.equal(pw.destinationProjectId, null);
  assert.equal(pw.warehouseId, 1);
  assert.deepEqual(pw.sources, [{ type: "Project to Warehouse", sourceProjectId: 5, warehouseId: 1, lines: [{ materialCode: "ST", quantity: 4 }] }]);
  assert.deepEqual(pw6.lines, [{ materialCode: "CM", quantity: 2 }]);
  // Equal priority sorts by key.
  const tie = plan({ demand: [demandLine(2, { projectId: 2 }), demandLine(1, { projectId: 1, code: "CM" })], atp: [{ warehouseId: 1, code: "ST", atp: T(10) }, { warehouseId: 1, code: "CM", atp: T(10) }] });
  assert.deepEqual(tie.suggestions.map((s) => s.key), ["RQ:pmr1", "RQ:pmr2"]);
});

test("quantities are exact to the thousandth", () => {
  assert.deepEqual(pickWarehouses(T(0.3), [{ warehouseId: 1, atp: T(0.1) }, { warehouseId: 2, atp: T(0.2) }]), {
    picks: [{ warehouseId: 2, quantity: 200 }, { warehouseId: 1, quantity: 100 }],
    shortage: 0,
  });
  const result = plan({
    demand: [demandLine(1, { code: "ST", open: T(0.3) }), demandLine(2, { code: "ST", open: T(33.333), priority: "Low" })],
    atp: [{ warehouseId: 1, code: "ST", atp: T(33.5) }],
  });
  const sum = result.suggestions.reduce((total, s) => total + s.lines[0].quantity * 1000, 0);
  assert.equal(Math.round(sum), 33500);
  assert.deepEqual(result.shortages, [{ pmrId: 2, projectId: 1, code: "ST", quantity: 133 }]);
});

test("fifoCoverage pours inbound into the lines in order", () => {
  const covered = fifoCoverage([{ pmrId: 1, requested: T(10) }, { pmrId: 2, requested: T(5) }, { pmrId: 3, requested: T(5) }], T(12));
  assert.deepEqual([...covered], [[1, T(10)], [2, T(2)], [3, 0]]);
  assert.deepEqual([...fifoCoverage([{ pmrId: 1, requested: 4 }], 100)], [[1, 4]]);
});

// A full snapshot: project 1 In progress, project 8 Completed.
function snapshot(overrides = {}) {
  return {
    projects: [{ id: 1, status: "In progress" }, { id: 2, status: "In progress" }, { id: 3, status: "On hold" }, { id: 8, status: "Completed" }],
    requests: [],
    warehouses: [{ id: 1 }, { id: 2 }],
    warehouseStock: [],
    projectStock: [],
    transfers: [],
    ...overrides,
  };
}
const request = (id, projectId, items, extra = {}) => ({ id, projectId, status: "Pending", priority: "Normal", date: "2026-02-01", neededBy: "2026-02-10", items, ...extra });
const transfer = (id, status, extra) => ({ id, status, date: "2026-02-02T10:00:00Z", sourceProjectId: null, destinationProjectId: null, warehouseId: null, items: [], ...extra });

test("committed transfers reduce ATP and closed-project surplus", () => {
  const result = computeMovement(
    snapshot({
      requests: [request(1, 1, [{ code: "ST", quantity: 10 }])],
      warehouseStock: [{ warehouseId: 1, code: "ST", available: 12 }],
      projectStock: [{ projectId: 8, code: "CM", allocated: 20, consumed: 5 }],
      transfers: [
        transfer(5, "Pending", { type: "Warehouse to Project", warehouseId: 1, destinationProjectId: 2, items: [{ code: "ST", quantity: 4 }] }),
        transfer(6, "Approved", { type: "Project to Warehouse", warehouseId: 1, sourceProjectId: 8, items: [{ code: "CM", quantity: 10 }] }),
        transfer(7, "Rejected", { type: "Warehouse to Project", warehouseId: 1, destinationProjectId: 2, items: [{ code: "ST", quantity: 100 }] }),
      ],
    }),
  );
  // ATP = 12 - 4 = 8; the request needs 10, so 2 is short. Surplus = 15 - 10 = 5 returns to the warehouse.
  assert.deepEqual(result.suggestions.map((s) => [s.key, s.lines[0].quantity]), [["RQ:pmr1", 8], ["PW:p8:w1", 5]]);
  assert.deepEqual(result.shortages, [{ pmrId: 1, projectId: 1, materialCode: "ST", quantity: 2 }]);
  assert.equal(result.coverage.get("1|ST").shortage, 2);
});

test("requests of projects that are not In progress, and Rejected or Fulfilled requests, create no demand", () => {
  const result = computeMovement(
    snapshot({
      requests: [
        request(1, 3, [{ code: "ST", quantity: 5 }]),
        request(2, 1, [{ code: "ST", quantity: 5 }], { status: "Rejected" }),
        request(3, 1, [{ code: "ST", quantity: 5 }], { status: "Fulfilled" }),
      ],
      warehouseStock: [{ warehouseId: 1, code: "ST", available: 50 }],
    }),
  );
  assert.deepEqual(result.suggestions, []);
  assert.deepEqual(result.shortages, []);
  assert.equal(result.coverage.has("2|ST"), false);
});

test("coverage counts Approved and Completed inbound, delivered only Completed, from the earliest request date", () => {
  const result = computeMovement(
    snapshot({
      requests: [request(1, 1, [{ code: "ST", quantity: 10 }], { date: "2026-02-01" }), request(2, 1, [{ code: "ST", quantity: 10 }], { date: "2026-02-05" })],
      transfers: [
        transfer(1, "Completed", { type: "Warehouse to Project", warehouseId: 1, destinationProjectId: 1, items: [{ code: "ST", quantity: 4 }] }),
        transfer(2, "Approved", { type: "Warehouse to Project", warehouseId: 1, destinationProjectId: 1, items: [{ code: "ST", quantity: 8 }] }),
        transfer(3, "Pending", { type: "Warehouse to Project", warehouseId: 1, destinationProjectId: 1, items: [{ code: "ST", quantity: 50 }] }),
        // Dated before the earliest request: not counted.
        transfer(4, "Completed", { type: "Warehouse to Project", warehouseId: 1, destinationProjectId: 1, date: "2026-01-20T10:00:00Z", items: [{ code: "ST", quantity: 99 }] }),
      ],
    }),
  );
  assert.deepEqual(result.coverage.get("1|ST"), { requested: 10, covered: 10, delivered: 4, shortage: 0 });
  assert.deepEqual(result.coverage.get("2|ST"), { requested: 10, covered: 2, delivered: 0, shortage: 8 });
});

test("the return warehouse is the one of the latest Completed Warehouse to Project transfer", () => {
  const completed = (id, date, warehouseId, code = "ST") =>
    transfer(id, "Completed", { type: "Warehouse to Project", warehouseId, destinationProjectId: 8, date, items: [{ code, quantity: 1 }] });
  const state = (transfers) =>
    computeMovement(snapshot({ projectStock: [{ projectId: 8, code: "ST", allocated: 10, consumed: 0 }], transfers }));
  assert.deepEqual(state([completed(1, "2026-01-05T08:00:00Z", 1), completed(2, "2026-01-09T08:00:00Z", 2)]).suggestions.map((s) => s.key), ["PW:p8:w2"]);
  // Same day: the higher transfer id wins.
  assert.deepEqual(state([completed(4, "2026-01-09T08:00:00Z", 1), completed(3, "2026-01-09T09:00:00Z", 2)]).suggestions.map((s) => s.key), ["PW:p8:w1"]);
  // A transfer of another code, or one that is not Completed, does not count: fall back to the lowest id.
  assert.deepEqual(state([completed(1, "2026-01-09T08:00:00Z", 2, "CM")]).suggestions.map((s) => s.key), ["PW:p8:w1"]);
});

test("refresh moves Pending to Approved when covered and to Fulfilled when delivered, never down", () => {
  const base = {
    requests: [
      request(1, 1, [{ code: "ST", quantity: 10 }]),
      request(2, 1, [{ code: "CM", quantity: 5 }], { date: "2026-02-02" }),
      request(3, 2, [{ code: "ST", quantity: 5 }]),
      request(4, 1, [{ code: "XX", quantity: 5 }], { status: "Rejected" }),
      request(5, 1, [{ code: "AA", quantity: 3 }], { status: "Approved", date: "2026-02-03" }),
    ],
    transfers: [
      transfer(1, "Approved", { type: "Warehouse to Project", warehouseId: 1, destinationProjectId: 1, items: [{ code: "ST", quantity: 10 }] }),
      transfer(2, "Completed", { type: "Warehouse to Project", warehouseId: 1, destinationProjectId: 1, items: [{ code: "CM", quantity: 5 }] }),
    ],
  };
  const changes = refreshRequestStatuses(snapshot(base));
  assert.deepEqual(changes, [{ id: 1, status: "Approved" }, { id: 2, status: "Fulfilled" }]);
  // Only the projects asked for.
  assert.deepEqual(refreshRequestStatuses(snapshot(base), [2]), []);
  // An Approved request that is only covered stays Approved (no downgrade, no change).
  const approved = { ...base, requests: [request(1, 1, [{ code: "ST", quantity: 10 }], { status: "Approved" })] };
  assert.deepEqual(refreshRequestStatuses(snapshot(approved)), []);
  // A multi-line request needs every line.
  const partial = { requests: [request(1, 1, [{ code: "ST", quantity: 10 }, { code: "ZZ", quantity: 5 }])], transfers: base.transfers };
  assert.deepEqual(refreshRequestStatuses(snapshot(partial)), []);
});

test("findSuggestion reports a missing key (404), changed lines or changed sources (409)", () => {
  const line = { materialCode: "ST", quantity: 2.5 };
  const sources = [{ type: "Warehouse to Project", sourceProjectId: null, warehouseId: 1, lines: [line] }];
  const state = { suggestions: [{ key: "RQ:pmr1", lines: [line], sources }] };
  const seenSources = [{ sourceProjectId: null, warehouseId: 1, lines: [line] }];
  assert.equal(findSuggestion(state, "RQ:pmr1", [line], seenSources).key, "RQ:pmr1");
  assert.throws(() => findSuggestion(state, "PW:p1:w2", [], []), (e) => e instanceof MovementError && e.status === 404 && e.code === "SUGGESTION_NOT_FOUND");
  assert.throws(() => findSuggestion(state, "RQ:pmr1", [{ materialCode: "ST", quantity: 2.501 }], seenSources), (e) => e.status === 409 && e.code === "SUGGESTION_CHANGED");
  assert.throws(() => findSuggestion(state, "RQ:pmr1", [{ materialCode: "CM", quantity: 2.5 }], seenSources), (e) => e.code === "SUGGESTION_CHANGED");
  assert.throws(() => findSuggestion(state, "RQ:pmr1", [], seenSources), (e) => e.code === "SUGGESTION_CHANGED");
  // The same total from a different warehouse is a different movement.
  assert.throws(() => findSuggestion(state, "RQ:pmr1", [line], [{ sourceProjectId: null, warehouseId: 2, lines: [line] }]), (e) => e.code === "SUGGESTION_CHANGED");
  assert.throws(() => findSuggestion(state, "RQ:pmr1", [line], []), (e) => e.code === "SUGGESTION_CHANGED");
});
