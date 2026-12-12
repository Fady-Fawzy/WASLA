import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/config/database.js";
import { administrator, payment, paymentProject, supplierOffer } from "../../src/db/index.js";
import { ORIGIN, account, openTestDatabase, resetDatabase, signIn, testDatabaseUrl, type Fixtures, type TestApp } from "./admin-fixtures.js";

/**
 * Admin types (Administrator.Atitle): the Super Admin does everything; the General Admin everything
 * except creating admins and material handling; the Material Admin material handling plus messages
 * and complaints. Every type may read the lookups pages need (accounts, projects, materials,
 * warehouses).
 */
describe.skipIf(!testDatabaseUrl)("Admin types (PostgreSQL integration)", () => {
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

  async function as(email: string) {
    const agent = await signIn(app, email);
    return {
      get: (path: string) => agent.get(path),
      post: (path: string, body: object) => agent.post(path).set("Origin", ORIGIN).send(body),
      patch: (path: string, body: object) => agent.patch(path).set("Origin", ORIGIN).send(body),
    };
  }

  const generalOnly = ["/api/v1/work-requests", "/api/v1/quotations", "/api/v1/inspections", "/api/v1/tasks"];
  const materialOnly = [
    "/api/v1/company-material-requests",
    "/api/v1/supplier-offers",
    "/api/v1/inventory/warehouse-stock",
    "/api/v1/inventory/project-stock",
    "/api/v1/project-material-requests",
    "/api/v1/material-transfers",
  ];
  const everyone = ["/api/v1/accounts", "/api/v1/projects", "/api/v1/materials", "/api/v1/warehouses", "/api/v1/complaints", "/api/v1/messages", "/api/v1/payments"];

  it("shows each admin type only its own lists, and the Super Admin all of them", async () => {
    const general = await as("finance@wasla.test");
    const material = await as("material@wasla.test");
    const superAdmin = await as("admin@wasla.test");
    for (const path of generalOnly) {
      expect((await general.get(path)).status, path).toBe(200);
      const refused = await material.get(path);
      expect([refused.status, refused.body.code], path).toEqual([403, "ADMIN_AREA_FORBIDDEN"]);
      expect((await superAdmin.get(path)).status, path).toBe(200);
    }
    for (const path of materialOnly) {
      expect((await material.get(path)).status, path).toBe(200);
      expect((await general.get(path)).status, path).toBe(403);
      expect((await superAdmin.get(path)).status, path).toBe(200);
    }
    for (const path of everyone) {
      expect((await general.get(path)).status, path).toBe(200);
      expect((await material.get(path)).status, path).toBe(200);
    }
  });

  it("refuses each type the other type's writes", async () => {
    const general = await as("finance@wasla.test");
    const material = await as("material@wasla.test");
    // Material handling is not the General Admin's.
    expect((await general.post("/api/v1/company-material-requests", { adminId: ids.finance, warehouseId: ids.warehouse, items: [] })).status).toBe(403);
    expect((await general.post(`/api/v1/supplier-offers/${ids.offer}/decision`, { status: "Accepted" })).status).toBe(403);
    expect((await general.post("/api/v1/material-transfers", {})).status).toBe(403);
    // Project work, accounts and client payments are not the Material Admin's.
    expect((await material.patch(`/api/v1/projects/${ids.projects[0]}`, { status: "On hold" })).status).toBe(403);
    expect((await material.post(`/api/v1/work-requests/${ids.workRequest}/decision`, { decision: "Approved" })).status).toBe(403);
    expect((await material.patch(`/api/v1/accounts/${ids.engineer}/status`, { status: "Inactive" })).status).toBe(403);
    expect((await material.patch(`/api/v1/workers/${ids.engineer}/assignment`, {})).status).toBe(403);
  });

  it("splits payments: the Material Admin pays suppliers, the General Admin verifies clients", async () => {
    await db.update(supplierOffer).set({ SOstatus: "Accepted" }).where(eq(supplierOffer.SO_ID, ids.offer));
    await db.insert(payment).values({ PAY_ref: "PAY-C1", PAYamount: "50.00", PAYdate: new Date("2026-02-01T10:00:00Z"), PAYstatus: "Pending", Supplier_offer_id: null, Admin_id: null });
    await db.insert(paymentProject).values({ PAY_ref: "PAY-C1", Project_ID: ids.projects[0] });
    const general = await as("finance@wasla.test");
    const material = await as("material@wasla.test");

    const refs = async (who: typeof general) => (await who.get("/api/v1/payments")).body.items.map((p: { payRef: string }) => p.payRef).sort();
    expect(await refs(general)).toEqual(["PAY-C1"]);
    expect(await refs(material)).toEqual(["PAY-1", "PAY-2"]);

    const supplierPayment = { payRef: "PAY-S9", amount: 10, date: "2026-02-01", supplierOfferId: ids.offer };
    expect((await general.post("/api/v1/payments", { ...supplierPayment, adminId: ids.finance })).status).toBe(403);
    const recorded = await material.post("/api/v1/payments", { ...supplierPayment, adminId: ids.materialAdmin });
    expect(recorded.status).toBe(201);
    expect(recorded.body.adminId).toBe(ids.materialAdmin);

    expect((await material.patch("/api/v1/payments/PAY-C1/verify", { status: "Verified" })).status).toBe(403);
    expect((await general.patch("/api/v1/payments/PAY-C1/verify", { status: "Verified" })).body).toMatchObject({ status: "Verified", adminId: ids.finance });
  });

  it("only the Super Admin creates admins, of the General or Material type", async () => {
    const body = { role: "Administrator", name: "Mai", email: "mai@wasla.test", password: "Initial12345", administrator: { title: "Material Admin", department: "Procurement", salary: 1 } };
    expect((await (await as("finance@wasla.test")).post("/api/v1/accounts/staff", body)).status).toBe(403);
    expect((await (await as("material@wasla.test")).post("/api/v1/accounts/staff", body)).status).toBe(403);
    const superAdmin = await as("admin@wasla.test");
    const superTitle = await superAdmin.post("/api/v1/accounts/staff", { ...body, administrator: { ...body.administrator, title: "Super Admin" } });
    expect(superTitle.status).toBe(422);
    const created = await superAdmin.post("/api/v1/accounts/staff", body);
    expect(created.status).toBe(201);
    expect(created.body.administrator.title).toBe("Material Admin");
  });

  it("only the Super Admin changes an admin's status, and nobody changes the Super Admin's", async () => {
    const general = await as("finance@wasla.test");
    const onAdmin = await general.patch(`/api/v1/accounts/${ids.materialAdmin}/status`, { status: "Inactive" });
    expect([onAdmin.status, onAdmin.body.code]).toEqual([403, "SUPER_ADMIN_ONLY"]);
    const onSuper = await general.patch(`/api/v1/accounts/${ids.admin}/status`, { status: "Inactive" });
    expect([onSuper.status, onSuper.body.code]).toEqual([403, "SUPER_ADMIN_PROTECTED"]);
    // The General Admin still manages other accounts.
    expect((await general.patch(`/api/v1/accounts/${ids.engineer}/status`, { status: "Inactive" })).status).toBe(200);
    expect((await (await as("admin@wasla.test")).patch(`/api/v1/accounts/${ids.materialAdmin}/status`, { status: "Inactive" })).status).toBe(200);
  });

  it("complaints go to the Super Admin: other admins file and see their own, only the Super Admin sees and resolves all", async () => {
    const general = await as("finance@wasla.test");
    const material = await as("material@wasla.test");
    const superAdmin = await as("admin@wasla.test");
    const before = (await superAdmin.get("/api/v1/complaints")).body.total;

    const filed = await general.post("/api/v1/complaints", { compUserId: ids.finance, subject: "Laptop broken", body: "Needs repair" });
    expect(filed.status).toBe(201);
    expect(filed.body).toMatchObject({ status: "Open", compUserId: ids.finance });
    expect((await material.post("/api/v1/complaints", { subject: "Truck late", body: "Again" })).status).toBe(201);

    expect((await general.get("/api/v1/complaints")).body.items.map((c: { subject: string }) => c.subject)).toEqual(["Laptop broken"]);
    expect((await material.get("/api/v1/complaints")).body.items.map((c: { subject: string }) => c.subject)).toEqual(["Truck late"]);
    expect((await superAdmin.get("/api/v1/complaints")).body.total).toBe(before + 2);

    for (const admin of [general, material]) {
      const refused = await admin.patch(`/api/v1/complaints/${filed.body.id}/status`, { status: "Resolved" });
      expect([refused.status, refused.body.code]).toEqual([403, "ADMIN_AREA_FORBIDDEN"]);
    }
    expect((await superAdmin.patch(`/api/v1/complaints/${filed.body.id}/status`, { status: "Resolved" })).body.status).toBe("Resolved");

    const own = await superAdmin.post("/api/v1/complaints", { subject: "S", body: "b" });
    expect([own.status, own.body.code]).toEqual([403, "SUPER_ADMIN_RECEIVES_COMPLAINTS"]);
  });

  it("an admin without a recognised type is refused everywhere", async () => {
    const userId = await account(db, "untyped@wasla.test", { role: "Administrator", title: "Manager", department: "Ops", salary: 1 });
    const untyped = await as("untyped@wasla.test");
    const res = await untyped.get("/api/v1/accounts");
    expect([res.status, res.body.code]).toEqual([403, "ADMIN_TYPE_UNKNOWN"]);
    expect((await untyped.get("/api/v1/supplier-offers")).status).toBe(403);
    // Fixed by giving the account a type.
    await db.update(administrator).set({ Atitle: "General Admin" }).where(eq(administrator.User_ID, userId));
    expect((await untyped.get("/api/v1/accounts")).status).toBe(200);
  });
});
