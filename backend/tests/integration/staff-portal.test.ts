import { eq } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/config/database.js";
import { localIsoDate } from "../../src/shared/utils/dates.js";
import { message, project, projectMaterialRequest, projectStock, projectTask, siteInspection, userAccount, worker } from "../../src/db/index.js";
import { ORIGIN, account, openTestDatabase, resetDatabase, signIn, testDatabaseUrl, type Fixtures, type TestApp } from "./admin-fixtures.js";

/**
 * The Engineer and Worker portal writes. Fixtures: eng@ leads Alpha (In progress) and Beta (On
 * hold); eng2@ supervises one task in Alpha without leading it; worker@ holds that task; worker2@
 * holds nothing. Each endpoint: who may call it, a happy path, and the wrong-state / wrong-person cases.
 */
describe.skipIf(!testDatabaseUrl)("Engineer and Worker portals (PostgreSQL integration)", () => {
  let db: Database;
  let app: TestApp;
  let ids: Fixtures;
  let eng2: number; // supervises a task in Alpha, leads nothing
  let worker1: number; // holds the task
  let worker2: number; // holds nothing
  let taskId: number; // in Alpha, supervised by eng2
  let betaTask: number; // in Beta (On hold)

  beforeAll(() => {
    db = openTestDatabase();
  });

  afterAll(async () => {
    await db?.$client.end();
  });

  beforeEach(async () => {
    ({ app, ids } = await resetDatabase(db));
    eng2 = await account(db, "eng2@wasla.test", { role: "Engineer", specialization: "MEP", yearsOfExp: 3, salary: 700 });
    worker1 = await account(db, "worker@wasla.test", { role: "Worker", salary: 400, skills: "Concrete", availability: true });
    worker2 = await account(db, "worker2@wasla.test", { role: "Worker", salary: 410, skills: "Welding", availability: true });
    taskId = await insertTask(ids.projects[0], eng2);
    betaTask = await insertTask(ids.projects[1], ids.engineer);
    await db.update(worker).set({ Task_ID: taskId, Assignment_date: "2026-02-02", Wavailability: false }).where(eq(worker.User_ID, worker1));
  });

  async function as(email: string) {
    const agent = await signIn(app, email);
    return {
      get: (path: string) => agent.get(path),
      post: (path: string, body: object = {}) => agent.post(path).set("Origin", ORIGIN).send(body),
      patch: (path: string, body: object) => agent.patch(path).set("Origin", ORIGIN).send(body),
    };
  }

  async function insertTask(projectId: number, supervisor: number, status = "In progress") {
    const [row] = await db
      .insert(projectTask)
      .values({ PTname: "Pour slab", PTstart_date: "2026-02-01", PTdeadline_date: "2026-03-01", PTtask_status: status, Supervisor_eng_id: supervisor, Project_ID: projectId })
      .returning({ id: projectTask.PT_ID });
    return row!.id;
  }

  const stock = (projectId: number, code: string, allocated: string, consumed = "0") =>
    db.insert(projectStock).values({ Project_ID: projectId, Material_code: code, Allocated_Quantity: allocated, Consumed_Quantity: consumed });

  const today = () => localIsoDate();
  const later = (days: number) => localIsoDate(new Date(Date.now() + days * 86_400_000));

  describe("GET /accounts as the directory for engineers", () => {
    it("lets an Engineer list only Active workers and engineers, with no salaries", async () => {
      await db.update(userAccount).set({ Uacc_status: "Suspended" }).where(eq(userAccount.User_ID, worker2));
      const eng = await as("eng@wasla.test");
      const workers = await eng.get("/api/v1/accounts?role=Worker");
      expect(workers.status, JSON.stringify(workers.body)).toBe(200);
      expect(workers.body.items.map((a: { userId: number }) => a.userId)).toEqual([worker1]);
      expect(workers.body.items[0].worker).toMatchObject({ skills: "Concrete", salary: null, taskId });
      const engineers = await eng.get("/api/v1/accounts?role=Engineer");
      expect(engineers.status).toBe(200);
      expect(engineers.body.items.every((a: { engineer: { salary: unknown } }) => a.engineer.salary === null)).toBe(true);
    });

    it("keeps everything else admin-only", async () => {
      const eng = await as("eng@wasla.test");
      for (const query of ["", "?role=Client", "?role=Administrator", "?role=Supplier", "?role=Worker&status=Inactive", "?role=Engineer&status=Pending"]) {
        expect((await eng.get(`/api/v1/accounts${query}`)).status, query).toBe(403);
      }
      expect((await (await as("worker@wasla.test")).get("/api/v1/accounts?role=Worker")).status).toBe(403);
      expect((await (await as("client@wasla.test")).get("/api/v1/accounts?role=Worker")).status).toBe(403);
      expect((await eng.patch(`/api/v1/accounts/${worker1}/status`, { status: "Inactive" })).status).toBe(403);
      const admin = await as("admin@wasla.test");
      expect((await admin.get("/api/v1/accounts?role=Client")).status).toBe(200);
    });
  });

  describe("tasks", () => {
    const body = (projectId: number, supervisorEngId: number, extra: object = {}) => ({
      projectId, name: "Fix rebar", description: null, startDate: "2026-03-01", deadlineDate: "2026-03-10", taskStatus: "In progress", supervisorEngId, ...extra,
    });

    it("lets the project leader (and an admin) create a task, but not a mere supervisor", async () => {
      const leader = await as("eng@wasla.test");
      const created = await leader.post("/api/v1/tasks", body(ids.projects[0], eng2));
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      expect(created.body).toMatchObject({ name: "Fix rebar", projectId: ids.projects[0], supervisorEngId: eng2, taskStatus: "In progress", assignedWorkers: [] });
      expect((await (await as("admin@wasla.test")).post("/api/v1/tasks", body(ids.projects[0], ids.engineer))).status).toBe(201);

      const supervisor = await as("eng2@wasla.test");
      const refused = await supervisor.post("/api/v1/tasks", body(ids.projects[0], eng2));
      expect(refused.status).toBe(403);
      expect(refused.body.code).toBe("NOT_PROJECT_LEADER");
      expect((await (await as("client@wasla.test")).post("/api/v1/tasks", body(ids.projects[0], eng2))).status).toBe(403);
      expect((await request(app).post("/api/v1/tasks").set("Origin", ORIGIN).send(body(ids.projects[0], eng2))).status).toBe(401);
    });

    it("refuses bad bodies, a project that is not In progress, and supervisors who are not Active engineers", async () => {
      const leader = await as("eng@wasla.test");
      expect((await leader.post("/api/v1/tasks", body(ids.projects[0], eng2, { deadlineDate: "2026-02-01" }))).status).toBe(422);
      expect((await leader.post("/api/v1/tasks", body(ids.projects[0], eng2, { name: "  " }))).status).toBe(422);
      expect((await leader.post("/api/v1/tasks", body(ids.projects[0], eng2, { unexpected: true }))).status).toBe(422);
      const onHold = await leader.post("/api/v1/tasks", body(ids.projects[1], eng2));
      expect(onHold.status).toBe(409);
      expect(onHold.body.code).toBe("PROJECT_NOT_IN_PROGRESS");
      expect((await leader.post("/api/v1/tasks", body(9999, eng2))).body.code).toBe("PROJECT_NOT_FOUND");
      expect((await leader.post("/api/v1/tasks", body(ids.projects[0], worker1))).body.code).toBe("ENGINEER_NOT_FOUND");
      await db.update(userAccount).set({ Uacc_status: "Suspended" }).where(eq(userAccount.User_ID, eng2));
      expect((await leader.post("/api/v1/tasks", body(ids.projects[0], eng2))).body.code).toBe("ENGINEER_NOT_ACTIVE");
    });

    it("lets the leader, the supervisor and an admin change status and description, nobody else", async () => {
      const supervisor = await as("eng2@wasla.test");
      const done = await supervisor.patch(`/api/v1/tasks/${taskId}/status`, { taskStatus: "Completed" });
      expect(done.status, JSON.stringify(done.body)).toBe(200);
      expect(done.body.taskStatus).toBe("Completed");
      const edited = await (await as("eng@wasla.test")).patch(`/api/v1/tasks/${taskId}`, { description: "Re-checked", taskStatus: "In progress" });
      expect(edited.body).toMatchObject({ description: "Re-checked", taskStatus: "In progress" });
      expect((await (await as("admin@wasla.test")).patch(`/api/v1/tasks/${taskId}`, { description: null })).body.description).toBeNull();

      const stranger = await account(db, "eng3@wasla.test", { role: "Engineer", specialization: "Civil", yearsOfExp: 1, salary: 500 });
      expect(stranger).toBeGreaterThan(0);
      const refused = await (await as("eng3@wasla.test")).patch(`/api/v1/tasks/${taskId}/status`, { taskStatus: "Completed" });
      expect(refused.status).toBe(403);
      expect(refused.body.code).toBe("NOT_TASK_MANAGER");
      expect((await (await as("worker@wasla.test")).patch(`/api/v1/tasks/${taskId}/status`, { taskStatus: "Completed" })).status).toBe(403);
      expect((await supervisor.patch(`/api/v1/tasks/${taskId}/status`, { taskStatus: "Done" })).status).toBe(422);
      expect((await supervisor.patch(`/api/v1/tasks/${taskId}`, {})).status).toBe(422);
      expect((await supervisor.patch("/api/v1/tasks/9999/status", { taskStatus: "Completed" })).status).toBe(404);
    });

    it("refuses changes on a project that is not In progress", async () => {
      const refused = await (await as("eng@wasla.test")).patch(`/api/v1/tasks/${betaTask}/status`, { taskStatus: "Completed" });
      expect(refused.status).toBe(409);
      expect(refused.body.code).toBe("PROJECT_NOT_IN_PROGRESS");
    });
  });

  describe("POST /tasks/:taskId/worker-requests", () => {
    it("sends one message per Super or General administrator, from the leader or the supervisor", async () => {
      const res = await (await as("eng2@wasla.test")).post(`/api/v1/tasks/${taskId}/worker-requests`, { count: 2, skills: "Welding", notes: "By Friday" });
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      expect(res.body.total).toBe(2);
      const sent = await db.select().from(message).where(eq(message.Sender_ID, eng2));
      expect(sent.map((m) => m.Recipient_ID).sort()).toEqual([ids.admin, ids.finance].sort());
      expect(sent[0]!.Msubject).toContain("Worker request");
      expect(sent[0]!.Mbody).toContain("Welding");
      expect((await (await as("eng@wasla.test")).post(`/api/v1/tasks/${taskId}/worker-requests`, { count: 1 })).status).toBe(201);
    });

    it("refuses other people, bad counts, completed tasks and projects not In progress", async () => {
      const leader = await as("eng@wasla.test");
      await account(db, "eng3@wasla.test", { role: "Engineer", specialization: "Civil", yearsOfExp: 1, salary: 500 });
      expect((await (await as("eng3@wasla.test")).post(`/api/v1/tasks/${taskId}/worker-requests`, { count: 1 })).body.code).toBe("NOT_TASK_MANAGER");
      expect((await (await as("admin@wasla.test")).post(`/api/v1/tasks/${taskId}/worker-requests`, { count: 1 })).status).toBe(403);
      expect((await (await as("worker@wasla.test")).post(`/api/v1/tasks/${taskId}/worker-requests`, { count: 1 })).status).toBe(403);
      expect((await leader.post(`/api/v1/tasks/${taskId}/worker-requests`, { count: 0 })).status).toBe(422);
      expect((await leader.post(`/api/v1/tasks/${taskId}/worker-requests`, { count: 51 })).status).toBe(422);
      expect((await leader.post(`/api/v1/tasks/${taskId}/worker-requests`, { count: 1.5 })).status).toBe(422);
      expect((await leader.post("/api/v1/tasks/9999/worker-requests", { count: 1 })).status).toBe(404);
      expect((await leader.post(`/api/v1/tasks/${betaTask}/worker-requests`, { count: 1 })).body.code).toBe("PROJECT_NOT_IN_PROGRESS");
      await db.update(projectTask).set({ PTtask_status: "Completed" }).where(eq(projectTask.PT_ID, taskId));
      expect((await leader.post(`/api/v1/tasks/${taskId}/worker-requests`, { count: 1 })).body.code).toBe("TASK_COMPLETED");
    });
  });

  describe("PATCH /workers/:workerUserId/assignment for the project leader", () => {
    it("lets the leader assign and release workers on their own project", async () => {
      const leader = await as("eng@wasla.test");
      const assigned = await leader.patch(`/api/v1/workers/${worker2}/assignment`, { taskId, assignmentDate: "2026-02-10" });
      expect(assigned.status, JSON.stringify(assigned.body)).toBe(200);
      expect(assigned.body.worker).toMatchObject({ taskId, availability: false, salary: null });
      const released = await leader.patch(`/api/v1/workers/${worker2}/assignment`, { taskId: null });
      expect(released.body.worker).toMatchObject({ taskId: null, availability: true, salary: null });
    });

    it("refuses a supervisor who does not lead the project, and releasing in someone else's project", async () => {
      const supervisor = await as("eng2@wasla.test");
      const refused = await supervisor.patch(`/api/v1/workers/${worker2}/assignment`, { taskId, assignmentDate: "2026-02-10" });
      expect(refused.status).toBe(403);
      expect(refused.body.code).toBe("NOT_PROJECT_LEADER");
      expect((await supervisor.patch(`/api/v1/workers/${worker1}/assignment`, { taskId: null })).body.code).toBe("NOT_PROJECT_LEADER");
      const free = await (await as("eng@wasla.test")).patch(`/api/v1/workers/${worker2}/assignment`, { taskId: null });
      expect(free.status).toBe(409);
      expect(free.body.code).toBe("WORKER_NOT_ASSIGNED");
      expect((await (await as("eng@wasla.test")).patch(`/api/v1/workers/${worker2}/assignment`, { taskId: betaTask, assignmentDate: "2026-02-10" })).body.code).toBe("PROJECT_NOT_IN_PROGRESS");
      expect((await (await as("worker@wasla.test")).patch(`/api/v1/workers/${worker2}/assignment`, { taskId: null })).status).toBe(403);
    });
  });

  describe("worker self-service", () => {
    it("GET /workers/me/assignment returns the task, project, supervisor and leader without salaries", async () => {
      const res = await (await as("worker@wasla.test")).get("/api/v1/workers/me/assignment");
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.assignedTask).toMatchObject({ id: taskId, supervisorEngId: eng2 });
      expect(res.body.project).toMatchObject({ id: ids.projects[0], status: "In progress" });
      expect(res.body.supervisor).toMatchObject({ userId: eng2 });
      expect(res.body.supervisor.engineer.salary).toBeNull();
      expect(res.body.mainEngineer.userId).toBe(ids.engineer);
      expect(res.body.isReadOnly).toBe(false);

      const idle = await (await as("worker2@wasla.test")).get("/api/v1/workers/me/assignment");
      expect(idle.body).toMatchObject({ assignedTask: null, project: null, supervisor: null, mainEngineer: null, isReadOnly: true });
      expect((await (await as("eng@wasla.test")).get("/api/v1/workers/me/assignment")).status).toBe(403);
    });

    it("POST /workers/me/reports messages the supervisor and the leader", async () => {
      const worker = await as("worker@wasla.test");
      const res = await worker.post("/api/v1/workers/me/reports", { taskId, kind: "problem", details: "The formwork is cracked." });
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      const sent = await db.select().from(message).where(eq(message.Sender_ID, worker1));
      expect(sent.map((m) => m.Recipient_ID).sort()).toEqual([eng2, ids.engineer].sort());
      expect(sent[0]!.Msubject).toContain("Task problem");
    });

    it("refuses a task that is not theirs, finished or inactive work, and other roles", async () => {
      const worker = await as("worker@wasla.test");
      const report = (id: number) => worker.post("/api/v1/workers/me/reports", { taskId: id, kind: "completed", details: "Done" });
      expect((await report(betaTask)).body.code).toBe("TASK_NOT_ASSIGNED");
      expect((await (await as("worker2@wasla.test")).post("/api/v1/workers/me/reports", { taskId, kind: "completed", details: "Done" })).body.code).toBe("TASK_NOT_ASSIGNED");
      expect((await worker.post("/api/v1/workers/me/reports", { taskId, kind: "other", details: "Done" })).status).toBe(422);
      expect((await worker.post("/api/v1/workers/me/reports", { taskId, kind: "completed", details: "  " })).status).toBe(422);
      expect((await (await as("eng@wasla.test")).post("/api/v1/workers/me/reports", { taskId, kind: "completed", details: "x" })).status).toBe(403);
      await db.update(projectTask).set({ PTtask_status: "Completed" }).where(eq(projectTask.PT_ID, taskId));
      expect((await report(taskId)).status).toBe(409);
    });

    it("lets a worker edit their own skills, and only workers", async () => {
      const worker = await as("worker@wasla.test");
      const res = await worker.patch("/api/v1/auth/me/profile", { skills: "Concrete, welding" });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.worker.skills).toBe("Concrete, welding");
      expect((await worker.patch("/api/v1/auth/me/profile", { specialization: "MEP" })).status).toBe(422);
      expect((await (await as("eng@wasla.test")).patch("/api/v1/auth/me/profile", { skills: "x" })).status).toBe(422);
      expect((await (await as("eng@wasla.test")).patch("/api/v1/auth/me/profile", { specialization: "Geotechnical", yearsOfExp: 6 })).body.engineer).toMatchObject({ specialization: "Geotechnical", yearsOfExp: 6 });
    });
  });

  describe("projects and inspections", () => {
    it("PATCH /projects/:id lets the leader change only the completion percentage", async () => {
      const leader = await as("eng@wasla.test");
      const res = await leader.patch(`/api/v1/projects/${ids.projects[0]}`, { completionPercent: 55.5 });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.completionPercent).toBe(55.5);
      expect((await leader.patch(`/api/v1/projects/${ids.projects[0]}`, { completionPercent: 101 })).status).toBe(422);
      expect((await leader.patch(`/api/v1/projects/${ids.projects[0]}`, { status: "Completed" })).body.code).toBe("PROJECT_UPDATE_FORBIDDEN");
      expect((await leader.patch(`/api/v1/projects/${ids.projects[0]}`, { completionPercent: 50, targetDate: "2026-12-01" })).body.code).toBe("PROJECT_UPDATE_FORBIDDEN");
      expect((await leader.patch(`/api/v1/projects/${ids.projects[1]}`, { completionPercent: 50 })).body.code).toBe("PROJECT_NOT_IN_PROGRESS");
      expect((await (await as("eng2@wasla.test")).patch(`/api/v1/projects/${ids.projects[0]}`, { completionPercent: 50 })).body.code).toBe("PROJECT_UPDATE_FORBIDDEN");
      expect((await (await as("client@wasla.test")).patch(`/api/v1/projects/${ids.projects[0]}`, { completionPercent: 50 })).status).toBe(403);
      expect((await (await as("finance@wasla.test")).patch(`/api/v1/projects/${ids.projects[0]}`, { completionPercent: 80 })).body.completionPercent).toBe(80);
    });

    it("GET /projects shows an engineer the projects they lead, supervise a task in or inspect", async () => {
      const own = await (await as("eng2@wasla.test")).get("/api/v1/projects");
      expect(own.body.items.map((p: { id: number }) => p.id)).toEqual([ids.projects[0]]);
      const inspector = await account(db, "eng4@wasla.test", { role: "Engineer", specialization: "Survey", yearsOfExp: 2, salary: 500 });
      await db.update(siteInspection).set({ Cond_Engineer_ID: inspector }).where(eq(siteInspection.SI_ID, ids.inspection));
      const seen = await (await as("eng4@wasla.test")).get("/api/v1/projects");
      expect(seen.body.items.map((p: { id: number }) => p.id)).toEqual([ids.projects[0]]);
    });

    it("PATCH /inspections/:id lets the conducting engineer record notes and complete it, but not set the cost", async () => {
      const eng = await as("eng@wasla.test");
      const started = await eng.patch(`/api/v1/inspections/${ids.inspection}`, { status: "In progress" });
      expect(started.status, JSON.stringify(started.body)).toBe(200);
      expect(started.body.status).toBe("In progress");
      const done = await eng.patch(`/api/v1/inspections/${ids.inspection}`, { status: "Completed", notes: "Cracks at bay 3" });
      expect(done.body).toMatchObject({ status: "Completed", notes: "Cracks at bay 3" });
      expect((await eng.patch(`/api/v1/inspections/${ids.inspection}`, { status: "In progress" })).body.code).toBe("INSPECTION_STATUS_CONFLICT");
      expect((await eng.patch(`/api/v1/inspections/${ids.inspection}`, { notes: "Edited later" })).body.notes).toBe("Edited later");
      expect((await eng.patch(`/api/v1/inspections/${ids.inspection}`, { estimatedCost: 10 })).body.code).toBe("ESTIMATE_ADMIN_ONLY");
      expect((await eng.patch(`/api/v1/inspections/${ids.inspection}`, {})).status).toBe(422);
      expect((await (await as("admin@wasla.test")).patch(`/api/v1/inspections/${ids.inspection}`, { estimatedCost: 999 })).body.estimatedCost).toBe(999);
      expect((await (await as("eng2@wasla.test")).patch(`/api/v1/inspections/${ids.inspection}`, { notes: "mine" })).body.code).toBe("NOT_INSPECTION_ENGINEER");
      expect((await (await as("client@wasla.test")).patch(`/api/v1/inspections/${ids.inspection}`, { notes: "mine" })).status).toBe(403);
      // The second fixture inspection belongs to Beta, which is On hold.
      const [second] = await db.select({ id: siteInspection.SI_ID }).from(siteInspection).where(eq(siteInspection.P_ID, ids.projects[1]));
      expect((await eng.patch(`/api/v1/inspections/${second!.id}`, { notes: "x" })).body.code).toBe("PROJECT_NOT_IN_PROGRESS");
    });
  });

  describe("stock and material requests", () => {
    it("PATCH consumption lets the leader log use up to the allocation, and never lower", async () => {
      await stock(ids.projects[0], "ST-016", "10.000", "2.000");
      const eng = await as("eng@wasla.test");
      const path = `/api/v1/inventory/project-stock/${ids.projects[0]}/ST-016/consumption`;
      const res = await eng.patch(path, { consumedQuantity: 6.5 });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body).toMatchObject({ allocatedQuantity: 10, consumedQuantity: 6.5, remainingQuantity: 3.5 });
      expect((await eng.patch(path, { consumedQuantity: 10.001 })).body.code).toBe("CONSUMPTION_EXCEEDS_ALLOCATED");
      expect((await eng.patch(path, { consumedQuantity: 1 })).body.code).toBe("CONSUMPTION_CANNOT_DECREASE");
      expect((await eng.patch(path, { consumedQuantity: -1 })).status).toBe(422);
      expect((await eng.patch(path, { consumedQuantity: 1.0001 })).status).toBe(422);
      expect((await eng.patch(`/api/v1/inventory/project-stock/${ids.projects[0]}/CM-042/consumption`, { consumedQuantity: 1 })).body.code).toBe("STOCK_NOT_FOUND");
      expect((await (await as("eng2@wasla.test")).patch(path, { consumedQuantity: 7 })).body.code).toBe("NOT_PROJECT_LEADER");
      expect((await (await as("worker@wasla.test")).patch(path, { consumedQuantity: 7 })).status).toBe(403);
      expect((await (await as("material@wasla.test")).patch(path, { consumedQuantity: 4 })).body.consumedQuantity).toBe(4);
    });

    it("refuses consumption on a project that is not In progress", async () => {
      await stock(ids.projects[1], "ST-016", "10.000");
      const res = await (await as("eng@wasla.test")).patch(`/api/v1/inventory/project-stock/${ids.projects[1]}/ST-016/consumption`, { consumedQuantity: 1 });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("PROJECT_NOT_IN_PROGRESS");
    });

    it("POST /project-material-requests creates the request and its lines for the leader only", async () => {
      const eng = await as("eng@wasla.test");
      const input = { projectId: ids.projects[0], priority: "High", neededByDate: later(5), notes: "For the slab", items: [{ materialCode: "ST-016", quantity: 4.5 }, { materialCode: "CM-042", quantity: 20 }] };
      const res = await eng.post("/api/v1/project-material-requests", input);
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      expect(res.body).toMatchObject({ status: "Pending", priority: "High", date: today(), projectId: ids.projects[0], notes: "For the slab" });
      expect(res.body.items).toHaveLength(2);

      const bad = (extra: object) => eng.post("/api/v1/project-material-requests", { ...input, ...extra });
      expect((await bad({ neededByDate: "2020-01-01" })).status).toBe(422);
      expect((await bad({ items: [] })).status).toBe(422);
      expect((await bad({ items: [{ materialCode: "ST-016", quantity: 1 }, { materialCode: "ST-016", quantity: 2 }] })).status).toBe(422);
      expect((await bad({ items: [{ materialCode: "ST-016", quantity: 0 }] })).status).toBe(422);
      expect((await bad({ items: [{ materialCode: "NOPE", quantity: 1 }] })).body.code).toBe("MATERIAL_NOT_FOUND");
      expect((await bad({ projectId: ids.projects[1] })).body.code).toBe("PROJECT_NOT_IN_PROGRESS");
      expect((await bad({ projectId: 9999 })).body.code).toBe("PROJECT_NOT_FOUND");
      expect((await (await as("eng2@wasla.test")).post("/api/v1/project-material-requests", input)).body.code).toBe("NOT_PROJECT_LEADER");
      expect((await (await as("admin@wasla.test")).post("/api/v1/project-material-requests", input)).status).toBe(403);
      // Nothing from the refused attempts was stored: one request with two lines.
      expect(await db.select().from(projectMaterialRequest)).toHaveLength(1);
    });

    it("scopes the stock and request lists to the projects an engineer leads", async () => {
      await stock(ids.projects[0], "ST-016", "10.000");
      expect((await (await as("eng@wasla.test")).get("/api/v1/inventory/project-stock")).body.total).toBe(1);
      expect((await (await as("eng2@wasla.test")).get("/api/v1/inventory/project-stock")).body.total).toBe(0);
      expect((await (await as("eng2@wasla.test")).get("/api/v1/project-material-requests")).body.total).toBe(0);
      expect((await (await as("worker@wasla.test")).get("/api/v1/inventory/project-stock")).status).toBe(403);
    });
  });

  describe("complaints", () => {
    it("lets an Engineer and a Worker file and list their own, and keeps others out", async () => {
      for (const email of ["eng@wasla.test", "worker@wasla.test"]) {
        const user = await as(email);
        const created = await user.post("/api/v1/complaints", { subject: `Issue from ${email}`, body: "Details" });
        expect(created.status, JSON.stringify(created.body)).toBe(201);
        const list = await user.get("/api/v1/complaints");
        expect(list.status).toBe(200);
        expect(list.body.items.map((c: { subject: string }) => c.subject)).toEqual([`Issue from ${email}`]);
      }
      expect((await (await as("admin@wasla.test")).get("/api/v1/complaints")).body.total).toBe(4);
      expect((await (await as("admin@wasla.test")).post("/api/v1/complaints", { subject: "x", body: "y" })).status).toBe(403);
      expect((await (await as("eng@wasla.test")).post("/api/v1/complaints", { subject: "", body: "y" })).status).toBe(422);
    });
  });

  describe("messages: who may be contacted", () => {
    const contactsOf = async (email: string) => ((await (await as(email)).get("/api/v1/messages/contacts")).body.items as { userId: number; role: string }[]).map((c) => c.userId).sort((a, b) => a - b);
    const sorted = (...list: number[]) => list.sort((a, b) => a - b);

    it("gives an Engineer the admins, their clients, their engineers and their workers", async () => {
      expect(await contactsOf("eng@wasla.test")).toEqual(sorted(ids.admin, ids.finance, ids.materialAdmin, ids.client, eng2, worker1));
    });

    it("gives a supervisor who leads nothing the admins, the leader, and the workers on their task", async () => {
      expect(await contactsOf("eng2@wasla.test")).toEqual(sorted(ids.admin, ids.finance, ids.materialAdmin, ids.engineer, worker1));
    });

    it("gives a Worker the admins, their supervisor and leader and the crew on the project, never a client", async () => {
      await db.update(worker).set({ Task_ID: taskId, Assignment_date: "2026-02-03", Wavailability: false }).where(eq(worker.User_ID, worker2));
      expect(await contactsOf("worker@wasla.test")).toEqual(sorted(ids.admin, ids.finance, ids.materialAdmin, eng2, ids.engineer, worker2));
      await db.update(worker).set({ Task_ID: null, Assignment_date: null, Wavailability: true }).where(eq(worker.User_ID, worker2));
      expect(await contactsOf("worker2@wasla.test")).toEqual(sorted(ids.admin, ids.finance, ids.materialAdmin));
    });

    it("sends to a contact and refuses everyone else with 403", async () => {
      const worker = await as("worker@wasla.test");
      const sent = await worker.post("/api/v1/messages", { recipientId: eng2, subject: "Hello", body: "Need cement" });
      expect(sent.status, JSON.stringify(sent.body)).toBe(201);
      for (const recipientId of [ids.client, ids.supplier, worker2, 9999]) {
        const refused = await worker.post("/api/v1/messages", { recipientId, subject: "Hi", body: "x" });
        expect(refused.status, String(recipientId)).toBe(403);
        expect(refused.body.code).toBe("RECIPIENT_NOT_ALLOWED");
      }
      const eng = await as("eng@wasla.test");
      expect((await eng.post("/api/v1/messages", { recipientId: ids.client, subject: "Update", body: "On track" })).status).toBe(201);
      expect((await eng.post("/api/v1/messages", { recipientId: ids.supplier, subject: "Update", body: "x" })).body.code).toBe("RECIPIENT_NOT_ALLOWED");
    });
  });
});
