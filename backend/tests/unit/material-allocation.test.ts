// The pure rules of the automatic material movement (contract §2, §3, §5): no database. Quantities
// are written in thousandths, as the module uses them (1000 = one unit).
import { describe, expect, it } from "vitest";
import {
  compareDemand,
  computeCoverage,
  fifoCoverage,
  fromQty,
  nextRequestStatus,
  pickWarehouses,
  planMovements,
  toQty,
  type DemandLine,
  type InboundLine,
  type PlanInput,
  type RequestLine,
} from "../../src/modules/material-movement/allocation.js";

const demand = (over: Partial<DemandLine> & { pmrId: number }): DemandLine => ({
  projectId: 10,
  code: "ST-016",
  open: 10_000,
  priority: "Normal",
  neededBy: "2026-03-01",
  requestedOn: "2026-02-01",
  ...over,
});

const plan = (over: Partial<PlanInput>) =>
  planMovements({
    demand: [],
    atp: [],
    surplus: [],
    rejected: { warehouseToProject: [], projectToProject: [], projectToWarehouse: [] },
    warehouseIds: [1],
    lastSupplier: [],
    ...over,
  });

const stock = (warehouseId: number, quantity: number, code = "ST-016") => ({ warehouseId, code, quantity });
/** `key → "source:quantity"` strings, one per source and code, for compact assertions. */
const shape = (suggestions: ReturnType<typeof plan>["suggestions"]) =>
  suggestions.map((s) => [s.key, ...s.sources.flatMap((x) => x.lines.map((l) => `${x.sourceProjectId === null ? `w${x.warehouseId}` : `p${x.sourceProjectId}`}:${l.materialCode}:${l.quantity}`))]);
const surplus = (projectId: number, quantity: number, code = "ST-016") => ({ projectId, code, quantity });

describe("quantity helpers", () => {
  it("converts to and from integer thousandths without float error", () => {
    expect(toQty("12.345")).toBe(12_345);
    expect(toQty(0.1 + 0.2)).toBe(300);
    expect(toQty("0.001")).toBe(1);
    expect(fromQty(12_345)).toBe(12.345);
    expect(fromQty(toQty("999999999999.999"))).toBe(999_999_999_999.999);
  });
});

describe("compareDemand (§3.1)", () => {
  it("orders by priority, then needed-by, then request date, then request ID, then code", () => {
    const lines = [
      demand({ pmrId: 5, priority: "Low" }),
      demand({ pmrId: 4, priority: "Normal", neededBy: "2026-03-05" }),
      demand({ pmrId: 3, priority: "Normal", neededBy: "2026-03-01", requestedOn: "2026-02-03" }),
      demand({ pmrId: 2, priority: "Normal", neededBy: "2026-03-01", requestedOn: "2026-02-01" }),
      demand({ pmrId: 9, priority: "High" }),
      demand({ pmrId: 8, priority: "Urgent" }),
      demand({ pmrId: 1, priority: "Normal", neededBy: "2026-03-01", requestedOn: "2026-02-01", code: "ZZ-1" }),
      demand({ pmrId: 2, priority: "Normal", neededBy: "2026-03-01", requestedOn: "2026-02-01", code: "AA-1" }),
    ];
    expect([...lines].sort(compareDemand).map((l) => [l.pmrId, l.code])).toEqual([
      [8, "ST-016"],
      [9, "ST-016"],
      [1, "ZZ-1"],
      [2, "AA-1"],
      [2, "ST-016"],
      [3, "ST-016"],
      [4, "ST-016"],
      [5, "ST-016"],
    ]);
  });
});

describe("pickWarehouses (§3.2 step 2)", () => {
  it("takes everything from the highest-ATP warehouse when one covers the need", () => {
    expect(pickWarehouses(5_000, [{ warehouseId: 1, atp: 6_000 }, { warehouseId: 2, atp: 9_000 }, { warehouseId: 3, atp: 2_000 }])).toEqual({
      picks: [{ warehouseId: 2, quantity: 5_000 }],
      shortage: 0,
    });
  });

  it("breaks an ATP tie by the lowest warehouse ID", () => {
    expect(pickWarehouses(5_000, [{ warehouseId: 7, atp: 5_000 }, { warehouseId: 3, atp: 5_000 }]).picks).toEqual([{ warehouseId: 3, quantity: 5_000 }]);
  });

  it("splits from the highest ATP down when no single warehouse covers the need", () => {
    expect(pickWarehouses(10_000, [{ warehouseId: 1, atp: 3_000 }, { warehouseId: 2, atp: 6_000 }, { warehouseId: 3, atp: 3_000 }])).toEqual({
      picks: [
        { warehouseId: 2, quantity: 6_000 },
        { warehouseId: 1, quantity: 3_000 },
        { warehouseId: 3, quantity: 1_000 },
      ],
      shortage: 0,
    });
  });

  it("reports the shortage when all warehouses together are not enough, and ignores empty ones", () => {
    expect(pickWarehouses(10_000, [{ warehouseId: 1, atp: 4_000 }, { warehouseId: 2, atp: 0 }, { warehouseId: 3, atp: 3_000 }])).toEqual({
      picks: [
        { warehouseId: 1, quantity: 4_000 },
        { warehouseId: 3, quantity: 3_000 },
      ],
      shortage: 3_000,
    });
    expect(pickWarehouses(1_000, [])).toEqual({ picks: [], shortage: 1_000 });
  });
});

describe("planMovements: warehouses", () => {
  it("serves a request from one warehouse as one Warehouse to Project suggestion", () => {
    const result = plan({ demand: [demand({ pmrId: 7, projectId: 3, priority: "High", open: 12_500 })], atp: [stock(1, 20_000)] });
    expect(result.shortages).toEqual([]);
    expect(result.suggestions).toEqual([
      {
        key: "RQ:pmr7",
        type: "Warehouse to Project",
        sourceProjectId: null,
        destinationProjectId: 3,
        warehouseId: 1,
        sources: [{ type: "Warehouse to Project", sourceProjectId: null, warehouseId: 1, lines: [{ materialCode: "ST-016", quantity: 12_500 }] }],
        lines: [{ materialCode: "ST-016", quantity: 12_500 }],
        reason: { kind: "request", pmrIds: [7] },
        priority: "High",
      },
    ]);
  });

  it("prefers the single warehouse that covers the line over a larger split", () => {
    const result = plan({ demand: [demand({ pmrId: 1, open: 8_000 })], atp: [stock(1, 5_000), stock(2, 8_000), stock(3, 100_000)] });
    expect(result.suggestions.map((s) => [s.key, s.lines[0]!.quantity])).toEqual([["RQ:pmr1", 8_000]]);
    expect(result.suggestions[0]!.warehouseId).toBe(3);
  });

  it("splits a line across warehouses inside one suggestion, with the shortage left over", () => {
    const result = plan({ demand: [demand({ pmrId: 1, open: 10_000 })], atp: [stock(1, 3_000), stock(2, 4_000)] });
    expect(shape(result.suggestions)).toEqual([["RQ:pmr1", "w1:ST-016:3000", "w2:ST-016:4000"]]);
    expect(result.suggestions[0]!.type).toBe("Combined to Project");
    expect(result.suggestions[0]!.warehouseId).toBeNull();
    expect(result.suggestions[0]!.lines).toEqual([{ materialCode: "ST-016", quantity: 7_000 }]);
    expect(result.shortages).toEqual([{ pmrId: 1, projectId: 10, materialCode: "ST-016", quantity: 3_000 }]);
  });

  it("reports the whole line as a shortage when nothing is in stock", () => {
    expect(plan({ demand: [demand({ pmrId: 1, open: 4_000 })] }).shortages).toEqual([{ pmrId: 1, projectId: 10, materialCode: "ST-016", quantity: 4_000 }]);
  });

  it("serves the higher priority first and leaves the other the shortage", () => {
    const result = plan({
      demand: [demand({ pmrId: 1, priority: "Normal", open: 8_000 }), demand({ pmrId: 2, projectId: 11, priority: "Urgent", open: 8_000 })],
      atp: [stock(1, 10_000)],
    });
    expect(result.suggestions.map((s) => [s.key, s.lines[0]!.quantity, s.priority])).toEqual([
      ["RQ:pmr2", 8_000, "Urgent"],
      ["RQ:pmr1", 2_000, "Normal"],
    ]);
    expect(result.shortages).toEqual([{ pmrId: 1, projectId: 10, materialCode: "ST-016", quantity: 6_000 }]);
  });

  it("keeps materials independent and sums nothing across codes", () => {
    const result = plan({
      demand: [demand({ pmrId: 1, code: "CM-042", open: 2_000 }), demand({ pmrId: 1, code: "ST-016", open: 3_000 })],
      atp: [stock(1, 5_000), stock(1, 5_000, "CM-042")],
    });
    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0]!.lines).toEqual([
      { materialCode: "CM-042", quantity: 2_000 },
      { materialCode: "ST-016", quantity: 3_000 },
    ]);
  });

  it("skips a warehouse with a rejected decision dated on or after the request, but not an older one", () => {
    const rejected = (date: string) => ({ warehouseToProject: [{ warehouseId: 1, projectId: 10, code: "ST-016", date }], projectToProject: [], projectToWarehouse: [] });
    const input = { demand: [demand({ pmrId: 1, open: 5_000, requestedOn: "2026-02-10" })], atp: [stock(1, 9_000), stock(2, 6_000)] };
    expect(plan({ ...input, rejected: rejected("2026-02-10") }).suggestions.map((s) => s.warehouseId)).toEqual([2]);
    expect(plan({ ...input, rejected: rejected("2026-03-01") }).suggestions.map((s) => s.warehouseId)).toEqual([2]);
    expect(plan({ ...input, rejected: rejected("2026-02-09") }).suggestions.map((s) => s.warehouseId)).toEqual([1]);
  });

  it("reports a shortage when the only warehouse was rejected for this request", () => {
    const result = plan({
      demand: [demand({ pmrId: 1, open: 5_000 })],
      atp: [stock(1, 9_000)],
      rejected: { warehouseToProject: [{ warehouseId: 1, projectId: 10, code: "ST-016", date: "2026-02-20" }], projectToProject: [], projectToWarehouse: [] },
    });
    expect(result.suggestions).toEqual([]);
    expect(result.shortages).toHaveLength(1);
  });

  it("only rejects the same warehouse, destination project and code", () => {
    const result = plan({
      demand: [demand({ pmrId: 1, projectId: 11, open: 5_000 })],
      atp: [stock(1, 9_000)],
      rejected: { warehouseToProject: [{ warehouseId: 1, projectId: 10, code: "ST-016", date: "2026-02-20" }], projectToProject: [], projectToWarehouse: [] },
    });
    expect(shape(result.suggestions)).toEqual([["RQ:pmr1", "w1:ST-016:5000"]]);
  });

  it("ignores demand with nothing open", () => {
    expect(plan({ demand: [demand({ pmrId: 1, open: 0 })], atp: [stock(1, 5_000)] })).toEqual({ suggestions: [], shortages: [], awaitingDecision: [] });
  });
});

describe("planMovements: closed-project surplus", () => {
  it("uses surplus before any warehouse stock", () => {
    const result = plan({ demand: [demand({ pmrId: 1, projectId: 10, open: 4_000, priority: "High" })], surplus: [surplus(3, 6_000)], atp: [stock(1, 99_000)] });
    expect(result.suggestions).toEqual([
      {
        key: "RQ:pmr1",
        type: "Project to Project",
        sourceProjectId: 3,
        destinationProjectId: 10,
        warehouseId: null,
        sources: [{ type: "Project to Project", sourceProjectId: 3, warehouseId: null, lines: [{ materialCode: "ST-016", quantity: 4_000 }] }],
        lines: [{ materialCode: "ST-016", quantity: 4_000 }],
        reason: { kind: "request", pmrIds: [1] },
        priority: "High",
      },
      {
        key: "PW:p3:w1",
        type: "Project to Warehouse",
        sourceProjectId: 3,
        destinationProjectId: null,
        warehouseId: 1,
        sources: [{ type: "Project to Warehouse", sourceProjectId: 3, warehouseId: 1, lines: [{ materialCode: "ST-016", quantity: 2_000 }] }],
        lines: [{ materialCode: "ST-016", quantity: 2_000 }],
        reason: { kind: "closing", projectId: 3, pmrIds: [] },
        priority: null,
      },
    ]);
  });

  it("tops up from a warehouse when the surplus is not enough", () => {
    const result = plan({ demand: [demand({ pmrId: 1, open: 10_000 })], surplus: [surplus(3, 4_000)], atp: [stock(1, 20_000)] });
    expect(shape(result.suggestions)).toEqual([["RQ:pmr1", "p3:ST-016:4000", "w1:ST-016:6000"]]);
    expect(result.suggestions[0]!.type).toBe("Combined to Project");
  });

  it("orders surplus sources by surplus descending then project ID, taking all of each in turn", () => {
    const result = plan({ demand: [demand({ pmrId: 1, open: 10_000 })], surplus: [surplus(8, 5_000), surplus(4, 5_000), surplus(6, 7_000)] });
    // p6 (7) first, then p4 (5, lower ID than p8) for the remaining 3. The request could have used all
    // of p4 and p8, so nothing of theirs returns to a warehouse.
    expect(shape(result.suggestions)).toEqual([["RQ:pmr1", "p4:ST-016:3000", "p6:ST-016:7000"]]);
  });

  it("never sends a project's surplus back to itself", () => {
    const result = plan({ demand: [demand({ pmrId: 1, projectId: 3, open: 4_000 })], surplus: [surplus(3, 6_000)], atp: [stock(1, 9_000)] });
    expect(result.suggestions.map((s) => s.key)).toEqual(["RQ:pmr1", "PW:p3:w1"]);
    expect(result.suggestions[0]!.sources.map((x) => x.type)).toEqual(["Warehouse to Project"]);
  });

  it("offers the same surplus to every competing request, without reserving it", () => {
    const result = plan({
      demand: [demand({ pmrId: 1, projectId: 10, priority: "Low", open: 5_000 }), demand({ pmrId: 2, projectId: 11, priority: "Urgent", open: 5_000 })],
      surplus: [surplus(3, 6_000)],
    });
    expect(shape(result.suggestions)).toEqual([["RQ:pmr2", "p3:ST-016:5000"], ["RQ:pmr1", "p3:ST-016:5000"]]);
    expect(result.shortages).toEqual([]);
  });

  it("skips a source with a rejected Project to Project decision and uses the next one", () => {
    const result = plan({
      demand: [demand({ pmrId: 1, open: 4_000 })],
      surplus: [surplus(3, 9_000), surplus(5, 4_000)],
      rejected: { warehouseToProject: [], projectToProject: [{ sourceProjectId: 3, destinationProjectId: 10, code: "ST-016" }], projectToWarehouse: [] },
    });
    expect(shape(result.suggestions)).toEqual([["RQ:pmr1", "p5:ST-016:4000"], ["PW:p3:w1", "p3:ST-016:9000"]]);
  });

  it("falls to a warehouse when the only surplus source was rejected for that destination", () => {
    const result = plan({
      demand: [demand({ pmrId: 1, open: 4_000 })],
      surplus: [surplus(3, 9_000)],
      atp: [stock(1, 4_000)],
      rejected: { warehouseToProject: [], projectToProject: [{ sourceProjectId: 3, destinationProjectId: 10, code: "ST-016" }], projectToWarehouse: [] },
    });
    expect(result.suggestions.map((s) => s.key)).toEqual(["RQ:pmr1", "PW:p3:w1"]);
  });

  it("gives each request its own suggestion even when one source serves several", () => {
    const result = plan({
      demand: [demand({ pmrId: 4, priority: "Low", open: 2_000 }), demand({ pmrId: 2, priority: "High", open: 3_000 }), demand({ pmrId: 4, priority: "Low", open: 1_000, code: "CM-042" })],
      surplus: [surplus(3, 5_000), surplus(3, 1_000, "CM-042")],
    });
    expect(shape(result.suggestions)).toEqual([["RQ:pmr2", "p3:ST-016:3000"], ["RQ:pmr4", "p3:CM-042:1000", "p3:ST-016:2000"]]);
    expect(result.suggestions[1]!.lines).toEqual([
      { materialCode: "CM-042", quantity: 1_000 },
      { materialCode: "ST-016", quantity: 2_000 },
    ]);
  });

  it("offers PR-01's one bag to both requests; the bigger one adds the warehouse (r2 asks 3, PR-03 asks 1)", () => {
    const result = plan({
      demand: [demand({ pmrId: 3, projectId: 2, code: "CM-042", open: 3_000 }), demand({ pmrId: 4, projectId: 3, code: "CM-042", open: 1_000 })],
      surplus: [surplus(1, 1_000, "CM-042")],
      atp: [stock(1, 9_000, "CM-042")],
    });
    expect(shape(result.suggestions)).toEqual([
      ["RQ:pmr3", "p1:CM-042:1000", "w1:CM-042:2000"],
      ["RQ:pmr4", "p1:CM-042:1000"],
    ]);
    expect(result.suggestions[0]!.type).toBe("Combined to Project");
    expect(result.suggestions[0]!.lines).toEqual([{ materialCode: "CM-042", quantity: 3_000 }]);
    expect(result.suggestions[0]!.sources.map((x) => x.type)).toEqual(["Project to Project", "Warehouse to Project"]);
    // Once the bag is committed (surplus 0), card 2 becomes warehouse-only, as the live recompute shows.
    const after = plan({
      demand: [demand({ pmrId: 4, projectId: 3, code: "CM-042", open: 1_000 })],
      surplus: [surplus(1, 0, "CM-042")],
      atp: [stock(1, 7_000, "CM-042")],
    });
    expect(shape(after.suggestions)).toEqual([["RQ:pmr4", "w1:CM-042:1000"]]);
  });

  it("returns only the surplus no open request could use", () => {
    const result = plan({
      demand: [demand({ pmrId: 1, projectId: 10, open: 2_000 })],
      surplus: [surplus(3, 5_000)],
    });
    expect(shape(result.suggestions)).toEqual([["RQ:pmr1", "p3:ST-016:2000"], ["PW:p3:w1", "p3:ST-016:3000"]]);
  });

  it("still offers surplus to another destination after a rejected Project to Project for one", () => {
    const result = plan({
      demand: [demand({ pmrId: 1, projectId: 10, open: 2_000 }), demand({ pmrId: 2, projectId: 11, open: 2_000 })],
      surplus: [surplus(3, 5_000)],
      rejected: { warehouseToProject: [], projectToProject: [{ sourceProjectId: 3, destinationProjectId: 10, code: "ST-016" }], projectToWarehouse: [] },
    });
    expect(shape(result.suggestions)).toEqual([["RQ:pmr2", "p3:ST-016:2000"], ["PW:p3:w1", "p3:ST-016:3000"]]);
    expect(result.shortages).toEqual([{ pmrId: 1, projectId: 10, materialCode: "ST-016", quantity: 2_000 }]);
  });
});

describe("planMovements: surplus no one takes (§3.3)", () => {
  it("returns it to the warehouse that last supplied the project", () => {
    const result = plan({ surplus: [surplus(3, 2_500)], warehouseIds: [1, 2, 3], lastSupplier: [{ projectId: 3, code: "ST-016", warehouseId: 2 }] });
    expect(result.suggestions.map((s) => [s.key, s.warehouseId, s.lines])).toEqual([["PW:p3:w2", 2, [{ materialCode: "ST-016", quantity: 2_500 }]]]);
  });

  it("falls back to the lowest warehouse ID when the project was never supplied that code", () => {
    const result = plan({ surplus: [surplus(3, 1_000)], warehouseIds: [4, 2, 9], lastSupplier: [{ projectId: 3, code: "OTHER", warehouseId: 9 }] });
    expect(result.suggestions.map((s) => s.key)).toEqual(["PW:p3:w2"]);
  });

  it("groups by source project and warehouse, one line per code", () => {
    const result = plan({
      surplus: [surplus(3, 1_000), surplus(3, 2_000, "CM-042"), surplus(5, 4_000)],
      warehouseIds: [1, 2],
      lastSupplier: [{ projectId: 3, code: "CM-042", warehouseId: 2 }],
    });
    expect(result.suggestions.map((s) => [s.key, s.lines.map((l) => `${l.materialCode}:${l.quantity}`)])).toEqual([
      ["PW:p3:w1", ["ST-016:1000"]],
      ["PW:p3:w2", ["CM-042:2000"]],
      ["PW:p5:w1", ["ST-016:4000"]],
    ]);
    expect(result.suggestions.every((s) => s.priority === null && s.reason.kind === "closing" && s.reason.pmrIds.length === 0)).toBe(true);
  });

  it("awaits a decision when a Project to Warehouse rejection exists", () => {
    const result = plan({ surplus: [surplus(3, 2_000), surplus(5, 1_000)], rejected: { warehouseToProject: [], projectToProject: [], projectToWarehouse: [{ sourceProjectId: 3, code: "ST-016" }] } });
    expect(result.awaitingDecision).toEqual([{ projectId: 3, materialCode: "ST-016", quantity: 2_000, reason: "rejected" }]);
    expect(result.suggestions.map((s) => s.key)).toEqual(["PW:p5:w1"]);
  });

  it("awaits a decision, with its reason, when no warehouse exists at all", () => {
    const result = plan({ surplus: [surplus(5, 1_000), surplus(3, 2_000, "CM-042"), surplus(3, 500)], warehouseIds: [] });
    expect(result.suggestions).toEqual([]);
    expect(result.awaitingDecision).toEqual([
      { projectId: 3, materialCode: "CM-042", quantity: 2_000, reason: "no-warehouse" },
      { projectId: 3, materialCode: "ST-016", quantity: 500, reason: "no-warehouse" },
      { projectId: 5, materialCode: "ST-016", quantity: 1_000, reason: "no-warehouse" },
    ]);
  });

  it("ignores empty surplus", () => {
    expect(plan({ surplus: [surplus(3, 0)] })).toEqual({ suggestions: [], shortages: [], awaitingDecision: [] });
  });
});

describe("planMovements: ordering and precision", () => {
  it("sorts suggestions by priority (none last) then key, and lines by code", () => {
    const result = plan({
      demand: [
        demand({ pmrId: 1, projectId: 12, priority: "Low", open: 1_000 }),
        demand({ pmrId: 2, projectId: 11, priority: "Urgent", open: 1_000 }),
        demand({ pmrId: 3, projectId: 10, priority: "Urgent", open: 1_000 }),
        demand({ pmrId: 3, projectId: 10, priority: "Urgent", open: 1_000, code: "AA-1" }),
      ],
      atp: [stock(1, 9_000), stock(1, 9_000, "AA-1")],
      surplus: [surplus(3, 500, "QQ-9")],
    });
    expect(result.suggestions.map((s) => s.key)).toEqual(["RQ:pmr2", "RQ:pmr3", "RQ:pmr1", "PW:p3:w1"]);
    expect(result.suggestions[1]!.lines.map((l) => l.materialCode)).toEqual(["AA-1", "ST-016"]);
  });

  it("is deterministic: the order of the input does not matter", () => {
    const input = {
      demand: [demand({ pmrId: 1, open: 3_000 }), demand({ pmrId: 2, projectId: 11, open: 3_000 }), demand({ pmrId: 3, projectId: 12, priority: "High", open: 3_000 })],
      atp: [stock(2, 4_000), stock(1, 4_000)],
      surplus: [surplus(3, 2_000), surplus(4, 2_000)],
    };
    const reversed = { ...input, demand: [...input.demand].reverse(), atp: [...input.atp].reverse(), surplus: [...input.surplus].reverse() };
    expect(plan(reversed)).toEqual(plan(input));
  });

  it("keeps three-decimal quantities exact", () => {
    const result = plan({ demand: [demand({ pmrId: 1, open: toQty("0.3") }), demand({ pmrId: 2, projectId: 11, open: toQty("0.001") })], atp: [stock(1, toQty("0.1") + toQty("0.2"))] });
    expect(result.suggestions.map((s) => s.lines[0]!.quantity)).toEqual([300]);
    expect(result.shortages).toEqual([{ pmrId: 2, projectId: 11, materialCode: "ST-016", quantity: 1 }]);
  });

  it("never plans more than the stock holds", () => {
    const result = plan({
      demand: Array.from({ length: 6 }, (_, i) => demand({ pmrId: i + 1, projectId: 20 + i, open: 1_333 })),
      atp: [stock(1, 5_000), stock(2, 2_000)],
    });
    const planned = result.suggestions.reduce((sum, s) => sum + s.lines[0]!.quantity, 0);
    const short = result.shortages.reduce((sum, s) => sum + s.quantity, 0);
    expect(planned).toBe(7_000);
    expect(planned + short).toBe(6 * 1_333);
  });
});

describe("fifoCoverage (§2)", () => {
  const lines = [{ pmrId: 1, requested: 5_000 }, { pmrId: 2, requested: 4_000 }, { pmrId: 3, requested: 6_000 }];

  it("pours inbound into the lines in order, each taking at most what it asked", () => {
    expect([...fifoCoverage(lines, 11_000)]).toEqual([[1, 5_000], [2, 4_000], [3, 2_000]]);
    expect([...fifoCoverage(lines, 3_000)]).toEqual([[1, 3_000], [2, 0], [3, 0]]);
    expect([...fifoCoverage(lines, 0)].map(([, q]) => q)).toEqual([0, 0, 0]);
  });

  it("never over-covers when more arrives than was asked", () => {
    expect([...fifoCoverage(lines, 99_000)].map(([, q]) => q)).toEqual([5_000, 4_000, 6_000]);
  });
});

describe("computeCoverage: covered versus delivered", () => {
  const request = (pmrId: number, requestedOn: string, requested: number, over: Partial<RequestLine> = {}): RequestLine => ({ pmrId, projectId: 10, code: "ST-016", requested, requestedOn, ...over });
  const inbound = (quantity: number, date: string, status: InboundLine["status"], over: Partial<InboundLine> = {}): InboundLine => ({ projectId: 10, code: "ST-016", quantity, date, status, ...over });

  it("counts Approved and Completed as covered, only Completed as delivered", () => {
    const result = computeCoverage([request(1, "2026-02-01", 10_000)], [inbound(4_000, "2026-02-02", "Approved"), inbound(3_000, "2026-02-03", "Completed")]);
    expect(result.get("1|ST-016")).toEqual({ covered: 7_000, delivered: 3_000 });
  });

  it("pours first-in-first-out by request date then ID", () => {
    const result = computeCoverage(
      [request(9, "2026-02-05", 5_000), request(2, "2026-02-01", 5_000), request(3, "2026-02-01", 5_000)],
      [inbound(12_000, "2026-02-06", "Completed")],
    );
    expect([2, 3, 9].map((id) => result.get(`${id}|ST-016`))).toEqual([
      { covered: 5_000, delivered: 5_000 },
      { covered: 5_000, delivered: 5_000 },
      { covered: 2_000, delivered: 2_000 },
    ]);
  });

  it("ignores inbound dated before the project's earliest request for the code", () => {
    const result = computeCoverage([request(1, "2026-02-10", 5_000)], [inbound(5_000, "2026-02-09", "Completed"), inbound(2_000, "2026-02-10", "Completed")]);
    expect(result.get("1|ST-016")).toEqual({ covered: 2_000, delivered: 2_000 });
  });

  it("keeps projects and codes apart", () => {
    const result = computeCoverage(
      [request(1, "2026-02-01", 5_000), request(2, "2026-02-01", 5_000, { projectId: 11 }), request(3, "2026-02-01", 5_000, { code: "CM-042" })],
      [inbound(5_000, "2026-02-02", "Completed", { projectId: 11 })],
    );
    expect(result.get("1|ST-016")).toEqual({ covered: 0, delivered: 0 });
    expect(result.get("2|ST-016")).toEqual({ covered: 5_000, delivered: 5_000 });
    expect(result.get("3|CM-042")).toEqual({ covered: 0, delivered: 0 });
  });

  it("lets a delivered older request pass what is left to the newer one", () => {
    const result = computeCoverage([request(1, "2026-02-01", 4_000), request(2, "2026-02-02", 4_000)], [inbound(6_000, "2026-02-03", "Completed")]);
    expect(result.get("1|ST-016")).toEqual({ covered: 4_000, delivered: 4_000 });
    expect(result.get("2|ST-016")).toEqual({ covered: 2_000, delivered: 2_000 });
  });
});

describe("nextRequestStatus (§5, monotonic)", () => {
  const line = (requested: number, covered: number, delivered: number) => ({ requested, covered, delivered });

  it("fulfils a request when every line is delivered", () => {
    expect(nextRequestStatus("Pending", [line(5_000, 5_000, 5_000), line(1_000, 2_000, 1_000)])).toBe("Fulfilled");
    expect(nextRequestStatus("Approved", [line(5_000, 5_000, 5_000)])).toBe("Fulfilled");
  });

  it("approves a Pending request when every line is covered but not all delivered", () => {
    expect(nextRequestStatus("Pending", [line(5_000, 5_000, 0), line(1_000, 1_000, 1_000)])).toBe("Approved");
  });

  it("leaves a request alone when any line falls short, and never downgrades", () => {
    expect(nextRequestStatus("Pending", [line(5_000, 5_000, 0), line(1_000, 999, 0)])).toBeNull();
    expect(nextRequestStatus("Approved", [line(5_000, 5_000, 0)])).toBeNull();
    expect(nextRequestStatus("Approved", [line(5_000, 0, 0)])).toBeNull();
  });

  it("never touches a Rejected or Fulfilled request", () => {
    expect(nextRequestStatus("Rejected", [line(5_000, 5_000, 5_000)])).toBeNull();
    expect(nextRequestStatus("Fulfilled", [line(5_000, 0, 0)])).toBeNull();
  });
});
