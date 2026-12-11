import { and, eq } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/config/database.js";
import {
  clientQuotation,
  companyMaterialRequest,
  message,
  projectMaterialRequest,
  projectStock,
  supplierOffer,
  userAccount,
  warehouseMaterial,
  workRequest,
} from "../../src/db/index.js";
import { localIsoDate } from "../../src/shared/utils/dates.js";
import { ORIGIN, account, openTestDatabase, resetDatabase, signIn, testDatabaseUrl, type Fixtures, type TestApp } from "./admin-fixtures.js";

describe.skipIf(!testDatabaseUrl)("Phase 7 admin writes (PostgreSQL integration)", () => {
  let db: Database;
  let app: TestApp;
  let ids: Fixtures;
  const today = localIsoDate();

  beforeAll(() => {
    db = openTestDatabase();
  });

  afterAll(async () => {
    await db?.$client.end();
  });

  beforeEach(async () => {
    ({ app, ids } = await resetDatabase(db));
  });

  async function as(email: string) {
    const agent = await signIn(app, email);
    return {
      get: (path: string) => agent.get(path),
      post: (path: string, body: object) => agent.post(path).set("Origin", ORIGIN).send(body),
      patch: (path: string, body: object) => agent.patch(path).set("Origin", ORIGIN).send(body),
      delete: (path: string) => agent.delete(path).set("Origin", ORIGIN),
    };
  }

  const setStatus = (userId: number, status: string) => db.update(userAccount).set({ Uacc_status: status }).where(eq(userAccount.User_ID, userId));

  it("refuses these writes without a session, and from non-Administrators", async () => {
    const writes: [string, string, object][] = [
      ["post", "/api/v1/projects", {}],
      ["patch", `/api/v1/projects/${ids.projects[0]}`, { status: "On hold" }],
      ["post", `/api/v1/supplier-offers/${ids.offer}/decision`, { status: "Accepted" }],
      ["post", "/api/v1/material-transfers", {}],
      ["patch", "/api/v1/material-transfers/1/status", { status: "Approved" }],
      ["patch", "/api/v1/project-material-requests/1/status", { status: "Approved" }],
      ["post", "/api/v1/payments", {}],
      ["delete", `/api/v1/accounts/${ids.client}`, {}],
    ];
    const engineer = await as("eng@wasla.test");
    for (const [method, path, body] of writes) {
      expect((await request(app)[method as "post"](path).set("Origin", ORIGIN).send(body)).status, path).toBe(401);
      expect((await engineer[method as "post"](path, body)).status, path).toBe(403);
    }
  });

  describe("projects", () => {
    async function acceptedQuotation() {
      const [wr] = await db
        .insert(workRequest)
        .values({ WRtitle: "Annex", WRdescription: "d", WRsite_address: "Giza", WRsubmission_date: new Date("2026-02-01T10:00:00Z"), WRstatus: "Approved", Client_id: ids.client })
        .returning({ id: workRequest.WR_ID });
      const [cq] = await db
        .insert(clientQuotation)
        .values({ CQissue_date: "2026-02-02", CQvalid_until_date: "2026-03-02", CQproposed_total_amount: "500.00", QCdecision_status: "Accepted", Admin_id: ids.admin, Work_request_id: wr!.id })
        .returning({ id: clientQuotation.CQ_ID });
      return cq!.id;
    }
    const body = (clientQuotationId: number, leaderEngId: number) => ({
      clientQuotationId,
      name: "Annex",
      location: "Giza",
      approvedBudget: 500,
      startDate: "2026-02-10",
      targetDate: "2026-08-10",
      leaderEngId,
      assignmentDate: "2026-02-10",
    });

    it("starts a project In progress at 0% from an Accepted quotation, once", async () => {
      const admin = await as("admin@wasla.test");
      const cqId = await acceptedQuotation();
      const res = await admin.post("/api/v1/projects", body(cqId, ids.engineer));
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ clientQuotationId: cqId, status: "In progress", completionPercent: 0, actualEndDate: null, leaderEngId: ids.engineer });

      const again = await admin.post("/api/v1/projects", body(cqId, ids.engineer));
      expect([again.status, again.body.code]).toEqual([409, "QUOTATION_HAS_PROJECT"]);
    });

    it("refuses quotations that are not Accepted, inactive leaders and bad dates", async () => {
      const admin = await as("admin@wasla.test");
      const cqId = await acceptedQuotation();
      await db.update(clientQuotation).set({ QCdecision_status: "Pending" }).where(eq(clientQuotation.CQ_ID, cqId));
      expect((await admin.post("/api/v1/projects", body(cqId, ids.engineer))).body.code).toBe("QUOTATION_NOT_ACCEPTED");
      await db.update(clientQuotation).set({ QCdecision_status: "Accepted" }).where(eq(clientQuotation.CQ_ID, cqId));

      await setStatus(ids.engineer, "Pending");
      expect((await admin.post("/api/v1/projects", body(cqId, ids.engineer))).body.code).toBe("ENGINEER_NOT_ACTIVE");
      expect((await admin.post("/api/v1/projects", body(cqId, ids.client))).body.code).toBe("ENGINEER_NOT_FOUND");
      expect((await admin.post("/api/v1/projects", { ...body(cqId, ids.engineer), targetDate: "2026-01-01" })).status).toBe(422);
      expect((await admin.post("/api/v1/projects", body(9999, ids.engineer))).status).toBe(404);
    });

    it("changes the leader, target date and status; completing sets the actual end date", async () => {
      const admin = await as("admin@wasla.test");
      const other = await account(db, "eng2@wasla.test", { role: "Engineer", specialization: "MEP", yearsOfExp: 3, salary: 700 });
      const path = `/api/v1/projects/${ids.projects[1]}`;

      const led = await admin.patch(path, { leaderEngId: other, targetDate: "2026-09-01" });
      expect(led.body).toMatchObject({ leaderEngId: other, assignmentDate: today, targetDate: "2026-09-01", status: "On hold" });

      const done = await admin.patch(path, { status: "Completed" });
      expect(done.body).toMatchObject({ status: "Completed", actualEndDate: today });
      const reopened = await admin.patch(path, { status: "In progress" });
      expect(reopened.body).toMatchObject({ status: "In progress", actualEndDate: null });

      expect((await admin.patch(path, { targetDate: "2025-01-01" })).status).toBe(422);
      expect((await admin.patch(path, { status: "Planning" })).status).toBe(422);
      expect((await admin.patch("/api/v1/projects/9999", { status: "On hold" })).status).toBe(404);
    });
  });

  describe("supplier offer decision", () => {
    async function secondOffer() {
      const [row] = await db
        .insert(supplierOffer)
        .values({ SOsubmission_date: new Date("2026-01-17T10:00:00Z"), SOstatus: "Submitted", SOvalidity_days: 7, Supplier_id: ids.supplier, Company_material_request_id: ids.cmr })
        .returning({ id: supplierOffer.SO_ID });
      return row!.id;
    }

    it("accepting one offer rejects the other Submitted offers and awards the request", async () => {
      const admin = await as("admin@wasla.test");
      const other = await secondOffer();
      const res = await admin.post(`/api/v1/supplier-offers/${ids.offer}/decision`, { status: "Accepted" });
      expect(res.status).toBe(200);
      expect(res.body.status).toBe("Accepted");

      const [rival] = await db.select({ s: supplierOffer.SOstatus }).from(supplierOffer).where(eq(supplierOffer.SO_ID, other));
      const [cmr] = await db.select({ s: companyMaterialRequest.CMR_status }).from(companyMaterialRequest).where(eq(companyMaterialRequest.CMR_ID, ids.cmr));
      expect([rival!.s, cmr!.s]).toEqual(["Rejected", "Awarded"]);

      const late = await admin.post(`/api/v1/supplier-offers/${other}/decision`, { status: "Accepted" });
      expect([late.status, late.body.code]).toEqual([409, "OFFER_ALREADY_DECIDED"]);
    });

    it("rejects a single offer, and refuses to accept after the closing date", async () => {
      const admin = await as("admin@wasla.test");
      const other = await secondOffer();
      expect((await admin.post(`/api/v1/supplier-offers/${other}/decision`, { status: "Rejected" })).body.status).toBe("Rejected");

      await db.update(companyMaterialRequest).set({ CMRclosing_date: "2026-01-20" }).where(eq(companyMaterialRequest.CMR_ID, ids.cmr));
      const closed = await admin.post(`/api/v1/supplier-offers/${ids.offer}/decision`, { status: "Accepted" });
      expect([closed.status, closed.body.code]).toEqual([409, "REQUEST_CLOSED"]);
      expect((await admin.post("/api/v1/supplier-offers/9999/decision", { status: "Accepted" })).status).toBe(404);
    });
  });

  describe("material transfers", () => {
    const toAlpha = (qty: number) => ({ type: "Warehouse to Project", involvedWarehouseId: ids.warehouse, destinationProjectId: ids.projects[0], items: [{ materialCode: "ST-016", quantity: qty }] });
    const warehouseQty = async () =>
      Number((await db.select().from(warehouseMaterial).where(and(eq(warehouseMaterial.Warehouse_id, ids.warehouse), eq(warehouseMaterial.Material_code, "ST-016"))))[0]?.Available_Quantity);
    const alphaAllocated = async () =>
      Number((await db.select().from(projectStock).where(and(eq(projectStock.Project_ID, ids.projects[0]), eq(projectStock.Material_code, "ST-016"))))[0]?.Allocated_Quantity ?? 0);

    beforeEach(async () => {
      await db.insert(warehouseMaterial).values({ Warehouse_id: ids.warehouse, Material_code: "ST-016", Available_Quantity: "10.000" });
    });

    it("moves stock once, when an Approved transfer is completed", async () => {
      const admin = await as("admin@wasla.test");
      const created = await admin.post("/api/v1/material-transfers", toAlpha(4));
      expect(created.status).toBe(201);
      expect(created.body).toMatchObject({ status: "Pending", adminId: ids.admin, items: [{ materialCode: "ST-016", quantity: 4 }] });
      const path = `/api/v1/material-transfers/${created.body.id}/status`;

      expect((await admin.patch(path, { status: "Completed" })).body.code).toBe("TRANSFER_STATUS_CONFLICT");
      expect((await admin.patch(path, { status: "Approved" })).body.status).toBe("Approved");
      expect(await warehouseQty()).toBe(10);
      expect((await admin.patch(path, { status: "Completed" })).body.status).toBe("Completed");
      expect([await warehouseQty(), await alphaAllocated()]).toEqual([6, 4]);

      expect((await admin.patch(path, { status: "Completed" })).status).toBe(409);
      expect([await warehouseQty(), await alphaAllocated()]).toEqual([6, 4]);
    });

    it("refuses a transfer the source cannot cover, counting what other transfers already hold", async () => {
      const admin = await as("admin@wasla.test");
      const tooMuch = await admin.post("/api/v1/material-transfers", toAlpha(25));
      expect([tooMuch.status, tooMuch.body.code]).toEqual([409, "INSUFFICIENT_STOCK"]);
      expect((await admin.post("/api/v1/material-transfers", toAlpha(8))).status).toBe(201);
      const second = await admin.post("/api/v1/material-transfers", toAlpha(3));
      expect([second.status, second.body.code]).toEqual([409, "INSUFFICIENT_STOCK"]);
      expect((await admin.post("/api/v1/material-transfers", toAlpha(2))).status).toBe(201);
      // A project can only give away what it has not consumed.
      await db.insert(projectStock).values({ Project_ID: ids.projects[0], Material_code: "CM-042", Allocated_Quantity: "5.000", Consumed_Quantity: "2.000" });
      const fromAlpha = (qty: number) => ({ type: "Project to Warehouse", sourceProjectId: ids.projects[0], involvedWarehouseId: ids.warehouse, items: [{ materialCode: "CM-042", quantity: qty }] });
      expect((await admin.post("/api/v1/material-transfers", fromAlpha(3.5))).body.code).toBe("INSUFFICIENT_STOCK");
      expect((await admin.post("/api/v1/material-transfers", fromAlpha(3))).status).toBe(201);
    });

    it("moves nothing when the source is short at completion, and keeps the transfer Approved", async () => {
      const admin = await as("admin@wasla.test");
      const created = await admin.post("/api/v1/material-transfers", toAlpha(8));
      const path = `/api/v1/material-transfers/${created.body.id}/status`;
      await admin.patch(path, { status: "Approved" });
      await db.update(warehouseMaterial).set({ Available_Quantity: "5.000" }).where(eq(warehouseMaterial.Warehouse_id, ids.warehouse));
      const short = await admin.patch(path, { status: "Completed" });
      expect([short.status, short.body.code]).toEqual([409, "INSUFFICIENT_STOCK"]);
      expect([await warehouseQty(), await alphaAllocated()]).toEqual([5, 0]);
      expect((await admin.get("/api/v1/material-transfers")).body.items[0].status).toBe("Approved");
    });

    it("checks the ends against the type, and that everything exists", async () => {
      const admin = await as("admin@wasla.test");
      expect((await admin.post("/api/v1/material-transfers", { ...toAlpha(1), type: "Project to Project" })).status).toBe(422);
      expect((await admin.post("/api/v1/material-transfers", { ...toAlpha(1), destinationProjectId: 9999 })).body.code).toBe("PROJECT_NOT_FOUND");
      expect((await admin.post("/api/v1/material-transfers", { ...toAlpha(1), items: [{ materialCode: "XX-1", quantity: 1 }] })).body.code).toBe("MATERIAL_NOT_FOUND");
      expect((await admin.post("/api/v1/material-transfers", { ...toAlpha(1), items: [] })).status).toBe(422);
      const pending = await admin.post("/api/v1/material-transfers", toAlpha(1));
      expect((await admin.patch(`/api/v1/material-transfers/${pending.body.id}/status`, { status: "Rejected" })).body.status).toBe("Rejected");
    });
  });

  it("lets an administrator only reject a Pending project material request", async () => {
    const admin = await as("admin@wasla.test");
    const [pmr] = await db
      .insert(projectMaterialRequest)
      .values({ PMRstatus: "Pending", PMRpriority: "High", PMRdate: "2026-02-01", PMRneeded_by_date: "2026-02-10", Project_ID: ids.projects[0] })
      .returning({ id: projectMaterialRequest.PMR_ID });
    const path = `/api/v1/project-material-requests/${pmr!.id}/status`;
    // Approved and Fulfilled follow the material that arrives; they are no longer set by hand.
    for (const status of ["Approved", "Fulfilled", "Pending"]) expect((await admin.patch(path, { status })).status, status).toBe(422);
    expect((await admin.patch(path, { status: "Rejected" })).body.status).toBe("Rejected");
    expect((await admin.patch(path, { status: "Rejected" })).body.code).toBe("REQUEST_STATUS_CONFLICT");
    expect((await admin.patch("/api/v1/project-material-requests/9999/status", { status: "Rejected" })).status).toBe(404);
  });

  describe("payments", () => {
    const body = { payRef: "PAY-9", amount: 250.5, date: "2026-02-01", supplierOfferId: 0, validationLink: "https://files.example/pay-9.pdf", projectId: null as number | null };

    it("records a Pending payment for an Accepted offer, from the session admin", async () => {
      const admin = await as("admin@wasla.test");
      expect((await admin.post("/api/v1/payments", { ...body, supplierOfferId: ids.offer })).body.code).toBe("OFFER_NOT_ACCEPTED");
      await db.update(supplierOffer).set({ SOstatus: "Accepted" }).where(eq(supplierOffer.SO_ID, ids.offer));

      const res = await admin.post("/api/v1/payments", { ...body, supplierOfferId: ids.offer, projectId: ids.projects[0] });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ payRef: "PAY-9", amount: 250.5, status: "Pending", adminId: ids.admin, projectId: ids.projects[0], verificationDate: null });

      expect((await admin.post("/api/v1/payments", { ...body, supplierOfferId: ids.offer })).body.code).toBe("PAYMENT_REF_TAKEN");
      expect((await admin.post("/api/v1/payments", { ...body, payRef: "PAY-10", supplierOfferId: ids.offer, date: "2999-01-01" })).status).toBe(422);
      expect((await admin.post("/api/v1/payments", { ...body, payRef: "PAY-11", supplierOfferId: ids.offer, adminId: ids.finance })).status).toBe(422);
    });

    it("lets the offer's supplier reject a Pending payment; the recording admin stays on it", async () => {
      const supplier = await as("supplier@wasla.test");
      const res = await supplier.patch("/api/v1/payments/PAY-1/verify", { status: "Rejected" });
      expect(res.body).toMatchObject({ status: "Rejected", adminId: ids.admin });
      expect(res.body.verificationDate).not.toBeNull();
      expect((await supplier.patch("/api/v1/payments/PAY-1/verify", { status: "Verified" })).status).toBe(409);
    });
  });

  describe("job applicants", () => {
    const signUp = (role: string, email: string, extra: object) =>
      request(app).post(`/api/v1/auth/register/${role}`).set("Origin", ORIGIN).send({ name: "Applicant", email, password: "Applicant123", phone: null, ...extra });

    it("signs up Workers and Engineers as Pending with a 0 salary", async () => {
      const worker = await signUp("worker", "w@apply.test", { skills: "Tiling" });
      const engineer = await signUp("engineer", "e@apply.test", { specialization: "Structural", yearsOfExp: 4 });
      expect([worker.status, worker.body.accStatus, worker.body.role]).toEqual([201, "Pending", "Worker"]);
      expect([engineer.status, engineer.body.role]).toEqual([201, "Engineer"]);
      expect((await signUp("engineer", "e2@apply.test", { yearsOfExp: 4 })).status).toBe(422);

      const admin = await as("admin@wasla.test");
      const listed = (await admin.get("/api/v1/accounts?status=Pending&role=Engineer")).body.items[0];
      expect(listed.engineer).toEqual({ specialization: "Structural", yearsOfExp: 4, salary: 0 });
    });

    it("activates an applicant with a salary, or deletes a rejected one", async () => {
      const admin = await as("admin@wasla.test");
      const engineerId = (await signUp("engineer", "e@apply.test", { specialization: "Structural", yearsOfExp: 4 })).body.userId;
      const workerId = (await signUp("worker", "w@apply.test", { skills: null })).body.userId;

      const active = await admin.patch(`/api/v1/accounts/${engineerId}/status`, { status: "Active", salary: 5200 });
      expect([active.body.accStatus, active.body.engineer.salary]).toEqual(["Active", 5200]);
      expect((await admin.patch(`/api/v1/accounts/${ids.client}/status`, { status: "Active", salary: 10 })).status).toBe(422);

      expect((await admin.delete(`/api/v1/accounts/${workerId}`)).status).toBe(204);
      expect((await admin.get(`/api/v1/accounts?q=w@apply.test`)).body.total).toBe(0);
      expect((await admin.delete(`/api/v1/accounts/${workerId}`)).status).toBe(404);
      expect((await admin.delete(`/api/v1/accounts/${engineerId}`)).body.code).toBe("NOT_AN_APPLICANT");
      await setStatus(ids.client, "Pending");
      expect((await admin.delete(`/api/v1/accounts/${ids.client}`)).body.code).toBe("NOT_AN_APPLICANT");
    });

    it("keeps an applicant who already has records, and says so", async () => {
      const admin = await as("admin@wasla.test");
      const workerId = (await signUp("worker", "w@apply.test", {})).body.userId;
      await db.insert(message).values({ Msubject: "Hi", Mbody: "b", Msent_time: new Date(), Sender_ID: workerId, Recipient_ID: ids.admin });
      const res = await admin.delete(`/api/v1/accounts/${workerId}`);
      expect([res.status, res.body.code]).toEqual([409, "ACCOUNT_IN_USE"]);
      expect((await admin.get(`/api/v1/accounts?q=w@apply.test`)).body.total).toBe(1);
    });
  });
});
