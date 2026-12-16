import { count, eq } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/config/database.js";
import { companyMaterialRequest, payment, paymentProject, siteInspection, userAccount, workRequest } from "../../src/db/index.js";
import { ORIGIN, openTestDatabase, resetDatabase, signIn, testDatabaseUrl, type Fixtures, type TestApp } from "./admin-fixtures.js";

describe.skipIf(!testDatabaseUrl)("admin write actions (PostgreSQL integration)", () => {
  let db: Database;
  let app: TestApp;
  let ids: Fixtures;

  beforeAll(() => {
    db = openTestDatabase();
  });

  afterAll(async () => {
    await db?.$client.end();
  });

  beforeEach(async () => {
    ({ app, ids } = await resetDatabase(db));
  });

  /** Signs in and returns helpers that send writes with the trusted Origin header. */
  async function as(email: string) {
    const agent = await signIn(app, email);
    return {
      get: (path: string) => agent.get(path),
      post: (path: string, body: object) => agent.post(path).set("Origin", ORIGIN).send(body),
      patch: (path: string, body: object) => agent.patch(path).set("Origin", ORIGIN).send(body),
    };
  }

  const rowCount = async (table: typeof siteInspection | typeof companyMaterialRequest) =>
    (await db.select({ n: count() }).from(table))[0]!.n;

  it("refuses writes without a session, and from non-Administrators", async () => {
    const writes: [string, string, object][] = [
      ["patch", "/api/v1/complaints/1/status", { status: "Resolved" }],
      ["post", "/api/v1/inspections", {}],
      ["post", "/api/v1/company-material-requests", {}],
      ["patch", "/api/v1/payments/PAY-1/verify", { status: "Verified" }],
    ];
    const engineer = await as("eng@wasla.test");
    for (const [method, path, body] of writes) {
      const anonymous = await request(app)[method as "post"](path).set("Origin", ORIGIN).send(body);
      expect(anonymous.status, path).toBe(401);
      const res = await engineer[method as "post"](path, body);
      expect(res.status, path).toBe(403);
    }
  });

  describe("PATCH /complaints/:comId/status", () => {
    it("resolves and reopens a complaint", async () => {
      const admin = await as("admin@wasla.test");
      const open = (await admin.get("/api/v1/complaints?status=Open")).body.items[0];

      const resolved = await admin.patch(`/api/v1/complaints/${open.id}/status`, { status: "Resolved" });
      expect(resolved.status).toBe(200);
      expect(resolved.body).toEqual({ ...open, status: "Resolved" });
      expect((await admin.get("/api/v1/complaints?status=Open")).body.total).toBe(0);

      const reopened = await admin.patch(`/api/v1/complaints/${open.id}/status`, { status: "Open" });
      expect(reopened.body.status).toBe("Open");
    });

    it("answers 404 for an unknown complaint and 422 for an unknown status", async () => {
      const admin = await as("admin@wasla.test");
      expect((await admin.patch("/api/v1/complaints/9999/status", { status: "Resolved" })).status).toBe(404);
      expect((await admin.patch("/api/v1/complaints/1/status", { status: "Closed" })).status).toBe(422);
    });
  });

  describe("POST /messages", () => {
    it("sends from the session user, now", async () => {
      const admin = await as("admin@wasla.test");
      const before = Date.now() - 1000;
      const res = await admin.post("/api/v1/messages", { senderId: ids.admin, recipientId: ids.engineer, subject: " Pour ", body: "Go ahead." });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ subject: "Pour", body: "Go ahead.", senderId: ids.admin, recipientId: ids.engineer });
      expect(Date.parse(res.body.sentTime)).toBeGreaterThanOrEqual(before);

      const thread = await admin.get(`/api/v1/messages?counterpartyUserId=${ids.engineer}`);
      expect(thread.body.items[0].id).toBe(res.body.id);
    });

    it("refuses a forged sender, messaging yourself, and blank text", async () => {
      const admin = await as("admin@wasla.test");
      const forged = await admin.post("/api/v1/messages", { senderId: ids.finance, recipientId: ids.engineer, subject: "s", body: "b" });
      expect(forged.status).toBe(422);
      expect(forged.body.errors).toHaveProperty("senderId");
      const self = await admin.post("/api/v1/messages", { recipientId: ids.admin, subject: "s", body: "b" });
      expect(self.status).toBe(422);
      const blank = await admin.post("/api/v1/messages", { recipientId: ids.engineer, subject: "s", body: "   " });
      expect(blank.status).toBe(422);
    });

    it("needs a recipient that exists and is Active", async () => {
      const admin = await as("admin@wasla.test");
      expect((await admin.post("/api/v1/messages", { recipientId: 9999, subject: "s", body: "b" })).status).toBe(404);
      await db.update(userAccount).set({ Uacc_status: "Inactive" }).where(eq(userAccount.User_ID, ids.client));
      const inactive = await admin.post("/api/v1/messages", { recipientId: ids.client, subject: "s", body: "b" });
      expect(inactive.status).toBe(409);
      expect(inactive.body.code).toBe("RECIPIENT_NOT_ACTIVE");
    });

    it("lets a supplier message administrators only (every other role sends to its contacts too)", async () => {
      const supplier = await as("supplier@wasla.test");
      const res = await supplier.post("/api/v1/messages", { recipientId: ids.admin, subject: "s", body: "b" });
      expect(res.status).toBe(201);
      const refused = await supplier.post("/api/v1/messages", { recipientId: ids.client, subject: "s", body: "b" });
      expect(refused.status).toBe(403);
      expect(refused.body.code).toBe("RECIPIENT_NOT_ALLOWED");
    });
  });

  describe("POST /inspections", () => {
    /** Everything but what the inspection is for. */
    const details = () => ({
      condEngineerId: ids.engineer,
      assignmentDate: "2026-03-01",
      date: "2026-03-05T09:30:00Z",
      description: "Column check",
      estimatedCost: 1250.5,
    });
    const valid = () => ({ projectId: ids.projects[0], ...details() });

    /** A work request of the fixture client with no quotation, so no project yet. */
    async function newRequest(status = "Approved") {
      const [wr] = await db
        .insert(workRequest)
        .values({ WRtitle: "Villa", WRdescription: "d", WRsite_address: "Zayed", WRsubmission_date: new Date("2026-02-01T10:00:00Z"), WRstatus: status, Client_id: ids.client })
        .returning({ id: workRequest.WR_ID });
      return wr!.id;
    }

    it("schedules an inspection on an existing project, with no work-request link", async () => {
      const admin = await as("admin@wasla.test");
      const res = await admin.post("/api/v1/inspections", valid());
      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        id: expect.any(Number),
        date: "2026-03-05T09:30:00.000Z",
        description: "Column check",
        notes: null,
        estimatedCost: 1250.5,
        status: "Scheduled",
        condEngineerId: ids.engineer,
        condEngineerName: "eng",
        assignmentDate: "2026-03-01",
        projectId: ids.projects[0],
        workRequestIds: [],
        siteAddress: null,
      });
    });

    it("schedules an inspection for a work request that has no project yet, with no project", async () => {
      const wr = await newRequest();
      const admin = await as("admin@wasla.test");
      const res = await admin.post("/api/v1/inspections", { ...details(), workRequestId: wr });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ projectId: null, workRequestIds: [wr], siteAddress: "Zayed", status: "Scheduled" });
      const linked = await admin.get(`/api/v1/inspections?workRequestId=${wr}`);
      expect(linked.body.items.map((i: { id: number }) => i.id)).toEqual([res.body.id]);

      // The request now has an inspection booked, so a second one is refused.
      const again = await admin.post("/api/v1/inspections", { ...details(), workRequestId: wr });
      expect(again.status).toBe(409);
      expect(again.body.code).toBe("INSPECTION_ALREADY_BOOKED");
    });

    it("never takes both a project and a work request, nor neither", async () => {
      const wr = await newRequest();
      const admin = await as("admin@wasla.test");
      for (const body of [{ ...valid(), workRequestId: wr }, details(), { ...valid(), workRequestIds: [wr] }]) {
        const res = await admin.post("/api/v1/inspections", body);
        expect(res.status, JSON.stringify(body)).toBe(422);
        expect(res.body.code).toBe("VALIDATION_ERROR");
      }
      expect(await rowCount(siteInspection)).toBe(2);
    });

    it("refuses a work request that already has a project, is not Approved, or does not exist", async () => {
      const admin = await as("admin@wasla.test");
      const cases: [number, number, string][] = [
        // The fixture request's accepted quotations became projects Alpha and Beta.
        [ids.workRequest, 409, "WORK_REQUEST_HAS_PROJECT"],
        [await newRequest("Pending"), 409, "WORK_REQUEST_NOT_APPROVED"],
        [9999, 404, "WORK_REQUEST_NOT_FOUND"],
      ];
      for (const [workRequestId, status, code] of cases) {
        const res = await admin.post("/api/v1/inspections", { ...details(), workRequestId });
        expect(res.status, String(workRequestId)).toBe(status);
        expect(res.body.code).toBe(code);
      }
      expect(await rowCount(siteInspection)).toBe(2);
    });

    it("checks the project and engineer, and writes nothing when one is wrong", async () => {
      const admin = await as("admin@wasla.test");
      const cases: [object, number, string][] = [
        [{ projectId: 9999 }, 404, "PROJECT_NOT_FOUND"],
        [{ condEngineerId: ids.client }, 404, "ENGINEER_NOT_FOUND"],
        [{ estimatedCost: -1 }, 422, "VALIDATION_ERROR"],
        [{ assignmentDate: "2026-02-30" }, 422, "VALIDATION_ERROR"],
      ];
      for (const [change, status, code] of cases) {
        const res = await admin.post("/api/v1/inspections", { ...valid(), ...change });
        expect(res.status, JSON.stringify(change)).toBe(status);
        expect(res.body.code).toBe(code);
      }
      await db.update(userAccount).set({ Uacc_status: "Inactive" }).where(eq(userAccount.User_ID, ids.engineer));
      expect((await admin.post("/api/v1/inspections", valid())).body.code).toBe("ENGINEER_NOT_ACTIVE");

      expect(await rowCount(siteInspection)).toBe(2);
    });
  });

  describe("POST /warehouses", () => {
    const valid = () => ({ name: "  North depot ", address: "Ring Road, Obour", capacity: 2500.125, phone: "+20 2 2700 1100" });

    it("lets the Super Admin add a warehouse, which then shows in the list", async () => {
      const admin = await as("admin@wasla.test");
      const res = await admin.post("/api/v1/warehouses", valid());
      expect(res.status).toBe(201);
      expect(res.body).toEqual({ id: expect.any(Number), name: "North depot", address: "Ring Road, Obour", capacity: 2500.125, phone: "+20 2 2700 1100" });
      const list = await admin.get("/api/v1/warehouses");
      expect(list.body.items.map((w: { id: number }) => w.id)).toContain(res.body.id);

      // The phone is optional.
      const noPhone = await admin.post("/api/v1/warehouses", { ...valid(), phone: "" });
      expect(noPhone.status).toBe(201);
      expect(noPhone.body.phone).toBeNull();
    });

    it("refuses every other administrator type and role", async () => {
      for (const email of ["finance@wasla.test", "material@wasla.test"]) {
        const res = await (await as(email)).post("/api/v1/warehouses", valid());
        expect(res.status, email).toBe(403);
        expect(res.body.code).toBe("ADMIN_AREA_FORBIDDEN");
      }
      for (const email of ["supplier@wasla.test", "eng@wasla.test", "client@wasla.test"]) {
        expect((await (await as(email)).post("/api/v1/warehouses", valid())).status, email).toBe(403);
      }
    });

    it("checks each field and writes nothing when one is wrong", async () => {
      const admin = await as("admin@wasla.test");
      const before = (await admin.get("/api/v1/warehouses")).body.total;
      const bad: object[] = [
        { name: "  " },
        { address: "" },
        { capacity: 0 },
        { capacity: -5 },
        { capacity: 1.0001 },
        { capacity: "100" },
        { phone: "call me" },
        { phone: "1".repeat(21) },
        { name: "x".repeat(151) },
        { extra: true },
      ];
      for (const change of bad) {
        const res = await admin.post("/api/v1/warehouses", { ...valid(), ...change });
        expect(res.status, JSON.stringify(change)).toBe(422);
      }
      expect((await admin.get("/api/v1/warehouses")).body.total).toBe(before);
    });
  });

  describe("POST /company-material-requests", () => {
    const valid = () => ({
      warehouseId: ids.warehouse,
      issueDate: "2026-03-01",
      closingDate: "2026-03-10",
      items: [
        { materialCode: "ST-016", targetUnitPrice: 400 },
        { materialCode: "CM-042", targetUnitPrice: 11.5 },
      ],
    });

    it("opens a request for the session admin with its lines", async () => {
      const admin = await as("admin@wasla.test");
      const res = await admin.post("/api/v1/company-material-requests", { ...valid(), adminId: ids.admin });
      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        id: expect.any(Number),
        issueDate: "2026-03-01",
        closingDate: "2026-03-10",
        status: "Open",
        adminId: ids.admin,
        warehouseId: ids.warehouse,
        items: [
          { materialCode: "CM-042", targetUnitPrice: 11.5 },
          { materialCode: "ST-016", targetUnitPrice: 400 },
        ],
      });
      expect((await admin.get("/api/v1/company-material-requests")).body.total).toBe(2);
    });

    it("refuses quantities, duplicates, bad dates, unknown references and forged admins, writing nothing", async () => {
      const admin = await as("admin@wasla.test");
      const cases: [object, number, string][] = [
        [{ items: [{ materialCode: "ST-016", targetUnitPrice: 1, qty: 5 }] }, 422, "VALIDATION_ERROR"],
        [{ items: [{ materialCode: "ST-016", targetUnitPrice: 1 }, { materialCode: "ST-016", targetUnitPrice: 2 }] }, 422, "VALIDATION_ERROR"],
        [{ items: [] }, 422, "VALIDATION_ERROR"],
        [{ closingDate: "2026-02-01" }, 422, "VALIDATION_ERROR"],
        [{ adminId: ids.finance }, 422, "VALIDATION_ERROR"],
        [{ warehouseId: 9999 }, 404, "WAREHOUSE_NOT_FOUND"],
        [{ items: [{ materialCode: "ST-016", targetUnitPrice: 1 }, { materialCode: "XX-000", targetUnitPrice: 1 }] }, 404, "MATERIAL_NOT_FOUND"],
      ];
      for (const [change, status, code] of cases) {
        const res = await admin.post("/api/v1/company-material-requests", { ...valid(), ...change });
        expect(res.status, JSON.stringify(change)).toBe(status);
        expect(res.body.code).toBe(code);
      }
      expect(await rowCount(companyMaterialRequest)).toBe(1);
    });
  });

  describe("PATCH /payments/:payRef/verify", () => {
    // Administrators decide client payments: one the client recorded, with no admin yet.
    beforeEach(async () => {
      await db.insert(payment).values({ PAY_ref: "PAY-C1", PAYamount: "5000.00", PAYdate: new Date("2026-01-28T10:00:00Z"), PAYstatus: "Pending", Supplier_offer_id: null, Admin_id: null });
      await db.insert(paymentProject).values({ PAY_ref: "PAY-C1", Project_ID: ids.projects[0] });
    });

    it("verifies a Pending client payment as the session admin, now", async () => {
      const finance = await as("finance@wasla.test");
      const before = Date.now() - 1000;
      const res = await finance.patch("/api/v1/payments/PAY-C1/verify", { status: "Verified" });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ payRef: "PAY-C1", kind: "client", status: "Verified", adminId: ids.finance, projectId: ids.projects[0] });
      expect(Date.parse(res.body.verificationDate)).toBeGreaterThanOrEqual(before);
    });

    it("answers 409 once decided, even when two admins verify at the same time", async () => {
      const [admin, finance] = [await as("admin@wasla.test"), await as("finance@wasla.test")];
      const results = await Promise.all([
        admin.patch("/api/v1/payments/PAY-C1/verify", { status: "Verified" }),
        finance.patch("/api/v1/payments/PAY-C1/verify", { status: "Verified" }),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      const again = await admin.patch("/api/v1/payments/PAY-C1/verify", { status: "Rejected" });
      expect(again.status).toBe(409);
      expect(again.body.code).toBe("PAYMENT_ALREADY_DECIDED");
    });

    it("leaves supplier payments to the supplier", async () => {
      const admin = await as("admin@wasla.test");
      const res = await admin.patch("/api/v1/payments/PAY-1/verify", { status: "Verified" });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("SUPPLIER_VERIFIES");
      expect((await db.select().from(payment).where(eq(payment.PAY_ref, "PAY-1")))[0]!.PAYstatus).toBe("Pending");
    });

    it("answers 404 for an unknown reference and 422 for an unknown decision", async () => {
      const admin = await as("admin@wasla.test");
      expect((await admin.patch("/api/v1/payments/PAY-404/verify", { status: "Verified" })).status).toBe(404);
      expect((await admin.patch("/api/v1/payments/PAY-1/verify", { status: "Paid" })).status).toBe(422);
    });
  });
});
