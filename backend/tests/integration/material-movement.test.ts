// Automatic material movement (plan §10): the live suggestion queue, the admin's Approve/Reject,
// the stock that moves on completion and the request status that follows. PostgreSQL integration:
// runs against TEST_DATABASE_URL only, through the shared fixtures; only rows are written.
import { and, eq } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/config/database.js";
import {
  clientQuotation,
  materialTransfer,
  project,
  projectMaterialRequest,
  projectMaterialRequestsMaterial,
  projectStock,
  transferredMaterials,
  transferringDetails,
  warehouse,
  warehouseMaterial,
} from "../../src/db/index.js";
import { localIsoDate } from "../../src/shared/utils/dates.js";
import { ORIGIN, account, openTestDatabase, resetDatabase, signIn, testDatabaseUrl, type Fixtures, type TestApp } from "./admin-fixtures.js";

const SUGGESTIONS = "/api/v1/material-movements/suggestions";
const DECISION = "/api/v1/material-movements/suggestions/decision";
type Line = { materialCode: string; quantity: number };
type Source = { type: string; sourceProjectId: number | null; warehouseId: number | null; lines: Line[] };
type Suggestion = { key: string; type: string; warehouseId: number | null; sourceProjectId: number | null; sources: Source[]; lines: Line[]; priority: string | null; reason: { kind: string; pmrIds: number[]; projectId?: number } };

/** The server's local day, as the API dates requests; the planner reads MTdate in the same local day. */
const today = localIsoDate();
const inDays = (n: number) => localIsoDate(new Date(Date.now() + n * 86_400_000));

describe.skipIf(!testDatabaseUrl)("Automatic material movement (PostgreSQL integration)", () => {
  let db: Database;
  let app: TestApp;
  let ids: Fixtures;
  let quotationSeed = 0;

  beforeAll(() => {
    db = openTestDatabase();
  });

  afterAll(async () => {
    await db?.$client.end();
  });

  beforeEach(async () => {
    ({ app, ids } = await resetDatabase(db));
    quotationSeed = 0;
  });

  async function as(email: string) {
    const agent = await signIn(app, email);
    return {
      get: (path: string) => agent.get(path),
      post: (path: string, body: object) => agent.post(path).set("Origin", ORIGIN).send(body),
      patch: (path: string, body: object) => agent.patch(path).set("Origin", ORIGIN).send(body),
    };
  }

  /** A project led by the fixture engineer (a new quotation each, as the schema wants one per project). */
  async function addProject(name: string, status = "In progress") {
    quotationSeed += 1;
    const [quote] = await db
      .insert(clientQuotation)
      .values({ CQissue_date: "2026-01-02", CQvalid_until_date: "2026-02-02", CQproposed_total_amount: "100.00", QCdecision_status: "Accepted", Admin_id: ids.admin, Work_request_id: ids.workRequest })
      .returning({ id: clientQuotation.CQ_ID });
    const [created] = await db
      .insert(project)
      .values({ Pname: `${name}${quotationSeed}`, Plocation: "Cairo", Papproved_budget: "10.00", Pstatus: status, Pstart_date: "2026-01-10", Ptarget_date: "2026-12-30", Leader_eng_id: ids.engineer, Assignment_date: "2026-01-10", Client_quotation_id: quote!.id })
      .returning({ id: project.P_ID });
    return created!.id;
  }

  async function addRequest(projectId: number, items: [string, number][], priority = "Normal", neededBy = inDays(10), requestedOn = today) {
    const [pmr] = await db
      .insert(projectMaterialRequest)
      .values({ PMRstatus: "Pending", PMRpriority: priority, PMRdate: requestedOn, PMRneeded_by_date: neededBy, Project_ID: projectId })
      .returning({ id: projectMaterialRequest.PMR_ID });
    await db.insert(projectMaterialRequestsMaterial).values(items.map(([code, qty]) => ({ Project_material_request_id: pmr!.id, Material_code: code, Quantity: qty.toFixed(3) })));
    return pmr!.id;
  }

  async function addWarehouse(name: string) {
    const [created] = await db.insert(warehouse).values({ WARname: name, WARaddress: "Giza", WARcapacity: "100.000", WARphone: null }).returning({ id: warehouse.WAR_ID });
    return created!.id;
  }
  const addWarehouseStock = (qty: number, code = "ST-016", warehouseId = ids.warehouse) =>
    db.insert(warehouseMaterial).values({ Warehouse_id: warehouseId, Material_code: code, Available_Quantity: qty.toFixed(3) });
  const addProjectStock = (projectId: number, allocated: number, consumed = 0, code = "ST-016") =>
    db.insert(projectStock).values({ Project_ID: projectId, Material_code: code, Allocated_Quantity: allocated.toFixed(3), Consumed_Quantity: consumed.toFixed(3) });

  const warehouseQty = async (code = "ST-016", warehouseId = ids.warehouse) =>
    Number((await db.select().from(warehouseMaterial).where(and(eq(warehouseMaterial.Warehouse_id, warehouseId), eq(warehouseMaterial.Material_code, code))))[0]?.Available_Quantity ?? 0);
  const allocated = async (projectId: number, code = "ST-016") =>
    Number((await db.select().from(projectStock).where(and(eq(projectStock.Project_ID, projectId), eq(projectStock.Material_code, code))))[0]?.Allocated_Quantity ?? 0);
  const pmrStatus = async (pmrId: number) => (await db.select().from(projectMaterialRequest).where(eq(projectMaterialRequest.PMR_ID, pmrId)))[0]!.PMRstatus;

  async function suggestions(who: Awaited<ReturnType<typeof as>>) {
    const res = await who.get(SUGGESTIONS);
    expect(res.status).toBe(200);
    return res.body as { suggestions: Suggestion[]; shortages: { pmrId: number; projectId: number; materialCode: string; quantity: number }[]; awaitingDecision: { projectId: number; materialCode: string; quantity: number; reason: string }[] };
  }

  const decide = (who: Awaited<ReturnType<typeof as>>, s: Suggestion, decision: "Approve" | "Reject") => who.post(DECISION, { key: s.key, decision, lines: s.lines, sources: s.sources.map(({ sourceProjectId, warehouseId, lines }) => ({ sourceProjectId, warehouseId, lines })) });
  const complete = (who: Awaited<ReturnType<typeof as>>, mtId: number) => who.patch(`/api/v1/material-transfers/${mtId}/status`, { status: "Completed" });
  const closeProject = (projectId: number) => as("admin@wasla.test").then((a) => a.patch(`/api/v1/projects/${projectId}`, { status: "Completed" }));

  /** The one request line of a request, as the Material Admin's list shows it. */
  async function line(pmrId: number, code = "ST-016") {
    const list = (await (await as("material@wasla.test")).get("/api/v1/project-material-requests")).body.items as { id: number; status: string; items: Record<string, unknown>[] }[];
    return list.find((r) => r.id === pmrId)!.items.find((i) => i.materialCode === code)!;
  }

  describe("1. a request with stock becomes one suggestion, for the right admins only", () => {
    it("suggests one Warehouse to Project movement", async () => {
      const pmr = await addRequest(ids.projects[0], [["ST-016", 10]], "High");
      await addWarehouseStock(25);
      const material = await as("material@wasla.test");
      const queue = await suggestions(material);
      expect(queue).toEqual({
        suggestions: [
          {
            key: `RQ:pmr${pmr}`,
            type: "Warehouse to Project",
            sourceProjectId: null,
            destinationProjectId: ids.projects[0],
            warehouseId: ids.warehouse,
            sources: [{ type: "Warehouse to Project", sourceProjectId: null, warehouseId: ids.warehouse, lines: [{ materialCode: "ST-016", quantity: 10 }] }],
            lines: [{ materialCode: "ST-016", quantity: 10 }],
            reason: { kind: "request", pmrIds: [pmr] },
            priority: "High",
          },
        ],
        shortages: [],
        awaitingDecision: [],
      });
      expect(await suggestions(await as("admin@wasla.test"))).toEqual(queue);
    });

    it("refuses everyone but the Super Admin and Material Admin", async () => {
      await addWorker();
      for (const email of ["finance@wasla.test", "supplier@wasla.test", "client@wasla.test", "eng@wasla.test", "worker@wasla.test"]) {
        const who = await as(email);
        expect((await who.get(SUGGESTIONS)).status, email).toBe(403);
        expect((await who.post(DECISION, { key: "PW:p1:w1", decision: "Approve", lines: [{ materialCode: "ST-016", quantity: 1 }], sources: [] })).status, email).toBe(403);
      }
      expect((await request(app).get(SUGGESTIONS)).status).toBe(401);
      expect((await request(app).post(DECISION).set("Origin", ORIGIN).send({})).status).toBe(401);
    });

    it("closes the engineer's transfer list too (D5)", async () => {
      expect((await (await as("eng@wasla.test")).get("/api/v1/material-transfers")).status).toBe(403);
      expect((await (await as("material@wasla.test")).get("/api/v1/material-transfers")).status).toBe(200);
    });

    it("validates the decision body, and answers 404 for a movement that is not suggested", async () => {
      const material = await as("material@wasla.test");
      const oneLine = [{ materialCode: "ST-016", quantity: 1 }];
      const good = { key: "PW:p1:w1", decision: "Approve", lines: oneLine, sources: [{ sourceProjectId: null, warehouseId: 1, lines: oneLine }] };
      for (const bad of [{ ...good, decision: "Maybe" }, { ...good, extra: 1 }, { ...good, lines: [] }, { ...good, key: "" }, { ...good, lines: [{ materialCode: "ST-016", quantity: 0 }] }, { ...good, lines: [{ materialCode: "ST-016", quantity: 1.0005 }] }, { ...good, sources: [] }, { ...good, sources: [{ sourceProjectId: null, warehouseId: 1, lines: [] }] }, { ...good, sources: [{ warehouseId: 1, lines: oneLine }] }]) {
        expect((await material.post(DECISION, bad)).status, JSON.stringify(bad)).toBe(422);
      }
      const missing = await material.post(DECISION, good);
      expect([missing.status, missing.body.code]).toEqual([404, "SUGGESTION_NOT_FOUND"]);
    });
  });

  async function addWorker() {
    await account(db, "worker@wasla.test", { role: "Worker", salary: 300, skills: "Formwork", availability: true });
  }

  describe("2. approve, then complete", () => {
    it("records an Approved transfer by the approver, moves nothing, and covers the request", async () => {
      const pmr = await addRequest(ids.projects[0], [["ST-016", 10]]);
      await addWarehouseStock(25);
      const material = await as("material@wasla.test");
      const [suggestion] = (await suggestions(material)).suggestions;

      const approved = await decide(material, suggestion!, "Approve");
      expect(approved.status).toBe(201);
      expect(approved.body.transfers).toHaveLength(1);
      expect(approved.body.transfers[0]).toMatchObject({
        status: "Approved",
        type: "Warehouse to Project",
        adminId: ids.materialAdmin,
        details: { sourceProjectId: null, destinationProjectId: ids.projects[0], involvedWarehouseId: ids.warehouse },
        items: [{ materialCode: "ST-016", quantity: 10 }],
      });
      expect(await warehouseQty()).toBe(25);
      expect((await suggestions(material)).suggestions).toEqual([]);
      expect(await pmrStatus(pmr)).toBe("Approved");
      expect(await line(pmr)).toMatchObject({ coveredQuantity: 10, deliveredQuantity: 0, shortageQuantity: 0 });

      // The same approval cannot be repeated: the movement is already recorded.
      expect((await decide(material, suggestion!, "Approve")).status).toBe(404);
    });

    it("moves the stock exactly once on completion and fulfils the request", async () => {
      const pmr = await addRequest(ids.projects[0], [["ST-016", 10]]);
      await addWarehouseStock(25);
      const material = await as("material@wasla.test");
      const approved = await decide(material, (await suggestions(material)).suggestions[0]!, "Approve");

      expect((await complete(material, approved.body.transfers[0].id)).body.status).toBe("Completed");
      expect([await warehouseQty(), await allocated(ids.projects[0])]).toEqual([15, 10]);
      expect(await pmrStatus(pmr)).toBe("Fulfilled");
      expect(await line(pmr)).toMatchObject({ coveredQuantity: 10, deliveredQuantity: 10, shortageQuantity: 0 });

      expect((await complete(material, approved.body.transfers[0].id)).status).toBe(409);
      expect([await warehouseQty(), await allocated(ids.projects[0])]).toEqual([15, 10]);
      expect((await suggestions(material)).suggestions).toEqual([]);
    });

    it("lets the engineer see covered and delivered on their own request lines", async () => {
      const pmr = await addRequest(ids.projects[0], [["ST-016", 10]]);
      await addWarehouseStock(25);
      const material = await as("material@wasla.test");
      await decide(material, (await suggestions(material)).suggestions[0]!, "Approve");
      const mine = (await (await as("eng@wasla.test")).get("/api/v1/project-material-requests")).body.items;
      expect(mine.map((r: { id: number; status: string }) => [r.id, r.status])).toEqual([[pmr, "Approved"]]);
      expect(mine[0].items[0]).toEqual({ materialCode: "ST-016", quantity: 10, coveredQuantity: 10, deliveredQuantity: 0, shortageQuantity: 0 });
    });

    it("keeps a request Pending until every line is covered", async () => {
      const pmr = await addRequest(ids.projects[0], [["ST-016", 10], ["CM-042", 5]]);
      await addWarehouseStock(25);
      const material = await as("material@wasla.test");
      const queue = await suggestions(material);
      expect(queue.suggestions).toHaveLength(1);
      expect(queue.suggestions[0]!.lines).toEqual([{ materialCode: "ST-016", quantity: 10 }]);
      expect(queue.shortages).toEqual([{ pmrId: pmr, projectId: ids.projects[0], materialCode: "CM-042", quantity: 5 }]);
      const approved = await decide(material, queue.suggestions[0]!, "Approve");
      await complete(material, approved.body.transfers[0].id);
      expect(await pmrStatus(pmr)).toBe("Pending");
      expect(await line(pmr, "ST-016")).toMatchObject({ coveredQuantity: 10, deliveredQuantity: 10 });
      expect(await line(pmr, "CM-042")).toMatchObject({ coveredQuantity: 0, shortageQuantity: 5 });
    });

    it("reserves what a Pending manual transfer holds, so it is not suggested twice", async () => {
      const pmr = await addRequest(ids.projects[0], [["ST-016", 10]]);
      await addWarehouseStock(12);
      const material = await as("material@wasla.test");
      const manual = await material.post("/api/v1/material-transfers", { type: "Warehouse to Project", involvedWarehouseId: ids.warehouse, destinationProjectId: ids.projects[0], items: [{ materialCode: "ST-016", quantity: 4 }] });
      expect(manual.status).toBe(201);
      // Pending is committed stock but not yet inbound: the request is still open, the warehouse has 8 free.
      const queue = await suggestions(material);
      expect(queue.suggestions.map((s) => s.lines)).toEqual([[{ materialCode: "ST-016", quantity: 8 }]]);
      expect(queue.shortages).toEqual([{ pmrId: pmr, projectId: ids.projects[0], materialCode: "ST-016", quantity: 2 }]);
    });
  });

  describe("3. competing requests", () => {
    it("serves the higher priority and shows the other a shortage", async () => {
      const gamma = await addProject("Gamma");
      const normal = await addRequest(gamma, [["ST-016", 8]], "Normal");
      const urgent = await addRequest(ids.projects[0], [["ST-016", 8]], "Urgent");
      await addWarehouseStock(10);
      const material = await as("material@wasla.test");
      const queue = await suggestions(material);

      expect(queue.suggestions.map((s) => [s.key, s.lines[0]!.quantity, s.priority])).toEqual([
        [`RQ:pmr${urgent}`, 8, "Urgent"],
        [`RQ:pmr${normal}`, 2, "Normal"],
      ]);
      expect(queue.shortages).toEqual([{ pmrId: normal, projectId: gamma, materialCode: "ST-016", quantity: 6 }]);
      expect(await line(normal)).toMatchObject({ coveredQuantity: 0, shortageQuantity: 6 });
      expect(await line(urgent)).toMatchObject({ shortageQuantity: 0 });
    });

    it("breaks a priority tie by the earlier needed-by date", async () => {
      const gamma = await addProject("Gamma");
      const later = await addRequest(gamma, [["ST-016", 8]], "High", inDays(20));
      const sooner = await addRequest(ids.projects[0], [["ST-016", 8]], "High", inDays(5));
      await addWarehouseStock(8);
      const queue = await suggestions(await as("material@wasla.test"));
      expect(queue.suggestions.map((s) => s.reason.pmrIds)).toEqual([[sooner]]);
      expect(queue.shortages.map((s) => s.pmrId)).toEqual([later]);
    });

    it("splits one request across warehouses when none holds enough", async () => {
      const north = await addWarehouse("North");
      const pmr = await addRequest(ids.projects[0], [["ST-016", 10]]);
      await addWarehouseStock(4);
      await addWarehouseStock(7, "ST-016", north);
      const queue = await suggestions(await as("material@wasla.test"));
      // One card for the request, drawing on both warehouses.
      expect(queue.suggestions.map((s) => [s.key, s.type, s.lines[0]!.quantity, s.sources.map((x) => [x.warehouseId, x.lines[0]!.quantity])])).toEqual([
        [`RQ:pmr${pmr}`, "Combined to Project", 10, [[ids.warehouse, 3], [north, 7]]],
      ]);
    });
  });

  describe("4. closing a project with surplus", () => {
    /** Gamma holds 10 (2 consumed) and is closed; Alpha asks for 5. Surplus 8: 5 go to Alpha, 3 back. */
    async function closedGammaAndAlphaRequest() {
      const gamma = await addProject("Gamma");
      await addProjectStock(gamma, 10, 2);
      const pmr = await addRequest(ids.projects[0], [["ST-016", 5]], "High");
      expect((await closeProject(gamma)).status).toBe(200);
      return { gamma, pmr };
    }

    it("suggests Project to Project for the need and Project to Warehouse for the remainder", async () => {
      const { gamma, pmr } = await closedGammaAndAlphaRequest();
      const queue = await suggestions(await as("material@wasla.test"));
      expect(queue.suggestions).toEqual([
        {
          key: `RQ:pmr${pmr}`,
          type: "Project to Project",
          sourceProjectId: gamma,
          destinationProjectId: ids.projects[0],
          warehouseId: null,
          sources: [{ type: "Project to Project", sourceProjectId: gamma, warehouseId: null, lines: [{ materialCode: "ST-016", quantity: 5 }] }],
          lines: [{ materialCode: "ST-016", quantity: 5 }],
          reason: { kind: "request", pmrIds: [pmr] },
          priority: "High",
        },
        {
          key: `PW:p${gamma}:w${ids.warehouse}`,
          type: "Project to Warehouse",
          sourceProjectId: gamma,
          destinationProjectId: null,
          warehouseId: ids.warehouse,
          sources: [{ type: "Project to Warehouse", sourceProjectId: gamma, warehouseId: ids.warehouse, lines: [{ materialCode: "ST-016", quantity: 3 }] }],
          lines: [{ materialCode: "ST-016", quantity: 3 }],
          reason: { kind: "closing", projectId: gamma, pmrIds: [] },
          priority: null,
        },
      ]);
    });

    it("moves the surplus when both movements are approved and completed", async () => {
      const { gamma, pmr } = await closedGammaAndAlphaRequest();
      const material = await as("material@wasla.test");
      for (const s of (await suggestions(material)).suggestions) {
        const approved = await decide(material, s, "Approve");
        expect(approved.status, s.key).toBe(201);
        expect((await complete(material, approved.body.transfers[0].id)).body.status, s.key).toBe("Completed");
      }
      expect([await allocated(gamma), await allocated(ids.projects[0]), await warehouseQty()]).toEqual([2, 5, 3]);
      expect(await pmrStatus(pmr)).toBe("Fulfilled");
      expect(await suggestions(material)).toEqual({ suggestions: [], shortages: [], awaitingDecision: [] });
    });

    it("approves a combined suggestion as one Approved transfer per source", async () => {
      const gamma = await addProject("Gamma");
      await addProjectStock(gamma, 3, 2);
      const pmr = await addRequest(ids.projects[0], [["ST-016", 3]]);
      await addWarehouseStock(20);
      await closeProject(gamma);
      const material = await as("material@wasla.test");
      const [combined] = (await suggestions(material)).suggestions;
      expect([combined!.key, combined!.type, combined!.lines]).toEqual([`RQ:pmr${pmr}`, "Combined to Project", [{ materialCode: "ST-016", quantity: 3 }]]);

      const approved = await decide(material, combined!, "Approve");
      expect(approved.status).toBe(201);
      expect(approved.body.transfers).toHaveLength(2);
      expect(approved.body.transfers[0]).toMatchObject({ status: "Approved", type: "Project to Project", details: { sourceProjectId: gamma, destinationProjectId: ids.projects[0] }, items: [{ materialCode: "ST-016", quantity: 1 }] });
      expect(approved.body.transfers[1]).toMatchObject({ status: "Approved", type: "Warehouse to Project", details: { involvedWarehouseId: ids.warehouse, destinationProjectId: ids.projects[0] }, items: [{ materialCode: "ST-016", quantity: 2 }] });
      expect(await pmrStatus(pmr)).toBe("Approved");
    });

    it("offers one surplus bag to two requests, and the second card changes once the first is approved", async () => {
      const gamma = await addProject("Gamma");
      const delta = await addProject("Delta");
      await addProjectStock(gamma, 3, 2);
      const big = await addRequest(ids.projects[0], [["ST-016", 3]]);
      const small = await addRequest(delta, [["ST-016", 1]]);
      await addWarehouseStock(20);
      await closeProject(gamma);
      const material = await as("material@wasla.test");
      const seen = (await suggestions(material)).suggestions;
      const sourcesOf = (s: Suggestion) => s.sources.map((x) => [x.sourceProjectId ?? `w${x.warehouseId}`, x.lines[0]!.quantity]);
      expect(seen.map((s) => [s.key, sourcesOf(s)])).toEqual([
        [`RQ:pmr${big}`, [[gamma, 1], [`w${ids.warehouse}`, 2]]],
        [`RQ:pmr${small}`, [[gamma, 1]]],
      ]);

      const first = await decide(material, seen[0]!, "Approve");
      expect(first.body.transfers.map((t: { type: string }) => t.type)).toEqual(["Project to Project", "Warehouse to Project"]);
      // The bag is committed: the other request is now served by the warehouse alone.
      const after = (await suggestions(material)).suggestions;
      expect(after.map((s) => [s.key, s.type, sourcesOf(s)])).toEqual([[`RQ:pmr${small}`, "Warehouse to Project", [[`w${ids.warehouse}`, 1]]]]);

      // Approving the card as it was first shown is refused.
      const stale = await decide(material, seen[1]!, "Approve");
      expect([stale.status, stale.body.code]).toEqual([409, "SUGGESTION_CHANGED"]);
      expect((await db.select().from(materialTransfer)).length).toBe(2);
    });

    it("returns to the warehouse that last supplied the project", async () => {
      const north = await addWarehouse("North");
      const gamma = await addProject("Gamma");
      await addProjectStock(gamma, 4);
      const [supply] = await db.insert(materialTransfer).values({ MTdate: new Date("2026-02-01T10:00:00Z"), MTstatus: "Completed", MTtype: "Warehouse to Project", Admin_id: ids.admin }).returning({ id: materialTransfer.MT_ID });
      await db.insert(transferringDetails).values({ Material_transfer_ID: supply!.id, Source_project: null, Destination_project: gamma, Involved_warehouse_id: north });
      await db.insert(transferredMaterials).values({ Material_transfer_ID: supply!.id, Material_code: "ST-016", Quantity: "4.000" });
      await closeProject(gamma);
      const queue = await suggestions(await as("material@wasla.test"));
      expect(queue.suggestions.map((s) => s.key)).toEqual([`PW:p${gamma}:w${north}`]);
    });
  });

  describe("5. rejecting", () => {
    it("offers the warehouse instead after a Project to Project rejection, and records the rejector", async () => {
      const gamma = await addProject("Gamma");
      await addProjectStock(gamma, 10, 2);
      const pmr = await addRequest(ids.projects[0], [["ST-016", 5]]);
      await addWarehouseStock(20);
      await closeProject(gamma);
      const material = await as("material@wasla.test");
      const before = (await suggestions(material)).suggestions;
      expect(before.map((s) => s.type)).toEqual(["Project to Project", "Project to Warehouse"]);

      const rejected = await decide(material, before[0]!, "Reject");
      expect(rejected.status).toBe(201);
      expect(rejected.body.transfers[0]).toMatchObject({ status: "Rejected", type: "Project to Project", adminId: ids.materialAdmin });
      expect(await allocated(gamma)).toBe(10);

      const after = await suggestions(material);
      expect(after.suggestions.map((s) => [s.key, s.lines[0]!.quantity])).toEqual([
        [`RQ:pmr${pmr}`, 5],
        [`PW:p${gamma}:w${ids.warehouse}`, 8],
      ]);
      expect(await pmrStatus(pmr)).toBe("Pending");
    });

    it("offers the next warehouse after a Warehouse to Project rejection", async () => {
      const north = await addWarehouse("North");
      const pmr = await addRequest(ids.projects[0], [["ST-016", 5]]);
      await addWarehouseStock(9);
      await addWarehouseStock(6, "ST-016", north);
      const material = await as("material@wasla.test");
      const first = (await suggestions(material)).suggestions[0]!;
      expect([first.key, first.warehouseId]).toEqual([`RQ:pmr${pmr}`, ids.warehouse]);
      await decide(material, first, "Reject");
      expect((await suggestions(material)).suggestions.map((s) => [s.key, s.warehouseId])).toEqual([[`RQ:pmr${pmr}`, north]]);
    });

    it("keeps surplus awaiting a decision after a Project to Warehouse rejection", async () => {
      const gamma = await addProject("Gamma");
      await addProjectStock(gamma, 6, 1);
      await closeProject(gamma);
      const material = await as("material@wasla.test");
      const [suggestion] = (await suggestions(material)).suggestions;
      await decide(material, suggestion!, "Reject");
      expect(await suggestions(material)).toEqual({ suggestions: [], shortages: [], awaitingDecision: [{ projectId: gamma, materialCode: "ST-016", quantity: 5, reason: "rejected" }] });
    });

    it("stops suggesting a request an administrator rejected", async () => {
      const pmr = await addRequest(ids.projects[0], [["ST-016", 5]]);
      await addWarehouseStock(9);
      const material = await as("material@wasla.test");
      expect((await material.patch(`/api/v1/project-material-requests/${pmr}/status`, { status: "Rejected" })).body.status).toBe("Rejected");
      expect(await suggestions(material)).toEqual({ suggestions: [], shortages: [], awaitingDecision: [] });
    });
  });

  describe("6. reopening", () => {
    it("removes a project's surplus suggestions, and closing again brings them back", async () => {
      const gamma = await addProject("Gamma");
      await addProjectStock(gamma, 6, 1);
      await closeProject(gamma);
      const material = await as("material@wasla.test");
      expect((await suggestions(material)).suggestions.map((s) => s.key)).toEqual([`PW:p${gamma}:w${ids.warehouse}`]);

      // A completed project cannot be reopened through the API (409), so the fixture reopens it directly.
      expect((await (await as("admin@wasla.test")).patch(`/api/v1/projects/${gamma}`, { status: "In progress" })).status).toBe(409);
      await db.update(project).set({ Pstatus: "In progress" }).where(eq(project.P_ID, gamma));
      expect((await suggestions(material)).suggestions).toEqual([]);

      await closeProject(gamma);
      expect((await suggestions(material)).suggestions.map((s) => s.key)).toEqual([`PW:p${gamma}:w${ids.warehouse}`]);
    });

    it("does not count a movement already approved twice when the project is closed again", async () => {
      const gamma = await addProject("Gamma");
      await addProjectStock(gamma, 6, 1);
      await closeProject(gamma);
      const material = await as("material@wasla.test");
      await decide(material, (await suggestions(material)).suggestions[0]!, "Approve");
      await db.update(project).set({ Pstatus: "In progress" }).where(eq(project.P_ID, gamma));
      // Its approved return is open work, so the API would refuse to close it; the fixture closes it directly.
      await db.update(project).set({ Pstatus: "Completed" }).where(eq(project.P_ID, gamma));
      expect((await suggestions(material)).suggestions).toEqual([]);
    });
  });

  describe("7. concurrent and stale decisions", () => {
    it("lets exactly one of two simultaneous approvals through", async () => {
      const pmr = await addRequest(ids.projects[0], [["ST-016", 10]]);
      await addWarehouseStock(25);
      const first = await as("material@wasla.test");
      const second = await as("admin@wasla.test");
      const [suggestion] = (await suggestions(first)).suggestions;

      const results = await Promise.all([decide(first, suggestion!, "Approve"), decide(second, suggestion!, "Approve")]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 404]);
      // The loser sees the movement already recorded; its code says so.
      expect(results.find((r) => r.status !== 201)!.body.code).toBe("SUGGESTION_NOT_FOUND");
      const transfers = await db.select().from(materialTransfer);
      expect(transfers).toHaveLength(1);
      expect(await pmrStatus(pmr)).toBe("Approved");
    });

    it("answers 409 SUGGESTION_CHANGED when the lines the admin saw are stale", async () => {
      await addRequest(ids.projects[0], [["ST-016", 10]]);
      await addWarehouseStock(12);
      const material = await as("material@wasla.test");
      const [seen] = (await suggestions(material)).suggestions;
      expect(seen!.lines[0]!.quantity).toBe(10);

      // Someone books 4 of the warehouse's stock by hand: the same suggestion now offers only 8.
      expect((await material.post("/api/v1/material-transfers", { type: "Warehouse to Project", involvedWarehouseId: ids.warehouse, destinationProjectId: ids.projects[0], items: [{ materialCode: "ST-016", quantity: 4 }] })).status).toBe(201);
      const stale = await decide(material, seen!, "Approve");
      expect([stale.status, stale.body.code]).toEqual([409, "SUGGESTION_CHANGED"]);
      expect(await db.select().from(materialTransfer)).toHaveLength(1);
    });

    it("answers 409 SUGGESTION_CHANGED when the sources the admin saw are stale", async () => {
      await addRequest(ids.projects[0], [["ST-016", 10]]);
      await addWarehouseStock(12);
      const material = await as("material@wasla.test");
      const [seen] = (await suggestions(material)).suggestions;
      const body = { key: seen!.key, decision: "Approve", lines: seen!.lines };
      const split = [{ sourceProjectId: null, warehouseId: ids.warehouse, lines: [{ materialCode: "ST-016", quantity: 4 }] }, { sourceProjectId: null, warehouseId: ids.warehouse + 1, lines: [{ materialCode: "ST-016", quantity: 6 }] }];
      const stale = await material.post(DECISION, { ...body, sources: split });
      expect([stale.status, stale.body.code]).toEqual([409, "SUGGESTION_CHANGED"]);
      expect(await db.select().from(materialTransfer)).toHaveLength(0);
    });

    it("never lets two simultaneous manual transfers hold more than the warehouse has", async () => {
      await addWarehouseStock(10);
      const a = await as("material@wasla.test");
      const b = await as("admin@wasla.test");
      const body = { type: "Warehouse to Project", involvedWarehouseId: ids.warehouse, destinationProjectId: ids.projects[0], items: [{ materialCode: "ST-016", quantity: 7 }] };
      const results = await Promise.all([a.post("/api/v1/material-transfers", body), b.post("/api/v1/material-transfers", body)]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(results.find((r) => r.status === 409)!.body.code).toBe("INSUFFICIENT_STOCK");
    });
  });

  describe("8. an inactive destination", () => {
    it("refuses to complete into a project that is no longer In progress, and moves nothing", async () => {
      const pmr = await addRequest(ids.projects[0], [["ST-016", 10]]);
      await addWarehouseStock(25);
      const material = await as("material@wasla.test");
      const approved = await decide(material, (await suggestions(material)).suggestions[0]!, "Approve");

      await db.update(project).set({ Pstatus: "On hold" }).where(eq(project.P_ID, ids.projects[0]));
      const refused = await complete(material, approved.body.transfers[0].id);
      expect([refused.status, refused.body.code]).toEqual([409, "TRANSFER_DESTINATION_INACTIVE"]);
      expect([await warehouseQty(), await allocated(ids.projects[0])]).toEqual([25, 0]);
      expect((await material.get("/api/v1/material-transfers")).body.items[0].status).toBe("Approved");
      expect(await pmrStatus(pmr)).toBe("Approved");

      // On hold takes the project's open demand out of the queue, and back in when it resumes.
      await db.update(project).set({ Pstatus: "In progress" }).where(eq(project.P_ID, ids.projects[0]));
      expect((await complete(material, approved.body.transfers[0].id)).status).toBe(200);
      expect([await warehouseQty(), await allocated(ids.projects[0])]).toEqual([15, 10]);
    });

    it("refuses to approve a manual transfer into an inactive project", async () => {
      await addWarehouseStock(10);
      const material = await as("material@wasla.test");
      const created = await material.post("/api/v1/material-transfers", { type: "Warehouse to Project", involvedWarehouseId: ids.warehouse, destinationProjectId: ids.projects[0], items: [{ materialCode: "ST-016", quantity: 3 }] });
      await db.update(project).set({ Pstatus: "On hold" }).where(eq(project.P_ID, ids.projects[0]));
      const refused = await material.patch(`/api/v1/material-transfers/${created.body.id}/status`, { status: "Approved" });
      expect([refused.status, refused.body.code]).toEqual([409, "TRANSFER_DESTINATION_INACTIVE"]);
      // Rejecting is still allowed: it moves and commits nothing.
      expect((await material.patch(`/api/v1/material-transfers/${created.body.id}/status`, { status: "Rejected" })).status).toBe(200);
    });

    it("suggests nothing for a project that is On hold", async () => {
      await addRequest(ids.projects[1], [["ST-016", 3]]);
      await addWarehouseStock(10);
      expect(await suggestions(await as("material@wasla.test"))).toEqual({ suggestions: [], shortages: [], awaitingDecision: [] });
    });
  });

  describe("coverage over several requests", () => {
    it("pours delivered material first-in-first-out into a project's requests for a code", async () => {
      const older = await addRequest(ids.projects[0], [["ST-016", 6]], "Normal", inDays(10), inDays(-2));
      const newer = await addRequest(ids.projects[0], [["ST-016", 6]], "Normal", inDays(10), inDays(-1));
      await addWarehouseStock(9);
      const material = await as("material@wasla.test");
      const queue = await suggestions(material);
      // Both are open: 6 to the older request, 3 to the newer one, 3 short.
      expect(queue.suggestions.map((s) => [s.reason.pmrIds[0], s.lines[0]!.quantity])).toEqual([[older, 6], [newer, 3]]);
      for (const s of queue.suggestions) await complete(material, (await decide(material, s, "Approve")).body.transfers[0].id);
      expect(await pmrStatus(older)).toBe("Fulfilled");
      expect(await pmrStatus(newer)).toBe("Pending");
      expect(await line(newer)).toMatchObject({ coveredQuantity: 3, deliveredQuantity: 3, shortageQuantity: 3 });
    });
  });
});
