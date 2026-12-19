// The stored procedures and report functions of database/stored-procedures.sql, called the way the API calls them.
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/config/database.js";
import { administrator, clientQuotation, payment, paymentProject, project, userAccount, workRequest } from "../../src/db/index.js";
import { openTestDatabase, resetDatabase, signIn, testDatabaseUrl, type Fixtures, type TestApp } from "./admin-fixtures.js";

describe.skipIf(!testDatabaseUrl)("stored procedures and management reports (PostgreSQL integration)", () => {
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

  const setAdminType = async (title: string) => {
    const [admin] = await db.select({ id: userAccount.User_ID }).from(userAccount).where(eq(userAccount.Uemail, "admin@wasla.test"));
    await db.update(administrator).set({ Atitle: title }).where(eq(administrator.User_ID, admin!.id));
  };

  it("keeps at least five stored procedures in the database", async () => {
    const { rows } = await db.execute<{ n: number }>(
      sql`SELECT count(*)::int AS n FROM information_schema.routines WHERE routine_schema = 'dbo' AND routine_type = 'PROCEDURE'`,
    );
    expect(rows[0]!.n).toBeGreaterThanOrEqual(5);
  });

  it("records a client payment only for that client's project, once per reference, with nothing left behind on refusal", async () => {
    const [owned] = await db
      .select({ projectId: project.P_ID, clientId: workRequest.Client_id })
      .from(project)
      .innerJoin(clientQuotation, eq(clientQuotation.CQ_ID, project.Client_quotation_id))
      .innerJoin(workRequest, eq(workRequest.WR_ID, clientQuotation.Work_request_id));
    const call = (clientId: number, ref: string) =>
      db.execute(sql`CALL dbo.sp_record_client_payment(${clientId}, ${owned!.projectId}, ${ref}, 250.5, '2026-12-01 10:00', NULL)`);
    const refusal = (code: string, detail: string) => ({ cause: { code, detail } });

    await expect(call(owned!.clientId + 1000, "PAY-X")).rejects.toMatchObject(refusal("WA404", "PROJECT_NOT_FOUND"));
    expect(await db.select().from(payment).where(eq(payment.PAY_ref, "PAY-X"))).toEqual([]);
    await call(owned!.clientId, "PAY-X");
    await expect(call(owned!.clientId, "PAY-X")).rejects.toMatchObject(refusal("WA409", "PAYMENT_REF_TAKEN"));
    const [saved] = await db.select().from(payment).where(eq(payment.PAY_ref, "PAY-X"));
    expect(saved).toMatchObject({ PAYamount: "250.50", PAYstatus: "Pending", Supplier_offer_id: null, Admin_id: null });
    expect(await db.select().from(paymentProject).where(eq(paymentProject.PAY_ref, "PAY-X"))).toHaveLength(1);
  });

  it("calculates count, minimum, average, maximum and total over every project", async () => {
    const [base] = await db.select().from(project);
    const { P_ID: _id, ...copy } = base!;
    await db.delete(project).where(sql`${project.P_ID} NOT IN (SELECT "Project_ID" FROM dbo."ProjectTask" UNION SELECT "P_ID" FROM dbo."SiteInspection" WHERE "P_ID" IS NOT NULL UNION SELECT "Project_ID" FROM dbo."PaymentProject" UNION SELECT ${base!.P_ID}::int)`);
    await db.update(project).set({ Papproved_budget: "100.00", Pstatus: "In progress" });
    await db.insert(project).values([{ ...copy, Papproved_budget: "400.00", Pstatus: "On hold" }]);
    const budgets = (await db.select({ budget: project.Papproved_budget }).from(project)).map((row) => Number(row.budget));

    const admin = await signIn(app, "admin@wasla.test");
    const res = await admin.get("/api/v1/reports/statistics");
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeGreaterThanOrEqual(8);
    const report = res.body.items.find((item: { key: string }) => item.key === "projectBudgets");
    const total = budgets.reduce((a, b) => a + b, 0);
    expect(report.overall).toEqual({ records: budgets.length, minimum: 100, average: Math.round((total / budgets.length) * 100) / 100, maximum: 400, total });
    expect(report.groups.find((g: { name: string }) => g.name === "On hold")).toMatchObject({ records: 1, minimum: 400, maximum: 400 });
  });

  it("lists one row per project, engineer, supplier and material", async () => {
    const admin = await signIn(app, "admin@wasla.test");
    const tables = { projects: "Project", engineers: "Engineer", suppliers: "Supplier", materials: "Material" };
    for (const [report, table] of Object.entries(tables)) {
      const res = await admin.get(`/api/v1/reports/details/${report}`);
      expect(res.status, report).toBe(200);
      const { rows } = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM dbo.${sql.identifier(table)}`);
      expect(res.body.items.length, report).toBe(rows[0]!.n);
    }
    expect((await admin.get("/api/v1/reports/details/projects")).body.items[0]).toMatchObject({ projectName: expect.any(String), budget: expect.any(Number) });
    expect((await admin.get("/api/v1/reports/details/secrets")).status).toBe(422);
  });

  it("keeps material reports from the General Admin, and all reports from everyone else", async () => {
    expect(ids).toBeTruthy();
    const engineer = await signIn(app, "eng@wasla.test");
    expect((await engineer.get("/api/v1/reports/statistics")).status).toBe(403);

    await setAdminType("General Admin");
    const general = await signIn(app, "admin@wasla.test");
    const keys = (await general.get("/api/v1/reports/statistics")).body.items.map((item: { key: string }) => item.key);
    expect(keys).toContain("clientPayments");
    expect(keys).not.toContain("supplierPayments");
    expect((await general.get("/api/v1/reports/details/projects")).status).toBe(200);
    expect((await general.get("/api/v1/reports/details/suppliers")).status).toBe(403);

    await setAdminType("Material Admin");
    expect((await general.get("/api/v1/reports/statistics")).status).toBe(403);
  });
});
