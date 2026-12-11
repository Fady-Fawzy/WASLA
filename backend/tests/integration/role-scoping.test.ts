import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/config/database.js";
import {
  clientQuotation,
  companyMaterialRequest,
  complaint,
  payment,
  project,
  projectTask,
  siteInspection,
  supplierOffer,
  worker,
  workRequest,
  workRequestSiteInspection,
} from "../../src/db/index.js";
import { ORIGIN, account, openTestDatabase, resetDatabase, signIn, testDatabaseUrl, type Fixtures, type TestApp } from "./admin-fixtures.js";

/** Sorts ids by value (Array#sort alone compares numbers as strings: 10 before 9). */
const sorted = <T extends number | string>(items: T[]) => [...items].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

/**
 * Phase 4: each list shows a non-Administrator only their own rows. On top of the shared fixtures
 * (client and engineer own projects Alpha and Beta), a second client, engineer and supplier own
 * their own rows, so every scope has something it must leave out.
 */
describe.skipIf(!testDatabaseUrl)("role-scoped lists (PostgreSQL integration)", () => {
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
    const eng2 = await account(db, "eng2@wasla.test", { role: "Engineer", specialization: "MEP", yearsOfExp: 3, salary: 700 });
    const client2 = await account(db, "client2@wasla.test", { role: "Client", address: "Alex" });
    const supplier2 = await account(db, "supplier2@wasla.test", { role: "Supplier", taxRegNo: "TAX-2", address: "Suez" });
    const workerId = await account(db, "worker@wasla.test", { role: "Worker", salary: 300, skills: "Formwork", availability: true });

    const [wr2] = await db
      .insert(workRequest)
      .values({ WRtitle: "Gamma site", WRdescription: "d", WRsite_address: "Alex", WRsubmission_date: new Date("2026-01-03T10:00:00Z"), WRstatus: "Approved", Client_id: client2 })
      .returning({ id: workRequest.WR_ID });
    const [cq] = await db
      .insert(clientQuotation)
      .values({ CQissue_date: "2026-01-04", CQvalid_until_date: "2026-02-04", CQproposed_total_amount: "50.00", QCdecision_status: "Accepted", Admin_id: ids.admin, Work_request_id: wr2!.id })
      .returning({ id: clientQuotation.CQ_ID });
    const [gamma] = await db
      .insert(project)
      .values({ Pname: "Gamma", Plocation: "Alex", Papproved_budget: "50.00", Pstatus: "In progress", Pstart_date: "2026-01-05", Ptarget_date: "2026-05-05", Leader_eng_id: eng2, Assignment_date: "2026-01-05", Client_quotation_id: cq!.id })
      .returning({ id: project.P_ID });

    // eng2 supervises a task on Beta, and the worker is assigned to it.
    const [task] = await db
      .insert(projectTask)
      .values({ PTname: "Pour", PTstart_date: "2026-01-10", PTdeadline_date: "2026-01-20", PTtask_status: "In progress", Supervisor_eng_id: eng2, Project_ID: ids.projects[1] })
      .returning({ id: projectTask.PT_ID });
    await db.update(worker).set({ Task_ID: task!.id, Assignment_date: "2026-01-10", Wavailability: false }).where(eq(worker.User_ID, workerId));

    const [conductedByEng1, linkedToClient1] = await db
      .insert(siteInspection)
      .values([
        { SIdate: new Date("2026-02-10T09:00:00Z"), SIdescription: "Gamma check by eng1", SIestimated_cost: "10.00", SIstatus: "Scheduled", Cond_Engineer_ID: ids.engineer, Assignment_date: "2026-02-01", P_ID: gamma!.id },
        { SIdate: new Date("2026-02-11T09:00:00Z"), SIdescription: "Gamma check for WR-1", SIestimated_cost: "10.00", SIstatus: "Scheduled", Cond_Engineer_ID: eng2, Assignment_date: "2026-02-01", P_ID: gamma!.id },
      ])
      .returning({ id: siteInspection.SI_ID });
    await db.insert(workRequestSiteInspection).values({ SI_ID: linkedToClient1!.id, WR_ID: ids.workRequest });

    // A closed request supplier2 bid on (they still see it) and one nobody bid on (hidden from suppliers).
    const [bidOn, untouched] = await db
      .insert(companyMaterialRequest)
      .values([
        { CMRissue_date: "2026-01-02", CMR_status: "Closed", Admin_id: ids.admin, Warehouse_id: ids.warehouse },
        { CMRissue_date: "2026-01-03", CMR_status: "Closed", Admin_id: ids.admin, Warehouse_id: ids.warehouse },
      ])
      .returning({ id: companyMaterialRequest.CMR_ID });
    const [offer2] = await db
      .insert(supplierOffer)
      .values({ SOsubmission_date: new Date("2026-01-04T10:00:00Z"), SOstatus: "Rejected", SOvalidity_days: 7, Supplier_id: supplier2, Company_material_request_id: bidOn!.id })
      .returning({ id: supplierOffer.SO_ID });
    await db.insert(payment).values({ PAY_ref: "PAY-3", PAYamount: "5.00", PAYdate: new Date("2026-01-27T10:00:00Z"), PAYstatus: "Pending", Supplier_offer_id: offer2!.id, Admin_id: ids.admin });
    await db.insert(complaint).values({ COMsubject: "Client2's", COMbody: "b", COMsent_date: new Date("2026-01-06T10:00:00Z"), COMstatus: "Open", Comp_User_ID: client2 });

    return { eng2, client2, supplier2, workerId, gamma: gamma!.id, wr2: wr2!.id, conductedByEng1: conductedByEng1!.id, linkedToClient1: linkedToClient1!.id, bidOn: bidOn!.id, untouched: untouched!.id, offer2: offer2!.id };
  }

  /** Signs in as `email` and returns a getter for one field of every item of a list. */
  async function viewAs(email: string) {
    const agent = await signIn(app, email);
    return async (path: string, field = "id") => {
      const res = await agent.get(path);
      expect(res.status, `${email} GET ${path}`).toBe(200);
      return sorted<number | string>(res.body.items.map((item: Record<string, number | string>) => item[field]));
    };
  }

  async function statusFor(email: string, method: "get" | "post" | "patch", path: string) {
    const agent = await signIn(app, email);
    return (await agent[method](path).set("Origin", ORIGIN).send({})).status;
  }

  it("shows each role only its own projects", async () => {
    const [alpha, beta] = ids.projects;
    expect(await (await viewAs("admin@wasla.test"))("/api/v1/projects")).toEqual(sorted([alpha, beta, more.gamma]));
    expect(await (await viewAs("client@wasla.test"))("/api/v1/projects")).toEqual([alpha, beta]);
    expect(await (await viewAs("client2@wasla.test"))("/api/v1/projects")).toEqual([more.gamma]);
    // Leads Alpha and Beta, and conducts an inspection on Gamma.
    expect(await (await viewAs("eng@wasla.test"))("/api/v1/projects")).toEqual(sorted([alpha, beta, more.gamma]));
    // Leads Gamma, supervises a task on Beta.
    expect(await (await viewAs("eng2@wasla.test"))("/api/v1/projects")).toEqual(sorted([beta, more.gamma]));
    expect(await (await viewAs("worker@wasla.test"))("/api/v1/projects")).toEqual([beta]);
    expect(await statusFor("supplier@wasla.test", "get", "/api/v1/projects")).toBe(403);
  });

  it("shows engineers the inspections they conduct or lead, and clients those on their projects or requests", async () => {
    const all = await (await viewAs("admin@wasla.test"))("/api/v1/inspections");
    expect(all).toHaveLength(4);
    const si1 = ids.inspection;
    const si2 = all.find((id) => ![si1, more.conductedByEng1, more.linkedToClient1].includes(id as number))!;

    // eng1 leads Alpha and Beta, and conducts one Gamma inspection.
    expect(await (await viewAs("eng@wasla.test"))("/api/v1/inspections")).toEqual(sorted([si1, si2, more.conductedByEng1]));
    // eng2 leads Gamma; supervising a task on Beta does not reveal Beta's inspections.
    expect(await (await viewAs("eng2@wasla.test"))("/api/v1/inspections")).toEqual(sorted([more.conductedByEng1, more.linkedToClient1]));
    // client1 owns Alpha and Beta, and one Gamma inspection is linked to their work request.
    expect(await (await viewAs("client@wasla.test"))("/api/v1/inspections")).toEqual(sorted([si1, si2, more.linkedToClient1]));
    expect(await (await viewAs("client2@wasla.test"))("/api/v1/inspections")).toEqual(sorted([more.conductedByEng1, more.linkedToClient1]));
    expect(await statusFor("worker@wasla.test", "get", "/api/v1/inspections")).toBe(403);
  });

  it("shows clients only their own work requests, whatever clientId they ask for", async () => {
    const client1 = await viewAs("client@wasla.test");
    expect(await client1("/api/v1/work-requests")).toEqual([ids.workRequest]);
    expect(await client1(`/api/v1/work-requests?clientId=${more.client2}`)).toEqual([ids.workRequest]);
    expect(await (await viewAs("client2@wasla.test"))("/api/v1/work-requests")).toEqual([more.wr2]);
    expect(await statusFor("eng@wasla.test", "get", "/api/v1/work-requests")).toBe(403);
  });

  it("escapes LIKE wildcards in the work-request search", async () => {
    await db.insert(workRequest).values({ WRtitle: "100% steel frame", WRdescription: "d", WRsite_address: "x", WRsubmission_date: new Date("2026-01-09T10:00:00Z"), WRstatus: "Pending", Client_id: ids.client });
    const admin = await viewAs("admin@wasla.test");
    expect(await admin("/api/v1/work-requests?q=100%25", "title")).toEqual(["100% steel frame"]);
    // "_" is a literal underscore, not "any one character".
    expect(await admin("/api/v1/work-requests?q=T_wer", "title")).toEqual([]);
  });

  it("shows suppliers open requests plus those they bid on, and only their own payments", async () => {
    expect(await (await viewAs("admin@wasla.test"))("/api/v1/company-material-requests")).toEqual(sorted([ids.cmr, more.bidOn, more.untouched]));
    expect(await (await viewAs("supplier@wasla.test"))("/api/v1/company-material-requests")).toEqual([ids.cmr]);
    expect(await (await viewAs("supplier2@wasla.test"))("/api/v1/company-material-requests")).toEqual(sorted([ids.cmr, more.bidOn]));

    const supplier1 = await viewAs("supplier@wasla.test");
    expect(await supplier1("/api/v1/payments", "payRef")).toEqual(["PAY-1", "PAY-2"]);
    expect(await supplier1(`/api/v1/payments?supplierOfferId=${more.offer2}`, "payRef")).toEqual([]);
    expect(await (await viewAs("supplier2@wasla.test"))("/api/v1/payments", "payRef")).toEqual(["PAY-3"]);
    // Clients see only client payments for their own projects; the fixtures have none.
    expect(await (await viewAs("client@wasla.test"))("/api/v1/payments", "payRef")).toEqual([]);
    expect(await statusFor("eng@wasla.test", "get", "/api/v1/payments")).toBe(403);
  });

  it("shows clients, suppliers, engineers and workers only the complaints they sent", async () => {
    expect(await (await viewAs("client@wasla.test"))("/api/v1/complaints", "subject")).toEqual(["Older"]);
    expect(await (await viewAs("supplier@wasla.test"))("/api/v1/complaints", "subject")).toEqual(["Newer"]);
    expect(await (await viewAs("client2@wasla.test"))("/api/v1/complaints", "subject")).toEqual(["Client2's"]);
    // Engineers and workers can file complaints now, and see only their own (none are filed here).
    expect(await (await viewAs("eng@wasla.test"))("/api/v1/complaints", "subject")).toEqual([]);
    expect(await (await viewAs("worker@wasla.test"))("/api/v1/complaints", "subject")).toEqual([]);
  });

  it("opens the catalogs to the roles that use them", async () => {
    expect(await (await viewAs("eng@wasla.test"))("/api/v1/materials", "code")).toEqual(["CM-042", "ST-016"]);
    expect(await (await viewAs("supplier@wasla.test"))("/api/v1/materials", "code")).toEqual(["CM-042", "ST-016"]);
    expect(await (await viewAs("supplier@wasla.test"))("/api/v1/warehouses")).toEqual([ids.warehouse]);
    expect(await statusFor("client@wasla.test", "get", "/api/v1/materials")).toBe(403);
    expect(await statusFor("eng@wasla.test", "get", "/api/v1/warehouses")).toBe(403);
  });

  it("keeps every write Administrator-only for the roles that can now read", async () => {
    expect(await statusFor("client@wasla.test", "patch", "/api/v1/complaints/1/status")).toBe(403);
    // Payments are the exception: the offer's supplier verifies a supplier payment (see
    // phase8-client-payments), and a client never verifies one.
    expect(await statusFor("client@wasla.test", "patch", "/api/v1/payments/PAY-1/verify")).toBe(403);
    expect(await statusFor("supplier@wasla.test", "post", "/api/v1/company-material-requests")).toBe(403);
    expect(await statusFor("eng@wasla.test", "post", "/api/v1/inspections")).toBe(403);
    expect(await statusFor("client@wasla.test", "post", "/api/v1/inspections")).toBe(403);
  });
});
