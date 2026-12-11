import { eq } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/config/database.js";
import {
  clientQuotation,
  materialTransfer,
  offerContainsMaterial,
  project,
  projectMaterialRequest,
  projectMaterialRequestsMaterial,
  projectStock,
  projectTask,
  supplierOffer,
  transferredMaterials,
  transferringDetails,
  warehouseMaterial,
  worker,
  workRequest,
} from "../../src/db/index.js";
import { account, openTestDatabase, resetDatabase, signIn, testDatabaseUrl, type Fixtures, type TestApp } from "./admin-fixtures.js";

const LISTS = [
  "/api/v1/quotations",
  "/api/v1/tasks",
  "/api/v1/supplier-offers",
  "/api/v1/inventory/warehouse-stock",
  "/api/v1/inventory/project-stock",
  "/api/v1/project-material-requests",
  "/api/v1/material-transfers",
];

/**
 * Phase 5 lists: quotations, tasks, supplier offers, warehouse and project stock, project material
 * requests and transfers. On top of the shared fixtures (eng leads Alpha and Beta for client), a
 * second engineer, client and supplier own rows that each scope must leave out.
 */
describe.skipIf(!testDatabaseUrl)("phase 5 lists (PostgreSQL integration)", () => {
  let db: Database;
  let app: TestApp;
  let ids: Fixtures;
  let more: Awaited<ReturnType<typeof seedMore>>;

  beforeAll(() => {
    db = openTestDatabase();
  });

  afterAll(async () => {
    await db?.$client.end();
  });

  beforeEach(async () => {
    ({ app, ids } = await resetDatabase(db));
    more = await seedMore();
  });

  async function seedMore() {
    const [alpha, beta] = ids.projects;
    const eng2 = await account(db, "eng2@wasla.test", { role: "Engineer", specialization: "MEP", yearsOfExp: 3, salary: 700 });
    const client2 = await account(db, "client2@wasla.test", { role: "Client", address: "Alex" });
    const supplier2 = await account(db, "supplier2@wasla.test", { role: "Supplier", taxRegNo: "TAX-2", address: "Suez" });
    const workerId = await account(db, "worker@wasla.test", { role: "Worker", salary: 300, skills: "Formwork", availability: true });

    // client2's request, a Pending quotation for it, and Gamma (led by eng2) from an accepted one.
    const [wr2] = await db
      .insert(workRequest)
      .values({ WRtitle: "Gamma site", WRdescription: "d", WRsite_address: "Alex", WRsubmission_date: new Date("2026-01-03T10:00:00Z"), WRstatus: "Approved", Client_id: client2 })
      .returning({ id: workRequest.WR_ID });
    const [cqGamma, cqPending] = await db
      .insert(clientQuotation)
      .values([
        { CQissue_date: "2026-01-04", CQvalid_until_date: "2026-02-04", CQproposed_total_amount: "50.00", QCdecision_status: "Accepted", Admin_id: ids.admin, Work_request_id: wr2!.id },
        { CQissue_date: "2026-01-06", CQvalid_until_date: "2026-02-06", CQproposed_total_amount: "75.25", QCsummary: "Option B", QCdecision_status: "Pending", Admin_id: ids.admin, Work_request_id: wr2!.id },
      ])
      .returning({ id: clientQuotation.CQ_ID });
    const [gamma] = await db
      .insert(project)
      .values({ Pname: "Gamma", Plocation: "Alex", Papproved_budget: "50.00", Pstatus: "In progress", Pstart_date: "2026-01-05", Ptarget_date: "2026-05-05", Leader_eng_id: eng2, Assignment_date: "2026-01-05", Client_quotation_id: cqGamma!.id })
      .returning({ id: project.P_ID });

    // Tasks: eng2 supervises one on Alpha (eng leads Alpha); one on Gamma.
    const [alphaTask, gammaTask] = await db
      .insert(projectTask)
      .values([
        { PTname: "Pour", PTstart_date: "2026-01-10", PTdeadline_date: "2026-01-20", PTtask_status: "In progress", Supervisor_eng_id: eng2, Project_ID: alpha },
        { PTname: "Wire", PTstart_date: "2026-01-11", PTdeadline_date: "2026-01-25", PTtask_status: "Completed", Supervisor_eng_id: eng2, Project_ID: gamma!.id },
      ])
      .returning({ id: projectTask.PT_ID });
    await db.update(worker).set({ Task_ID: alphaTask!.id, Assignment_date: "2026-01-12", Wavailability: false }).where(eq(worker.User_ID, workerId));

    // Offers: the fixture offer (supplier) gets two lines; supplier2 makes one.
    await db.insert(offerContainsMaterial).values([
      { Supplier_offer_id: ids.offer, Material_code: "ST-016", Qty: "10.500", Unit_Price: "400.00" },
      { Supplier_offer_id: ids.offer, Material_code: "CM-042", Qty: "20.000", Unit_Price: "11.75" },
    ]);
    const [offer2] = await db
      .insert(supplierOffer)
      .values({ SOsubmission_date: new Date("2026-01-17T10:00:00Z"), SOstatus: "Submitted", SOvalidity_days: 14, Supplier_id: supplier2, Company_material_request_id: ids.cmr })
      .returning({ id: supplierOffer.SO_ID });

    // Stock: one warehouse row; project rows on Alpha (eng) and Gamma (eng2).
    await db.insert(warehouseMaterial).values({ Warehouse_id: ids.warehouse, Material_code: "ST-016", Available_Quantity: "45.250" });
    await db.insert(projectStock).values([
      { Project_ID: alpha, Material_code: "ST-016", Allocated_Quantity: "10.100", Consumed_Quantity: "3.300" },
      { Project_ID: gamma!.id, Material_code: "CM-042", Allocated_Quantity: "5.000", Consumed_Quantity: "0.000" },
    ]);

    // Project material requests on Beta (eng) and Gamma (eng2).
    const [pmrBeta, pmrGamma] = await db
      .insert(projectMaterialRequest)
      .values([
        { PMRstatus: "Pending", PMRpriority: "High", PMRdate: "2026-01-20", PMRneeded_by_date: "2026-01-30", Project_ID: beta },
        { PMRstatus: "Approved", PMRpriority: "Normal", PMRdate: "2026-01-21", PMRnotes: "n", PMRneeded_by_date: "2026-01-31", Project_ID: gamma!.id },
      ])
      .returning({ id: projectMaterialRequest.PMR_ID });
    await db.insert(projectMaterialRequestsMaterial).values({ Project_material_request_id: pmrBeta!.id, Material_code: "CM-042", Quantity: "12.000" });

    // Transfers: warehouse → Alpha (eng's), and Gamma → warehouse (eng2's).
    const [toAlpha, fromGamma] = await db
      .insert(materialTransfer)
      .values([
        { MTdate: new Date("2026-01-22T10:00:00Z"), MTstatus: "Pending", MTtype: "Warehouse to Project", Admin_id: ids.admin },
        { MTdate: new Date("2026-01-23T10:00:00Z"), MTstatus: "Completed", MTtype: "Project to Warehouse", Admin_id: ids.admin },
      ])
      .returning({ id: materialTransfer.MT_ID });
    await db.insert(transferringDetails).values([
      { Material_transfer_ID: toAlpha!.id, Source_project: null, Destination_project: alpha, Involved_warehouse_id: ids.warehouse },
      { Material_transfer_ID: fromGamma!.id, Source_project: gamma!.id, Destination_project: null, Involved_warehouse_id: ids.warehouse },
    ]);
    await db.insert(transferredMaterials).values({ Material_transfer_ID: toAlpha!.id, Material_code: "ST-016", Quantity: "4.000" });

    return { eng2, client2, supplier2, workerId, gamma: gamma!.id, wr2: wr2!.id, cqGamma: cqGamma!.id, cqPending: cqPending!.id, alphaTask: alphaTask!.id, gammaTask: gammaTask!.id, offer2: offer2!.id, pmrBeta: pmrBeta!.id, pmrGamma: pmrGamma!.id, toAlpha: toAlpha!.id, fromGamma: fromGamma!.id };
  }

  /** Signs in as `email` and returns a getter for one field of every item of a list. */
  async function viewAs(email: string) {
    const agent = await signIn(app, email);
    return async (path: string, field = "id") => {
      const res = await agent.get(path);
      expect(res.status, `${email} GET ${path}`).toBe(200);
      return res.body.items.map((item: Record<string, unknown>) => item[field]);
    };
  }

  async function statusFor(email: string, path: string) {
    return (await (await signIn(app, email)).get(path)).status;
  }

  it("requires a session for every list", async () => {
    for (const path of LISTS) expect((await request(app).get(path)).status, path).toBe(401);
  });

  it("lists quotations newest first, scoped to the client's own requests", async () => {
    const admin = await signIn(app, "admin@wasla.test");
    const res = await admin.get("/api/v1/quotations");
    expect(res.body.total).toBe(4);
    expect(res.body.items[0]).toEqual({
      id: more.cqPending,
      issueDate: "2026-01-06",
      validUntilDate: "2026-02-06",
      proposedTotalAmount: 75.25,
      summary: "Option B",
      decisionStatus: "Pending",
      adminId: ids.admin,
      workRequestId: more.wr2,
    });
    expect((await admin.get(`/api/v1/quotations?workRequestId=${more.wr2}&status=Pending`)).body.total).toBe(1);

    expect(await (await viewAs("client2@wasla.test"))("/api/v1/quotations")).toEqual([more.cqPending, more.cqGamma]);
    expect(await (await viewAs("client@wasla.test"))("/api/v1/quotations", "workRequestId")).toEqual([ids.workRequest, ids.workRequest]);
    expect(await statusFor("eng@wasla.test", "/api/v1/quotations")).toBe(403);
  });

  it("lists tasks by deadline with their assigned workers, scoped by role", async () => {
    const admin = await signIn(app, "admin@wasla.test");
    const res = await admin.get("/api/v1/tasks");
    expect(res.body.items[0]).toEqual({
      id: more.alphaTask,
      name: "Pour",
      description: null,
      startDate: "2026-01-10",
      deadlineDate: "2026-01-20",
      taskStatus: "In progress",
      supervisorEngId: more.eng2,
      supervisorName: "eng2",
      projectId: ids.projects[0],
      assignedWorkers: [{ userId: more.workerId, name: "worker", skills: "Formwork", availability: false, assignmentDate: "2026-01-12" }],
    });
    expect(res.body.items[1].assignedWorkers).toEqual([]);

    // eng leads Alpha; eng2 supervises both; client owns Alpha and Beta.
    expect(await (await viewAs("eng@wasla.test"))("/api/v1/tasks")).toEqual([more.alphaTask]);
    expect(await (await viewAs("eng2@wasla.test"))("/api/v1/tasks")).toEqual([more.alphaTask, more.gammaTask]);
    expect(await (await viewAs("client@wasla.test"))("/api/v1/tasks")).toEqual([more.alphaTask]);
    expect(await (await viewAs("client2@wasla.test"))("/api/v1/tasks")).toEqual([more.gammaTask]);
    expect(await statusFor("worker@wasla.test", "/api/v1/tasks")).toBe(403);
    // Tasks are In progress or Completed only.
    expect((await admin.get("/api/v1/tasks?status=Completed")).body.items.map((t: { id: number }) => t.id)).toEqual([more.gammaTask]);
    expect((await admin.get("/api/v1/tasks?status=Pending")).status).toBe(422);
  });

  it("lists supplier offers with their lines; a supplier sees only their own", async () => {
    const admin = await signIn(app, "admin@wasla.test");
    const res = await admin.get("/api/v1/supplier-offers");
    expect(res.body).toMatchObject({ total: 2, pageSize: 100 });
    expect(res.body.items[1]).toEqual({
      id: ids.offer,
      submissionDate: "2026-01-16T10:00:00.000Z",
      status: "Submitted",
      validityDays: 7,
      supplierId: ids.supplier,
      companyMaterialRequestId: ids.cmr,
      items: [
        { materialCode: "CM-042", qty: 20, unitPrice: 11.75 },
        { materialCode: "ST-016", qty: 10.5, unitPrice: 400 },
      ],
      totalValue: 4435,
    });
    expect((await admin.get(`/api/v1/supplier-offers?supplierId=${more.supplier2}`)).body.items.map((o: { id: number }) => o.id)).toEqual([more.offer2]);

    expect(await (await viewAs("supplier@wasla.test"))("/api/v1/supplier-offers")).toEqual([ids.offer]);
    // Asking for someone else's offers still returns only your own (none of theirs).
    expect(await (await viewAs("supplier@wasla.test"))(`/api/v1/supplier-offers?supplierId=${more.supplier2}`)).toEqual([]);
    expect(await statusFor("client@wasla.test", "/api/v1/supplier-offers")).toBe(403);
  });

  it("lists warehouse stock for admins and project stock with the remaining quantity", async () => {
    const admin = await signIn(app, "admin@wasla.test");
    expect((await admin.get("/api/v1/inventory/warehouse-stock")).body.items).toEqual([
      { warehouseId: ids.warehouse, materialCode: "ST-016", availableQuantity: 45.25 },
    ]);
    const stock = await admin.get(`/api/v1/inventory/project-stock?projectId=${ids.projects[0]}`);
    // 10.1 − 3.3 is 6.8 exactly, not 6.799999999999999.
    expect(stock.body.items).toEqual([
      { projectId: ids.projects[0], materialCode: "ST-016", allocatedQuantity: 10.1, consumedQuantity: 3.3, remainingQuantity: 6.8 },
    ]);

    expect(await (await viewAs("eng@wasla.test"))("/api/v1/inventory/project-stock", "projectId")).toEqual([ids.projects[0]]);
    expect(await (await viewAs("client2@wasla.test"))("/api/v1/inventory/project-stock", "projectId")).toEqual([more.gamma]);
    expect(await statusFor("eng@wasla.test", "/api/v1/inventory/warehouse-stock")).toBe(403);
    expect(await statusFor("supplier@wasla.test", "/api/v1/inventory/project-stock")).toBe(403);
  });

  it("lists project material requests with their lines, scoped to the engineer's projects", async () => {
    const admin = await signIn(app, "admin@wasla.test");
    const res = await admin.get("/api/v1/project-material-requests");
    expect(res.body.items.map((r: { id: number }) => r.id)).toEqual([more.pmrGamma, more.pmrBeta]);
    expect(res.body.items[1]).toEqual({
      id: more.pmrBeta,
      status: "Pending",
      priority: "High",
      date: "2026-01-20",
      notes: null,
      neededByDate: "2026-01-30",
      projectId: ids.projects[1],
      items: [{ materialCode: "CM-042", quantity: 12, coveredQuantity: 0, deliveredQuantity: 0, shortageQuantity: 0 }],
    });
    expect((await admin.get("/api/v1/project-material-requests?status=Approved")).body.total).toBe(1);

    expect(await (await viewAs("eng@wasla.test"))("/api/v1/project-material-requests")).toEqual([more.pmrBeta]);
    expect(await (await viewAs("eng2@wasla.test"))("/api/v1/project-material-requests")).toEqual([more.pmrGamma]);
    expect(await statusFor("client@wasla.test", "/api/v1/project-material-requests")).toBe(403);
  });

  it("lists transfers with details and lines, filtered by project, for administrators only", async () => {
    const admin = await signIn(app, "admin@wasla.test");
    const res = await admin.get("/api/v1/material-transfers");
    expect(res.body.items.map((t: { id: number }) => t.id)).toEqual([more.fromGamma, more.toAlpha]);
    expect(res.body.items[1]).toEqual({
      id: more.toAlpha,
      date: "2026-01-22T10:00:00.000Z",
      status: "Pending",
      type: "Warehouse to Project",
      adminId: ids.admin,
      details: { sourceProjectId: null, destinationProjectId: ids.projects[0], involvedWarehouseId: ids.warehouse },
      items: [{ materialCode: "ST-016", quantity: 4 }],
    });
    expect((await admin.get(`/api/v1/material-transfers?projectId=${more.gamma}`)).body.items.map((t: { id: number }) => t.id)).toEqual([more.fromGamma]);
    expect((await admin.get(`/api/v1/material-transfers?warehouseId=${ids.warehouse}`)).body.total).toBe(2);

    // Engineers follow their request lines instead (D5), so the transfer list is closed to them.
    expect(await statusFor("eng@wasla.test", "/api/v1/material-transfers")).toBe(403);
    expect(await statusFor("eng2@wasla.test", "/api/v1/material-transfers")).toBe(403);
    expect(await statusFor("supplier@wasla.test", "/api/v1/material-transfers")).toBe(403);
  });
});
