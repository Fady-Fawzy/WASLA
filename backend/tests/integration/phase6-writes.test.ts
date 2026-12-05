import { eq } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/config/database.js";
import { projectTask, userAccount, worker, workRequest } from "../../src/db/index.js";
import { ORIGIN, account, openTestDatabase, resetDatabase, signIn, testDatabaseUrl, type Fixtures, type TestApp } from "./admin-fixtures.js";

describe.skipIf(!testDatabaseUrl)("Phase 6 admin writes (PostgreSQL integration)", () => {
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

  async function workRequestWith(status: string) {
    const [row] = await db
      .insert(workRequest)
      .values({ WRtitle: `WR ${status}`, WRdescription: "d", WRsite_address: "a", WRsubmission_date: new Date("2026-02-01T10:00:00Z"), WRstatus: status, Client_id: ids.client })
      .returning({ id: workRequest.WR_ID });
    return row!.id;
  }

  async function task(projectId: number, status = "In progress") {
    const [row] = await db
      .insert(projectTask)
      .values({ PTname: "Pour slab", PTstart_date: "2026-02-01", PTdeadline_date: "2026-03-01", PTtask_status: status, Supervisor_eng_id: ids.engineer, Project_ID: projectId })
      .returning({ id: projectTask.PT_ID });
    return row!.id;
  }

  const newWorker = (email = "worker@wasla.test") => account(db, email, { role: "Worker", salary: 400, skills: "Concrete", availability: true });

  it("refuses these writes without a session, and from non-Administrators", async () => {
    const writes: [string, string, object][] = [
      ["post", `/api/v1/work-requests/1/decision`, { status: "Approved" }],
      ["post", "/api/v1/quotations", {}],
      ["patch", "/api/v1/quotations/1", { summary: "x" }],
      ["patch", "/api/v1/workers/1/assignment", { taskId: null }],
    ];
    const client = await as("client@wasla.test");
    for (const [method, path, body] of writes) {
      expect((await request(app)[method as "post"](path).set("Origin", ORIGIN).send(body)).status, path).toBe(401);
      expect((await client[method as "post"](path, body)).status, path).toBe(403);
    }
  });

  describe("POST /work-requests/:wrId/decision", () => {
    it("approves a Pending request once, then answers 409", async () => {
      const admin = await as("admin@wasla.test");
      const wrId = await workRequestWith("Pending");
      const res = await admin.post(`/api/v1/work-requests/${wrId}/decision`, { status: "Approved" });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: wrId, status: "Approved" });

      const again = await admin.post(`/api/v1/work-requests/${wrId}/decision`, { status: "Rejected" });
      expect(again.status).toBe(409);
      expect(again.body.code).toBe("WORK_REQUEST_ALREADY_DECIDED");
      const [row] = await db.select({ s: workRequest.WRstatus }).from(workRequest).where(eq(workRequest.WR_ID, wrId));
      expect(row!.s).toBe("Approved");
    });

    it("answers 404 for an unknown request and 422 for an unknown decision", async () => {
      const admin = await as("admin@wasla.test");
      expect((await admin.post("/api/v1/work-requests/9999/decision", { status: "Approved" })).status).toBe(404);
      expect((await admin.post(`/api/v1/work-requests/${ids.workRequest}/decision`, { status: "Pending" })).status).toBe(422);
    });
  });

  describe("POST and PATCH /quotations", () => {
    const body = (workRequestId: number, adminId: number) => ({
      adminId,
      workRequestId,
      issueDate: "2026-03-01",
      validUntilDate: "2026-03-31",
      proposedTotalAmount: 1250.5,
      summary: "  Phase one  ",
    });

    it("issues a Pending quotation from the session admin, and edits it while Pending", async () => {
      const admin = await as("admin@wasla.test");
      const wrId = await workRequestWith("Approved");
      const created = await admin.post("/api/v1/quotations", body(wrId, ids.admin));
      expect(created.status).toBe(201);
      expect(created.body).toMatchObject({ workRequestId: wrId, adminId: ids.admin, decisionStatus: "Pending", proposedTotalAmount: 1250.5, summary: "Phase one" });

      const edited = await admin.patch(`/api/v1/quotations/${created.body.id}`, { proposedTotalAmount: 1400, summary: "" });
      expect(edited.status).toBe(200);
      expect(edited.body).toMatchObject({ proposedTotalAmount: 1400, summary: null, issueDate: "2026-03-01" });

      const badDates = await admin.patch(`/api/v1/quotations/${created.body.id}`, { validUntilDate: "2026-02-01" });
      expect(badDates.status).toBe(422);
    });

    it("refuses requests that are not Approved, already accepted, or another admin's ID", async () => {
      const admin = await as("admin@wasla.test");
      const pending = await workRequestWith("Pending");
      expect((await admin.post("/api/v1/quotations", body(pending, ids.admin))).body.code).toBe("WORK_REQUEST_NOT_APPROVED");
      // The fixture request already has Accepted quotations.
      expect((await admin.post("/api/v1/quotations", body(ids.workRequest, ids.admin))).body.code).toBe("QUOTATION_ALREADY_ACCEPTED");
      expect((await admin.post("/api/v1/quotations", body(9999, ids.admin))).status).toBe(404);
      expect((await admin.post("/api/v1/quotations", body(pending, ids.finance))).status).toBe(422);
      expect((await admin.post("/api/v1/quotations", { ...body(pending, ids.admin), validUntilDate: "2026-02-01" })).status).toBe(422);
    });

    it("refuses to edit a quotation the client has decided, or one that does not exist", async () => {
      const admin = await as("admin@wasla.test");
      const accepted = (await admin.get(`/api/v1/quotations?status=Accepted`)).body.items[0];
      const res = await admin.patch(`/api/v1/quotations/${accepted.id}`, { summary: "x" });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("QUOTATION_ALREADY_DECIDED");
      expect((await admin.patch("/api/v1/quotations/9999", { summary: "x" })).status).toBe(404);
      expect((await admin.patch(`/api/v1/quotations/${accepted.id}`, {})).status).toBe(422);
    });
  });

  describe("PATCH /workers/:workerUserId/assignment", () => {
    it("assigns a worker to one task, refuses a second, then releases them", async () => {
      const admin = await as("admin@wasla.test");
      const workerId = await newWorker();
      const first = await task(ids.projects[0]);
      const second = await task(ids.projects[0]);

      const assigned = await admin.patch(`/api/v1/workers/${workerId}/assignment`, { taskId: first, assignmentDate: "2026-02-10" });
      expect(assigned.status, JSON.stringify(assigned.body)).toBe(200);
      expect(assigned.body.worker).toMatchObject({ taskId: first, assignmentDate: "2026-02-10", availability: false });

      const busy = await admin.patch(`/api/v1/workers/${workerId}/assignment`, { taskId: second, assignmentDate: "2026-02-11" });
      expect(busy.status).toBe(409);
      expect(busy.body.code).toBe("WORKER_ALREADY_ASSIGNED");

      const released = await admin.patch(`/api/v1/workers/${workerId}/assignment`, { taskId: null });
      expect(released.status).toBe(200);
      expect(released.body.worker).toMatchObject({ taskId: null, assignmentDate: null, availability: true });
    });

    it("refuses completed tasks, projects not in progress, inactive workers and unknown IDs", async () => {
      const admin = await as("admin@wasla.test");
      const workerId = await newWorker();
      const assign = (taskId: number, id = workerId) => admin.patch(`/api/v1/workers/${id}/assignment`, { taskId, assignmentDate: "2026-02-10" });

      expect((await assign(await task(ids.projects[0], "Completed"))).body.code).toBe("TASK_COMPLETED");
      expect((await assign(await task(ids.projects[1]))).body.code).toBe("PROJECT_NOT_IN_PROGRESS");
      expect((await assign(9999)).body.code).toBe("TASK_NOT_FOUND");
      expect((await assign(await task(ids.projects[0]), ids.engineer)).body.code).toBe("WORKER_NOT_FOUND");

      await db.update(userAccount).set({ Uacc_status: "Suspended" }).where(eq(userAccount.User_ID, workerId));
      expect((await assign(await task(ids.projects[0]))).body.code).toBe("WORKER_NOT_ACTIVE");
      const [row] = await db.select({ t: worker.Task_ID }).from(worker).where(eq(worker.User_ID, workerId));
      expect(row!.t).toBeNull();
    });

    it("needs an assignment date when a task is given", async () => {
      const admin = await as("admin@wasla.test");
      const workerId = await newWorker();
      expect((await admin.patch(`/api/v1/workers/${workerId}/assignment`, { taskId: await task(ids.projects[0]) })).status).toBe(422);
    });
  });
});
