import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/config/database.js";
import { payment, paymentProject, supplierOffer } from "../../src/db/index.js";
import { localIsoDate } from "../../src/shared/utils/dates.js";
import { ORIGIN, account, openTestDatabase, resetDatabase, signIn, testDatabaseUrl, type Fixtures, type TestApp } from "./admin-fixtures.js";

/**
 * Who does what with a payment:
 * - client payment: the Client records it for their own project; an Administrator verifies it.
 * - supplier payment: an Administrator records it for an Accepted offer; that offer's Supplier verifies it.
 */
describe.skipIf(!testDatabaseUrl)("Phase 8 payments by kind (PostgreSQL integration)", () => {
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

  const clientPayment = { payRef: "PAY-C1", amount: 120000, date: "2026-02-01", validationLink: "https://files.example/pay-c1.pdf" };

  describe("client payments", () => {
    it("the client records one for their own project, with no offer and no admin yet", async () => {
      const client = await as("client@wasla.test");
      const res = await client.post("/api/v1/payments", { ...clientPayment, projectId: ids.projects[0] });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ payRef: "PAY-C1", kind: "client", supplierOfferId: null, adminId: null, projectId: ids.projects[0], status: "Pending" });
      const [link] = await db.select().from(paymentProject).where(eq(paymentProject.PAY_ref, "PAY-C1"));
      expect(link!.Project_ID).toBe(ids.projects[0]);

      // The client sees it; an administrator verifies it and becomes Admin_id.
      expect((await client.get("/api/v1/payments")).body.items.map((p: { payRef: string }) => p.payRef)).toEqual(["PAY-C1"]);
      const finance = await as("finance@wasla.test");
      const verified = await finance.patch("/api/v1/payments/PAY-C1/verify", { status: "Verified" });
      expect(verified.body).toMatchObject({ status: "Verified", kind: "client", adminId: ids.finance });
    });

    it("accepts today's local date and refuses tomorrow's", async () => {
      // A plain day is judged against the server's local calendar day, so a payment made today is never
      // refused as "in the future" in the early hours east of Greenwich.
      const client = await as("client@wasla.test");
      const today = await client.post("/api/v1/payments", { ...clientPayment, date: localIsoDate(), projectId: ids.projects[0] });
      expect(today.status).toBe(201);
      const tomorrow = localIsoDate(new Date(Date.now() + 86_400_000));
      const future = await client.post("/api/v1/payments", { ...clientPayment, payRef: "PAY-C2", date: tomorrow, projectId: ids.projects[0] });
      expect(future.status).toBe(422);
      expect(JSON.stringify(future.body)).toContain("cannot be in the future");
      expect(await db.select().from(payment).where(eq(payment.PAY_ref, "PAY-C2"))).toHaveLength(0);
    });

    it("an administrator cannot record one, and a client cannot record a supplier payment", async () => {
      const admin = await as("admin@wasla.test");
      const byAdmin = await admin.post("/api/v1/payments", { ...clientPayment, kind: "client", projectId: ids.projects[0], adminId: ids.admin });
      expect(byAdmin.status).toBe(403);
      expect(byAdmin.body.code).toBe("CLIENT_RECORDS");

      const client = await as("client@wasla.test");
      expect((await client.post("/api/v1/payments", { ...clientPayment, kind: "supplier", supplierOfferId: ids.offer })).status).toBe(403);
      // No offer on a client payment, and the project is required.
      expect((await client.post("/api/v1/payments", { ...clientPayment, projectId: ids.projects[0], supplierOfferId: ids.offer })).status).toBe(422);
      expect((await client.post("/api/v1/payments", clientPayment)).status).toBe(422);
      expect(await db.select().from(payment).where(eq(payment.PAY_ref, "PAY-C1"))).toHaveLength(0);
    });

    it("another client's project answers 404 and nothing is written", async () => {
      await account(db, "client2@wasla.test", { role: "Client", address: "Alexandria" });
      const other = await as("client2@wasla.test");
      const res = await other.post("/api/v1/payments", { ...clientPayment, projectId: ids.projects[0] });
      expect(res.status).toBe(404);
      expect(res.body.code).toBe("PROJECT_NOT_FOUND");
      expect(await db.select().from(payment).where(eq(payment.PAY_ref, "PAY-C1"))).toHaveLength(0);

      // And it never sees the first client's payments.
      const client = await as("client@wasla.test");
      await client.post("/api/v1/payments", { ...clientPayment, projectId: ids.projects[0] });
      expect((await other.get("/api/v1/payments")).body.items).toEqual([]);
    });

    it("a supplier can neither see nor verify a client payment", async () => {
      const client = await as("client@wasla.test");
      await client.post("/api/v1/payments", { ...clientPayment, projectId: ids.projects[0] });
      const supplier = await as("supplier@wasla.test");
      expect((await supplier.get("/api/v1/payments")).body.items.map((p: { payRef: string }) => p.payRef)).not.toContain("PAY-C1");
      expect((await supplier.patch("/api/v1/payments/PAY-C1/verify", { status: "Verified" })).status).toBe(404);
      expect((await client.patch("/api/v1/payments/PAY-C1/verify", { status: "Verified" })).status).toBe(403);
    });
  });

  describe("supplier payments", () => {
    it("the admin records one for an Accepted offer; only that offer's supplier verifies it", async () => {
      await db.update(supplierOffer).set({ SOstatus: "Accepted" }).where(eq(supplierOffer.SO_ID, ids.offer));
      const admin = await as("admin@wasla.test");
      const created = await admin.post("/api/v1/payments", { payRef: "PAY-S1", amount: 900, date: "2026-02-01", supplierOfferId: ids.offer, adminId: ids.admin });
      expect(created.status).toBe(201);
      expect(created.body).toMatchObject({ kind: "supplier", adminId: ids.admin, status: "Pending" });

      expect((await admin.patch("/api/v1/payments/PAY-S1/verify", { status: "Verified" })).body.code).toBe("SUPPLIER_VERIFIES");
      await account(db, "supplier2@wasla.test", { role: "Supplier", taxRegNo: "TAX-2", address: "Suez" });
      expect((await (await as("supplier2@wasla.test")).patch("/api/v1/payments/PAY-S1/verify", { status: "Verified" })).status).toBe(404);

      const supplier = await as("supplier@wasla.test");
      const verified = await supplier.patch("/api/v1/payments/PAY-S1/verify", { status: "Verified" });
      expect(verified.status).toBe(200);
      // The recording admin stays on the payment.
      expect(verified.body).toMatchObject({ status: "Verified", adminId: ids.admin });
    });
  });

  it("filters the admin's list by kind", async () => {
    await (await as("client@wasla.test")).post("/api/v1/payments", { ...clientPayment, projectId: ids.projects[0] });
    const admin = await as("admin@wasla.test");
    expect((await admin.get("/api/v1/payments?kind=client")).body.items.map((p: { payRef: string }) => p.payRef)).toEqual(["PAY-C1"]);
    const suppliers = (await admin.get("/api/v1/payments?kind=supplier")).body.items;
    expect(suppliers.length).toBeGreaterThan(0);
    expect(suppliers.every((p: { kind: string }) => p.kind === "supplier")).toBe(true);
    expect((await admin.get("/api/v1/payments?kind=other")).status).toBe(422);
  });
});
