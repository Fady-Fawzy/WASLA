import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/config/database.js";
import {
  client as clientTable,
  clientQuotation,
  complaint,
  message,
  projectTask,
  siteInspection,
  userAccount,
  workRequest,
  workRequestSiteInspection,
} from "../../src/db/index.js";
import { ORIGIN, account, openTestDatabase, resetDatabase, signIn, testDatabaseUrl, type Fixtures, type TestApp } from "./admin-fixtures.js";

/**
 * The Client portal writes: profile, work requests, inspection bookings (D1), quotation decisions,
 * messages to contacts (D2) and complaints. Each endpoint: the happy path, another client's record
 * (404, never 403), and a wrong state (409).
 */
describe.skipIf(!testDatabaseUrl)("Client portal (PostgreSQL integration)", () => {
  let db: Database;
  let app: TestApp;
  let ids: Fixtures;
  let other: number; // a second Client

  beforeAll(() => {
    db = openTestDatabase();
  });

  afterAll(async () => {
    await db?.$client.end();
  });

  beforeEach(async () => {
    ({ app, ids } = await resetDatabase(db));
    other = await account(db, "client2@wasla.test", { role: "Client", address: "Alexandria" });
  });

  async function as(email: string) {
    const agent = await signIn(app, email);
    return {
      get: (path: string) => agent.get(path),
      post: (path: string, body: object = {}) => agent.post(path).set("Origin", ORIGIN).send(body),
      patch: (path: string, body: object) => agent.patch(path).set("Origin", ORIGIN).send(body),
    };
  }

  // Whole seconds, because TIMESTAMP(0) columns drop the milliseconds.
  const inDays = (days: number) => new Date(Math.round((Date.now() + days * 86_400_000) / 1000) * 1000).toISOString();
  const request = { title: "Villa", description: "Two floors", siteAddress: "New Cairo" };

  /** A work request owned by `clientId`, inserted directly. */
  async function insertRequest(clientId: number, status = "Pending") {
    const [wr] = await db
      .insert(workRequest)
      .values({ WRtitle: "Mall", WRdescription: "d", WRsite_address: "a", WRsubmission_date: new Date(), WRstatus: status, Client_id: clientId })
      .returning({ id: workRequest.WR_ID });
    return wr!.id;
  }

  async function insertQuotation(wrId: number, validUntil = "2099-01-01", status = "Pending") {
    const [cq] = await db
      .insert(clientQuotation)
      .values({ CQissue_date: "2019-12-01", CQvalid_until_date: validUntil, CQproposed_total_amount: "500.00", QCdecision_status: status, Admin_id: ids.admin, Work_request_id: wrId })
      .returning({ id: clientQuotation.CQ_ID });
    return cq!.id;
  }

  async function insertInspection(wrId: number, status: string) {
    const [si] = await db
      .insert(siteInspection)
      .values({ SIdate: new Date(Date.now() + 86_400_000), SIdescription: "visit", SIstatus: status })
      .returning({ id: siteInspection.SI_ID });
    await db.insert(workRequestSiteInspection).values({ SI_ID: si!.id, WR_ID: wrId });
    return si!.id;
  }

  const statusOf = async (siId: number) => (await db.select().from(siteInspection).where(eq(siteInspection.SI_ID, siId)))[0]!.SIstatus;

  describe("PATCH /auth/me/profile", () => {
    it("a client changes their own name, phone and address and gets the /me shape back", async () => {
      const client = await as("client@wasla.test");
      const res = await client.patch("/api/v1/auth/me/profile", { name: "Mona Client", phone: "0100", address: "Maadi" });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ userId: ids.client, name: "Mona Client", phone: "0100", role: "Client", client: { address: "Maadi" } });
      expect(res.body).not.toHaveProperty("password");
      expect((await client.get("/api/v1/auth/me")).body).toEqual(res.body);

      expect((await client.patch("/api/v1/auth/me/profile", { phone: null })).body.phone).toBeNull();
      expect((await db.select().from(clientTable).where(eq(clientTable.User_ID, ids.client)))[0]!.Caddress).toBe("Maadi");
    });

    it("refuses email, an actor ID, an empty change and an address for a non-client", async () => {
      const client = await as("client@wasla.test");
      expect((await client.patch("/api/v1/auth/me/profile", { email: "new@wasla.test" })).status).toBe(422);
      expect((await client.patch("/api/v1/auth/me/profile", { userId: other, name: "X" })).status).toBe(422);
      expect((await client.patch("/api/v1/auth/me/profile", {})).status).toBe(422);
      expect((await client.patch("/api/v1/auth/me/profile", { name: "  " })).status).toBe(422);

      const engineer = await as("eng@wasla.test");
      expect((await engineer.patch("/api/v1/auth/me/profile", { address: "Somewhere" })).status).toBe(422);
      expect((await engineer.patch("/api/v1/auth/me/profile", { name: "Eng Renamed" })).status).toBe(200);
      // Nobody else's account changed.
      const [row] = await db.select().from(userAccount).where(eq(userAccount.User_ID, other));
      expect(row!.Uname).toBe("client2");
    });

    it("needs a session", async () => {
      const res = await (await import("supertest")).default(app).patch("/api/v1/auth/me/profile").set("Origin", ORIGIN).send({ name: "X" });
      expect(res.status).toBe(401);
    });
  });

  describe("work requests", () => {
    it("a client submits one: the server sets the client, time and Pending status", async () => {
      const client = await as("client@wasla.test");
      const res = await client.post("/api/v1/work-requests", request);
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ ...request, status: "Pending", clientId: ids.client, clientName: "client" });
      expect(Date.now() - new Date(res.body.submissionDate).getTime()).toBeLessThan(60_000);

      // An owner or status in the body is refused rather than ignored; others cannot submit.
      expect((await client.post("/api/v1/work-requests", { ...request, clientId: other })).status).toBe(422);
      expect((await client.post("/api/v1/work-requests", { ...request, status: "Approved" })).status).toBe(422);
      expect((await client.post("/api/v1/work-requests", { ...request, title: " " })).status).toBe(422);
      const admin = await as("admin@wasla.test");
      expect((await admin.post("/api/v1/work-requests", request)).status).toBe(403);
    });

    it("the owner edits it while Pending and unquoted; someone else's gets 404", async () => {
      const wr = await insertRequest(ids.client);
      const client = await as("client@wasla.test");
      const res = await client.patch(`/api/v1/work-requests/${wr}`, { title: "Big Mall", siteAddress: "6th October" });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: wr, title: "Big Mall", siteAddress: "6th October", description: "d", status: "Pending" });
      expect((await client.patch(`/api/v1/work-requests/${wr}`, {})).status).toBe(422);

      const stranger = await as("client2@wasla.test");
      const denied = await stranger.patch(`/api/v1/work-requests/${wr}`, { title: "Mine now" });
      expect(denied.status).toBe(404);
      expect((await stranger.post(`/api/v1/work-requests/${wr}/cancel`)).status).toBe(404);
      expect((await db.select().from(workRequest).where(eq(workRequest.WR_ID, wr)))[0]!.WRtitle).toBe("Big Mall");
    });

    it("is locked once decided or quoted (409 WORK_REQUEST_LOCKED)", async () => {
      const client = await as("client@wasla.test");
      const approved = await insertRequest(ids.client, "Approved");
      const res = await client.patch(`/api/v1/work-requests/${approved}`, { title: "x" });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("WORK_REQUEST_LOCKED");

      const quoted = await insertRequest(ids.client);
      await insertQuotation(quoted);
      expect((await client.patch(`/api/v1/work-requests/${quoted}`, { title: "x" })).body.code).toBe("WORK_REQUEST_LOCKED");
      const cancel = await client.post(`/api/v1/work-requests/${quoted}/cancel`);
      expect(cancel.status).toBe(409);
      expect(cancel.body.code).toBe("WORK_REQUEST_LOCKED");
    });

    it("cancelling cancels its Requested and Scheduled inspections and keeps a Completed one", async () => {
      const wr = await insertRequest(ids.client);
      const requested = await insertInspection(wr, "Requested");
      const scheduled = await insertInspection(wr, "Scheduled");
      const completed = await insertInspection(wr, "Completed");
      // Clients book only for Approved requests, but an administrator can schedule an inspection
      // linked to a Pending one (ADM-006), so the cascade still matters.
      // Also linked to another, still live, request: that visit must stay.
      const shared = await insertInspection(wr, "Requested");
      const liveRequest = await insertRequest(ids.client);
      await db.insert(workRequestSiteInspection).values({ SI_ID: shared, WR_ID: liveRequest });

      const client = await as("client@wasla.test");
      const res = await client.post(`/api/v1/work-requests/${wr}/cancel`);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: wr, status: "Cancelled" });
      expect(await statusOf(requested)).toBe("Cancelled");
      expect(await statusOf(scheduled)).toBe("Cancelled");
      expect(await statusOf(completed)).toBe("Completed");
      expect(await statusOf(shared)).toBe("Requested");

      const again = await client.post(`/api/v1/work-requests/${wr}/cancel`);
      expect(again.status).toBe(409);
      expect(again.body.code).toBe("WORK_REQUEST_LOCKED");
    });
  });

  describe("inspection bookings (D1)", () => {
    it("books an inspection for an own work request: Requested, with nothing assigned yet", async () => {
      const wr = await insertRequest(ids.client, "Approved");
      const client = await as("client@wasla.test");
      const date = inDays(7);
      const res = await client.post("/api/v1/inspections/bookings", { workRequestId: wr, date, description: "Check the plot" });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        status: "Requested",
        date,
        description: "Check the plot",
        condEngineerId: null,
        condEngineerName: null,
        assignmentDate: null,
        projectId: null,
        estimatedCost: null,
        workRequestIds: [wr],
      });

      // It shows up in the client's list, and not in the other client's.
      const mine = await client.get("/api/v1/inspections?workRequestId=" + wr);
      expect(mine.body.items).toHaveLength(1);
      expect(mine.body.items[0]).toMatchObject({ id: res.body.id, condEngineerName: null });
      const stranger = await as("client2@wasla.test");
      expect((await stranger.get("/api/v1/inspections?workRequestId=" + wr)).body.items).toHaveLength(0);
    });

    it("refuses a second open booking, a past date, a closed request and another client's request", async () => {
      const wr = await insertRequest(ids.client, "Approved");
      const client = await as("client@wasla.test");
      const body = { workRequestId: wr, date: inDays(3), description: "Visit" };
      expect((await client.post("/api/v1/inspections/bookings", body)).status).toBe(201);
      const dup = await client.post("/api/v1/inspections/bookings", body);
      expect(dup.status).toBe(409);
      expect(dup.body.code).toBe("INSPECTION_ALREADY_BOOKED");

      const fresh = await insertRequest(ids.client, "Approved");
      expect((await client.post("/api/v1/inspections/bookings", { ...body, workRequestId: fresh, date: inDays(-1) })).status).toBe(422);
      expect((await client.post("/api/v1/inspections/bookings", { ...body, workRequestId: fresh, date: "2099-01-01" })).status).toBe(422);
      expect((await client.post("/api/v1/inspections/bookings", { ...body, workRequestId: fresh, projectId: 1 })).status).toBe(422);

      for (const status of ["Cancelled", "Rejected"]) {
        const closed = await insertRequest(ids.client, status);
        const res = await client.post("/api/v1/inspections/bookings", { ...body, workRequestId: closed });
        expect(res.status).toBe(409);
        expect(res.body.code).toBe("WORK_REQUEST_NOT_APPROVED");
      }

      const stranger = await as("client2@wasla.test");
      const denied = await stranger.post("/api/v1/inspections/bookings", { ...body, workRequestId: fresh });
      expect(denied.status).toBe(404);
      expect(denied.body.code).toBe("WORK_REQUEST_NOT_FOUND");
      expect((await (await as("admin@wasla.test")).post("/api/v1/inspections/bookings", { ...body, workRequestId: fresh })).status).toBe(403);
    });

    it("refuses a request WASLA has not approved yet (409 WORK_REQUEST_NOT_APPROVED) and stores nothing", async () => {
      const pending = await insertRequest(ids.client);
      const client = await as("client@wasla.test");
      const res = await client.post("/api/v1/inspections/bookings", { workRequestId: pending, date: inDays(3), description: "Visit" });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("WORK_REQUEST_NOT_APPROVED");
      expect(res.body.detail).toBe("Site inspections can be booked only after WASLA approves the work request.");
      expect((await client.get("/api/v1/inspections?workRequestId=" + pending)).body.items).toHaveLength(0);
    });

    it("a booking allows a new one once the earlier is Completed or Cancelled", async () => {
      const wr = await insertRequest(ids.client, "Approved");
      await insertInspection(wr, "Completed");
      await insertInspection(wr, "Cancelled");
      const client = await as("client@wasla.test");
      expect((await client.post("/api/v1/inspections/bookings", { workRequestId: wr, date: inDays(2), description: "Again" })).status).toBe(201);
    });

    it("reschedules a Requested or Scheduled inspection and keeps its status", async () => {
      const wr = await insertRequest(ids.client, "Approved");
      const client = await as("client@wasla.test");
      const booked = await client.post("/api/v1/inspections/bookings", { workRequestId: wr, date: inDays(3), description: "Visit" });
      const date = inDays(10);
      const res = await client.patch(`/api/v1/inspections/${booked.body.id}/reschedule`, { date });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: booked.body.id, date, status: "Requested" });

      const scheduled = await insertInspection(await insertRequest(ids.client, "Approved"), "Scheduled");
      const second = await client.patch(`/api/v1/inspections/${scheduled}/reschedule`, { date });
      expect(second.status).toBe(200);
      expect(second.body.status).toBe("Scheduled");

      expect((await client.patch(`/api/v1/inspections/${booked.body.id}/reschedule`, { date: inDays(-2) })).status).toBe(422);
    });

    it("cannot reschedule a finished one (409) or someone else's (404)", async () => {
      const done = await insertInspection(await insertRequest(ids.client, "Approved"), "Completed");
      const live = await insertInspection(await insertRequest(ids.client, "Approved"), "Requested");
      const client = await as("client@wasla.test");
      const res = await client.patch(`/api/v1/inspections/${done}/reschedule`, { date: inDays(4) });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("INSPECTION_NOT_RESCHEDULABLE");

      const stranger = await as("client2@wasla.test");
      const denied = await stranger.patch(`/api/v1/inspections/${live}/reschedule`, { date: inDays(4) });
      expect(denied.status).toBe(404);
      expect(denied.body.code).toBe("INSPECTION_NOT_FOUND");
      // A project inspection with no work-request link is not the client's to move either.
      expect((await client.patch(`/api/v1/inspections/${ids.inspection + 1}/reschedule`, { date: inDays(4) })).status).toBe(404);
    });

    it("an administrator confirms a booking with an engineer and cost: Requested becomes Scheduled", async () => {
      const wr = await insertRequest(ids.client, "Approved");
      const client = await as("client@wasla.test");
      const booked = (await client.post("/api/v1/inspections/bookings", { workRequestId: wr, date: inDays(5), description: "Visit" })).body;

      const finance = await as("finance@wasla.test");
      const confirm = { condEngineerId: ids.engineer, assignmentDate: "2026-12-06", estimatedCost: 750.5 };
      // A booking is for a work request: it cannot be tied to a project as well.
      const both = await finance.patch(`/api/v1/inspections/${booked.id}/confirm`, { ...confirm, projectId: ids.projects[0] });
      expect(both.status).toBe(422);
      const res = await finance.patch(`/api/v1/inspections/${booked.id}/confirm`, confirm);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        id: booked.id,
        status: "Scheduled",
        condEngineerId: ids.engineer,
        condEngineerName: "eng",
        assignmentDate: "2026-12-06",
        estimatedCost: 750.5,
        projectId: null,
        workRequestIds: [wr],
      });
      // The client now sees who is coming.
      expect((await client.get("/api/v1/inspections?workRequestId=" + wr)).body.items[0]).toMatchObject({ status: "Scheduled", condEngineerName: "eng" });

      const again = await finance.patch(`/api/v1/inspections/${booked.id}/confirm`, confirm);
      expect(again.status).toBe(409);
      expect(again.body.code).toBe("INSPECTION_NOT_REQUESTED");
    });

    it("confirming needs a General Admin, an Active engineer and an existing inspection", async () => {
      const booked = await insertInspection(await insertRequest(ids.client, "Approved"), "Requested");
      const confirm = { condEngineerId: ids.engineer, assignmentDate: "2026-12-06", estimatedCost: 100 };
      expect((await (await as("client@wasla.test")).patch(`/api/v1/inspections/${booked}/confirm`, confirm)).status).toBe(403);
      expect((await (await as("material@wasla.test")).patch(`/api/v1/inspections/${booked}/confirm`, confirm)).status).toBe(403);

      const finance = await as("finance@wasla.test");
      expect((await finance.patch("/api/v1/inspections/99999/confirm", confirm)).status).toBe(404);
      expect((await finance.patch(`/api/v1/inspections/${booked}/confirm`, { ...confirm, condEngineerId: ids.supplier })).status).toBe(404);
      expect((await finance.patch(`/api/v1/inspections/${booked}/confirm`, { ...confirm, estimatedCost: -1 })).status).toBe(422);

      await db.update(userAccount).set({ Uacc_status: "Inactive" }).where(eq(userAccount.User_ID, ids.engineer));
      const inactive = await finance.patch(`/api/v1/inspections/${booked}/confirm`, confirm);
      expect(inactive.status).toBe(409);
      expect(inactive.body.code).toBe("ENGINEER_NOT_ACTIVE");
      expect(await statusOf(booked)).toBe("Requested");
    });
  });

  describe("POST /quotations/:cqId/decision", () => {
    it("accepting rejects the other Pending quotations of the same request", async () => {
      const wr = await insertRequest(ids.client, "Approved");
      const [a, b, c] = [await insertQuotation(wr), await insertQuotation(wr), await insertQuotation(wr, "2099-01-01", "Rejected")];
      const otherWr = await insertRequest(ids.client, "Approved");
      const unrelated = await insertQuotation(otherWr);

      const client = await as("client@wasla.test");
      const res = await client.post(`/api/v1/quotations/${a}/decision`, { decision: "Accepted" });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: a, decisionStatus: "Accepted", workRequestId: wr });

      const status = async (id: number) => (await db.select().from(clientQuotation).where(eq(clientQuotation.CQ_ID, id)))[0]!.QCdecision_status;
      expect(await status(b)).toBe("Rejected");
      expect(await status(c)).toBe("Rejected");
      expect(await status(unrelated)).toBe("Pending");
    });

    it("rejecting leaves the siblings alone", async () => {
      const wr = await insertRequest(ids.client, "Approved");
      const [a, b] = [await insertQuotation(wr), await insertQuotation(wr)];
      const client = await as("client@wasla.test");
      expect((await client.post(`/api/v1/quotations/${a}/decision`, { decision: "Rejected" })).body.decisionStatus).toBe("Rejected");
      expect((await db.select().from(clientQuotation).where(eq(clientQuotation.CQ_ID, b)))[0]!.QCdecision_status).toBe("Pending");
    });

    it("an expired quotation answers 409 QUOTATION_EXPIRED and stays Pending", async () => {
      const wr = await insertRequest(ids.client, "Approved");
      const expired = await insertQuotation(wr, "2020-01-01");
      const client = await as("client@wasla.test");
      const res = await client.post(`/api/v1/quotations/${expired}/decision`, { decision: "Accepted" });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("QUOTATION_EXPIRED");
      expect((await db.select().from(clientQuotation).where(eq(clientQuotation.CQ_ID, expired)))[0]!.QCdecision_status).toBe("Pending");
    });

    it("a decided quotation, or one beside an Accepted sibling, answers 409", async () => {
      const wr = await insertRequest(ids.client, "Approved");
      const decided = await insertQuotation(wr, "2099-01-01", "Accepted");
      const pending = await insertQuotation(wr);
      const client = await as("client@wasla.test");
      const again = await client.post(`/api/v1/quotations/${decided}/decision`, { decision: "Rejected" });
      expect(again.status).toBe(409);
      expect(again.body.code).toBe("QUOTATION_ALREADY_DECIDED");
      const beside = await client.post(`/api/v1/quotations/${pending}/decision`, { decision: "Accepted" });
      expect(beside.status).toBe(409);
      expect(beside.body.code).toBe("QUOTATION_ALREADY_ACCEPTED");
    });

    it("two acceptances at once: exactly one wins", async () => {
      const wr = await insertRequest(ids.client, "Approved");
      const [a, b] = [await insertQuotation(wr), await insertQuotation(wr)];
      const client = await as("client@wasla.test");
      const results = await Promise.all([a, b].map((id) => client.post(`/api/v1/quotations/${id}/decision`, { decision: "Accepted" })));
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      const rows = await db.select().from(clientQuotation).where(eq(clientQuotation.Work_request_id, wr));
      expect(rows.filter((q) => q.QCdecision_status === "Accepted")).toHaveLength(1);
    });

    it("someone else's quotation is 404, and only a client may decide", async () => {
      const wr = await insertRequest(ids.client, "Approved");
      const cq = await insertQuotation(wr);
      const stranger = await as("client2@wasla.test");
      const denied = await stranger.post(`/api/v1/quotations/${cq}/decision`, { decision: "Accepted" });
      expect(denied.status).toBe(404);
      expect(denied.body.code).toBe("QUOTATION_NOT_FOUND");
      expect((await (await as("admin@wasla.test")).post(`/api/v1/quotations/${cq}/decision`, { decision: "Accepted" })).status).toBe(403);
      const client = await as("client@wasla.test");
      expect((await client.post(`/api/v1/quotations/${cq}/decision`, { decision: "Pending" })).status).toBe(422);
      expect((await client.post(`/api/v1/quotations/${cq}/decision`, { decision: "Accepted", adminId: 1 })).status).toBe(422);
      expect((await db.select().from(clientQuotation).where(eq(clientQuotation.CQ_ID, cq)))[0]!.QCdecision_status).toBe("Pending");
    });
  });

  describe("project monitoring names", () => {
    it("projects carry the lead engineer's name and tasks the supervisor's", async () => {
      await db.insert(projectTask).values({
        PTname: "Pour slab",
        PTdescription: "d",
        PTstart_date: "2026-02-01",
        PTdeadline_date: "2026-03-01",
        PTtask_status: "In progress",
        Supervisor_eng_id: ids.engineer,
        Project_ID: ids.projects[0],
      });
      const client = await as("client@wasla.test");
      const projects = await client.get("/api/v1/projects");
      expect(projects.body.items[0]).toMatchObject({ id: ids.projects[0], leaderEngId: ids.engineer, leaderEngName: "eng" });
      const tasks = await client.get("/api/v1/tasks");
      expect(tasks.body.items[0]).toMatchObject({ name: "Pour slab", supervisorEngId: ids.engineer, supervisorName: "eng" });
      // Another client sees neither.
      const stranger = await as("client2@wasla.test");
      expect((await stranger.get("/api/v1/projects")).body.items).toEqual([]);
      expect((await stranger.get("/api/v1/tasks")).body.items).toEqual([]);
    });
  });

  describe("messages (D2)", () => {
    it("lists Active administrators and the lead engineers of the client's own projects, once each", async () => {
      await account(db, "eng2@wasla.test", { role: "Engineer", specialization: "MEP", yearsOfExp: 3, salary: 700 });
      await account(db, "admin2@wasla.test", { role: "Administrator", title: "General Admin", salary: 700 });
      await db.update(userAccount).set({ Uacc_status: "Inactive" }).where(eq(userAccount.Uemail, "admin2@wasla.test"));

      const client = await as("client@wasla.test");
      const res = await client.get("/api/v1/messages/contacts");
      expect(res.status).toBe(200);
      const contacts = res.body.items as { userId: number; name: string; role: string }[];
      expect(contacts.map((c) => c.userId).sort()).toEqual([ids.admin, ids.finance, ids.materialAdmin, ids.engineer].sort());
      expect(contacts.find((c) => c.userId === ids.engineer)).toEqual({ userId: ids.engineer, name: "eng", role: "Engineer" });
      for (const c of contacts) expect(Object.keys(c).sort()).toEqual(["name", "role", "userId"]);

      // A client with no project has support only; a supplier has support (administrators) only.
      const none = await (await as("client2@wasla.test")).get("/api/v1/messages/contacts");
      expect(none.body.items.map((c: { role: string }) => c.role)).toEqual(["Administrator", "Administrator", "Administrator"]);
      const supplierContacts = await (await as("supplier@wasla.test")).get("/api/v1/messages/contacts");
      expect(supplierContacts.body.items.map((c: { role: string }) => c.role)).toEqual(["Administrator", "Administrator", "Administrator"]);
    });

    it("a client messages support or their lead engineer, and the DTO names both sides", async () => {
      const client = await as("client@wasla.test");
      const toAdmin = await client.post("/api/v1/messages", { recipientId: ids.admin, subject: "Help", body: "Question" });
      expect(toAdmin.status).toBe(201);
      expect(toAdmin.body).toMatchObject({ senderId: ids.client, recipientId: ids.admin, senderName: "client", recipientName: "admin" });
      expect((await client.post("/api/v1/messages", { senderId: ids.client, recipientId: ids.engineer, subject: "Site", body: "Hello" })).status).toBe(201);

      // The admin's reply shows up in the client's inbox with names.
      const admin = await as("admin@wasla.test");
      expect((await admin.post("/api/v1/messages", { recipientId: ids.client, subject: "Re: Help", body: "Answer" })).status).toBe(201);
      const inbox = await client.get("/api/v1/messages");
      expect(inbox.body.items).toHaveLength(4);
      expect(inbox.body.items[0]).toMatchObject({ subject: "Re: Help", senderName: "admin", recipientName: "client" });
    });

    it("a message to anyone else answers 403 RECIPIENT_NOT_ALLOWED and nothing is stored", async () => {
      const other_engineer = await account(db, "eng2@wasla.test", { role: "Engineer", specialization: "MEP", yearsOfExp: 3, salary: 700 });
      const client = await as("client@wasla.test");
      const before = (await db.select().from(message)).length;
      for (const recipientId of [ids.supplier, other_engineer, other, 99999]) {
        const res = await client.post("/api/v1/messages", { recipientId, subject: "Hi", body: "b" });
        expect(res.status).toBe(403);
        expect(res.body.code).toBe("RECIPIENT_NOT_ALLOWED");
      }
      // The second client's engineer is not their contact either, even though the first client's is.
      const stranger = await as("client2@wasla.test");
      expect((await stranger.post("/api/v1/messages", { recipientId: ids.engineer, subject: "Hi", body: "b" })).body.code).toBe("RECIPIENT_NOT_ALLOWED");
      expect((await client.post("/api/v1/messages", { senderId: other, recipientId: ids.admin, subject: "Hi", body: "b" })).status).toBe(422);
      expect((await client.post("/api/v1/messages", { recipientId: ids.client, subject: "Hi", body: "b" })).status).toBe(422);
      expect((await db.select().from(message)).length).toBe(before);
    });

    it("an inactive support account is not a contact, for clients and suppliers alike", async () => {
      await db.update(userAccount).set({ Uacc_status: "Inactive" }).where(eq(userAccount.User_ID, ids.materialAdmin));
      const client = await as("client@wasla.test");
      expect((await client.post("/api/v1/messages", { recipientId: ids.materialAdmin, subject: "Hi", body: "b" })).status).toBe(403);
      const supplier = await as("supplier@wasla.test");
      expect((await supplier.post("/api/v1/messages", { recipientId: ids.materialAdmin, subject: "Hi", body: "b" })).status).toBe(403);
      expect((await supplier.post("/api/v1/messages", { recipientId: ids.admin, subject: "Hi", body: "b" })).status).toBe(201);
    });
  });

  describe("POST /complaints", () => {
    it("a client files one: the owner, time and Open status come from the server", async () => {
      const client = await as("client@wasla.test");
      const res = await client.post("/api/v1/complaints", { compUserId: ids.client, subject: "Delay", body: "Work is late" });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ subject: "Delay", body: "Work is late", status: "Open", compUserId: ids.client });
      expect(Date.now() - new Date(res.body.sentDate).getTime()).toBeLessThan(60_000);
      expect((await client.post("/api/v1/complaints", { subject: "Again", body: "b" })).status).toBe(201);

      const mine = await client.get("/api/v1/complaints");
      expect(mine.body.items.map((c: { subject: string }) => c.subject)).toEqual(expect.arrayContaining(["Delay", "Again", "Older"]));
      expect((await (await as("client2@wasla.test")).get("/api/v1/complaints")).body.items).toEqual([]);
    });

    it("refuses another owner, status in the body, an empty subject, and administrators", async () => {
      const client = await as("client@wasla.test");
      expect((await client.post("/api/v1/complaints", { compUserId: other, subject: "S", body: "b" })).status).toBe(422);
      expect((await client.post("/api/v1/complaints", { subject: "S", body: "b", status: "Resolved" })).status).toBe(422);
      expect((await client.post("/api/v1/complaints", { subject: " ", body: "b" })).status).toBe(422);
      expect((await (await as("admin@wasla.test")).post("/api/v1/complaints", { subject: "S", body: "b" })).status).toBe(403);
      expect(await db.select().from(complaint).where(eq(complaint.COMsubject, "S"))).toHaveLength(0);
    });
  });
});
