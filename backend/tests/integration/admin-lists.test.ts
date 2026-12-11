import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/config/database.js";
import { ORIGIN, openTestDatabase, resetDatabase, signIn, testDatabaseUrl, type Fixtures, type TestApp } from "./admin-fixtures.js";

const LISTS = [
  "/api/v1/work-requests",
  "/api/v1/projects",
  "/api/v1/inspections",
  "/api/v1/materials",
  "/api/v1/warehouses",
  "/api/v1/company-material-requests",
  "/api/v1/payments",
  "/api/v1/complaints",
  "/api/v1/messages",
];

describe.skipIf(!testDatabaseUrl)("admin dashboard lists (PostgreSQL integration)", () => {
  let db: Database;
  let app: TestApp;
  let ids: Fixtures;
  const signedIn = (email: string) => signIn(app, email);

  beforeAll(() => {
    db = openTestDatabase();
  });

  afterAll(async () => {
    await db?.$client.end();
  });

  beforeEach(async () => {
    ({ app, ids } = await resetDatabase(db));
  });

  it("requires a session for every list", async () => {
    for (const path of LISTS) {
      const res = await request(app).get(path);
      expect(res.status, path).toBe(401);
    }
  });

  it("refuses roles a list is not meant for (role scoping is covered in role-scoping.test.ts)", async () => {
    // Engineers may list projects, inspections, materials, their own messages and their own complaints.
    const engineer = await signedIn("eng@wasla.test");
    const engineerLists = ["/api/v1/projects", "/api/v1/inspections", "/api/v1/materials", "/api/v1/messages", "/api/v1/complaints"];
    for (const path of LISTS.filter((p) => !engineerLists.includes(p))) {
      const res = await engineer.get(path);
      expect(res.status, path).toBe(403);
      expect(res.body.code).toBe("ROLE_FORBIDDEN");
    }
    const mine = await engineer.get("/api/v1/messages");
    expect(mine.status).toBe(200);
    expect(mine.body.items.map((m: { subject: string }) => m.subject)).toEqual(["Not admin's", "To admin"]);
  });

  it("lists projects with the ProjectDto shape, paging and a status filter", async () => {
    const admin = await signedIn("admin@wasla.test");
    const all = await admin.get("/api/v1/projects?page=1&pageSize=1");
    expect(all.status).toBe(200);
    expect(all.body).toMatchObject({ total: 2, page: 1, pageSize: 1 });
    expect(all.body.items).toEqual([
      {
        id: ids.projects[0],
        name: "Alpha",
        location: "Cairo",
        approvedBudget: 1500.5,
        status: "In progress",
        completionPercent: 12.5,
        startDate: "2026-01-10",
        targetDate: "2026-06-10",
        actualEndDate: null,
        leaderEngId: ids.engineer,
        leaderEngName: "eng",
        assignmentDate: "2026-01-10",
        clientQuotationId: expect.any(Number),
      },
    ]);
    const onHold = await admin.get("/api/v1/projects?status=On%20hold");
    expect(onHold.body.items.map((p: { name: string }) => p.name)).toEqual(["Beta"]);

    const badPage = await admin.get("/api/v1/projects?pageSize=101");
    expect(badPage.status).toBe(422);
  });

  it("lists work requests with the client's name, and filters them", async () => {
    const admin = await signedIn("admin@wasla.test");
    const res = await admin.get("/api/v1/work-requests");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      items: [
        {
          id: ids.workRequest,
          title: "Tower",
          description: "d",
          siteAddress: "a",
          submissionDate: "2026-01-01T10:00:00.000Z",
          status: "Approved",
          clientId: ids.client,
          clientName: "client",
        },
      ],
      total: 1,
      page: 1,
      pageSize: 20,
    });
    expect((await admin.get("/api/v1/work-requests?q=tow")).body.total).toBe(1);
    expect((await admin.get("/api/v1/work-requests?q=100%25")).body.total).toBe(0);
    expect((await admin.get("/api/v1/work-requests?status=Pending")).body.total).toBe(0);
    expect((await admin.get(`/api/v1/work-requests?clientId=${ids.supplier}`)).body.total).toBe(0);
  });

  it("lists inspections with their linked work requests and filters by work request", async () => {
    const admin = await signedIn("admin@wasla.test");
    const res = await admin.get("/api/v1/inspections");
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
    expect(res.body.items[0]).toEqual({
      id: ids.inspection,
      date: "2026-02-01T09:00:00.000Z",
      description: "Slab check",
      notes: null,
      estimatedCost: 450,
      status: "Scheduled",
      condEngineerId: ids.engineer,
      condEngineerName: "eng",
      assignmentDate: "2026-01-20",
      projectId: ids.projects[0],
      workRequestIds: [ids.workRequest],
      siteAddress: "a",
    });
    expect(res.body.items[1].workRequestIds).toEqual([]);
    expect(res.body.items[1].siteAddress).toBeNull();

    const linked = await admin.get(`/api/v1/inspections?workRequestId=${ids.workRequest}`);
    expect(linked.body.items.map((i: { id: number }) => i.id)).toEqual([ids.inspection]);
  });

  it("lists materials and warehouses", async () => {
    const admin = await signedIn("admin@wasla.test");
    const materials = await admin.get("/api/v1/materials");
    expect(materials.body).toEqual({
      items: [
        { code: "CM-042", name: "Cement", unitOfMeasure: "bags" },
        { code: "ST-016", name: "Steel", unitOfMeasure: "t" },
      ],
      total: 2,
      page: 1,
      pageSize: 100,
    });
    const warehouses = await admin.get("/api/v1/warehouses");
    expect(warehouses.body.items).toEqual([{ id: ids.warehouse, name: "Central", address: "East Cairo", capacity: 5000.5, phone: null }]);
  });

  it("lists company material requests with their target-price lines", async () => {
    const admin = await signedIn("admin@wasla.test");
    const res = await admin.get("/api/v1/company-material-requests");
    expect(res.body.items).toEqual([
      {
        id: ids.cmr,
        issueDate: "2026-01-15",
        closingDate: null,
        status: "Open",
        adminId: ids.admin,
        warehouseId: ids.warehouse,
        items: [
          { materialCode: "CM-042", targetUnitPrice: 12 },
          { materialCode: "ST-016", targetUnitPrice: 415.25 },
        ],
      },
    ]);
    const closed = await admin.get("/api/v1/company-material-requests?status=Closed");
    expect(closed.body).toMatchObject({ items: [], total: 0 });
  });

  it("lists payments newest first with the linked project and filters by project", async () => {
    const admin = await signedIn("admin@wasla.test");
    const res = await admin.get("/api/v1/payments");
    expect(res.body.items.map((p: { payRef: string }) => p.payRef)).toEqual(["PAY-2", "PAY-1"]);
    expect(res.body.items[1]).toEqual({
      payRef: "PAY-1",
      kind: "supplier",
      amount: 800.1,
      date: "2026-01-20T10:00:00.000Z",
      status: "Pending",
      validationLink: null,
      supplierOfferId: ids.offer,
      adminId: ids.admin,
      adminName: "admin",
      verificationDate: null,
      projectId: ids.projects[0],
    });
    const forProject = await admin.get(`/api/v1/payments?projectId=${ids.projects[0]}`);
    expect(forProject.body).toMatchObject({ total: 1, items: [{ payRef: "PAY-1" }] });
  });

  it("lists complaints newest first and validates the status filter", async () => {
    const admin = await signedIn("admin@wasla.test");
    const res = await admin.get("/api/v1/complaints");
    expect(res.body.items.map((c: { subject: string }) => c.subject)).toEqual(["Newer", "Older"]);
    expect(res.body.items[0]).toMatchObject({ status: "Open", compUserId: ids.supplier, sentDate: "2026-01-05T10:00:00.000Z" });
    const open = await admin.get("/api/v1/complaints?status=Open");
    expect(open.body.total).toBe(1);
    const bad = await admin.get("/api/v1/complaints?status=Closed");
    expect(bad.status).toBe(422);
  });

  it("shows an admin only the messages they sent or received", async () => {
    const admin = await signedIn("admin@wasla.test");
    const res = await admin.get("/api/v1/messages");
    expect(res.body.items.map((m: { subject: string }) => m.subject)).toEqual(["From admin", "To admin"]);
    expect(res.body.items[0]).toMatchObject({ senderId: ids.admin, recipientId: ids.supplier });
    const withEngineer = await admin.get(`/api/v1/messages?counterpartyUserId=${ids.engineer}`);
    expect(withEngineer.body.items.map((m: { subject: string }) => m.subject)).toEqual(["To admin"]);
  });

  it("validates a project body before creating anything", async () => {
    const admin = await signedIn("admin@wasla.test");
    const res = await admin.post("/api/v1/projects").set("Origin", ORIGIN).send({ name: "x" });
    expect(res.status).toBe(422);
  });
});
