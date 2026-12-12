// Route-level tests for the Engineer and Worker portal endpoints: who may call each one (role and
// admin type, fail closed) and which bodies are refused, before any database is touched. The
// session middleware is replaced by a header-driven stand-in and every repository call is a spy,
// so these tests prove the wiring (guards, validation, what reaches the repository), not SQL; the
// transactional rules are covered by tests/integration/staff-portal.test.ts (needs PostgreSQL).
import type { NextFunction, Request, Response } from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import type { Database } from "../../src/config/database.js";
import { parseEnv } from "../../src/config/env.js";
import { createLogger } from "../../src/config/logger.js";
import type { AuthState } from "../../src/middleware/authenticate.js";
import { UnauthorizedError } from "../../src/shared/errors/app-error.js";

vi.mock("../../src/middleware/authenticate.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/middleware/authenticate.js")>();
  return {
    ...actual,
    // The real requireRole / requireAdminType run; only the session lookup is replaced.
    requireAuth: () => (req: Request, res: Response, next: NextFunction) => {
      const raw = req.header("x-test-auth");
      if (!raw) {
        next(new UnauthorizedError("Sign in to continue.", "UNAUTHENTICATED"));
        return;
      }
      res.locals.auth = JSON.parse(raw);
      next();
    },
  };
});

vi.mock("../../src/modules/tasks/tasks.repository.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/modules/tasks/tasks.repository.js")>()),
  listTasks: vi.fn(),
  createTask: vi.fn(),
  updateTask: vi.fn(),
  requestWorkers: vi.fn(),
}));
vi.mock("../../src/modules/workers/workers.repository.js", () => ({
  setWorkerAssignment: vi.fn(),
  getOwnAssignment: vi.fn(),
  reportTask: vi.fn(),
}));
vi.mock("../../src/modules/projects/projects.repository.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/modules/projects/projects.repository.js")>()),
  listProjects: vi.fn(),
  updateProject: vi.fn(),
}));
vi.mock("../../src/modules/inspections/inspections.repository.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/modules/inspections/inspections.repository.js")>()),
  listInspections: vi.fn(),
  updateInspection: vi.fn(),
}));
vi.mock("../../src/modules/inventory/stock.repository.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/modules/inventory/stock.repository.js")>()),
  logConsumption: vi.fn(),
}));
vi.mock("../../src/modules/material-requests/project-material-requests.repository.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/modules/material-requests/project-material-requests.repository.js")>()),
  createProjectMaterialRequest: vi.fn(),
}));
vi.mock("../../src/modules/complaints/complaints.repository.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/modules/complaints/complaints.repository.js")>()),
  listComplaints: vi.fn(),
  createComplaint: vi.fn(),
}));
vi.mock("../../src/modules/messages/messages.repository.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/modules/messages/messages.repository.js")>()),
  listContacts: vi.fn(),
  sendMessage: vi.fn(),
}));
vi.mock("../../src/modules/users/account-repository.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/modules/users/account-repository.js")>();
  return { ...actual, listAccounts: vi.fn(), updateOwnProfile: vi.fn(actual.updateOwnProfile) };
});

const tasks = await import("../../src/modules/tasks/tasks.repository.js");
const workers = await import("../../src/modules/workers/workers.repository.js");
const projects = await import("../../src/modules/projects/projects.repository.js");
const inspections = await import("../../src/modules/inspections/inspections.repository.js");
const stock = await import("../../src/modules/inventory/stock.repository.js");
const pmr = await import("../../src/modules/material-requests/project-material-requests.repository.js");
const complaints = await import("../../src/modules/complaints/complaints.repository.js");
const messages = await import("../../src/modules/messages/messages.repository.js");
const accounts = await import("../../src/modules/users/account-repository.js");

const ORIGIN = "http://localhost:5173";
const db = { sentinel: true } as unknown as Database;
const app = createApp({
  env: parseEnv({ NODE_ENV: "test", LOG_LEVEL: "silent", ALLOWED_ORIGINS: ORIGIN }),
  logger: createLogger("silent"),
  getDb: () => db,
});

type Who = "engineer" | "worker" | "client" | "supplier" | "superAdmin" | "generalAdmin" | "materialAdmin";
const ROLE_OF: Record<Who, [string, string | null]> = {
  engineer: ["Engineer", null],
  worker: ["Worker", null],
  client: ["Client", null],
  supplier: ["Supplier", null],
  superAdmin: ["Administrator", "Super Admin"],
  generalAdmin: ["Administrator", "General Admin"],
  materialAdmin: ["Administrator", "Material Admin"],
};

/** The signed-in user the stand-in session middleware puts in res.locals.auth. */
function session(who: Who, userId = 7): AuthState {
  const [role, title] = ROLE_OF[who];
  return {
    userId,
    role,
    sessionId: "test-session",
    account: { userId, name: "Test User", administrator: title ? { title, department: "Ops", salary: 1 } : null },
  } as unknown as AuthState;
}

function call(method: "get" | "post" | "patch", path: string, who?: Who, body?: object) {
  const req = request(app)[method](path).set("Origin", ORIGIN);
  if (who) req.set("x-test-auth", JSON.stringify(session(who)));
  return body === undefined ? req : req.send(body);
}

beforeEach(() => {
  vi.mocked(tasks.createTask).mockResolvedValue({ id: 1 } as never);
  vi.mocked(tasks.updateTask).mockResolvedValue({ id: 1 } as never);
  vi.mocked(tasks.requestWorkers).mockResolvedValue({ items: [], total: 0 });
  vi.mocked(workers.setWorkerAssignment).mockResolvedValue({ userId: 3 } as never);
  vi.mocked(workers.getOwnAssignment).mockResolvedValue({ assignedTask: null } as never);
  vi.mocked(workers.reportTask).mockResolvedValue({ items: [], total: 0 });
  vi.mocked(projects.updateProject).mockResolvedValue({ id: 1 } as never);
  vi.mocked(inspections.updateInspection).mockResolvedValue({ id: 1 } as never);
  vi.mocked(stock.logConsumption).mockResolvedValue({ projectId: 1 } as never);
  vi.mocked(pmr.createProjectMaterialRequest).mockResolvedValue({ id: 1 } as never);
  vi.mocked(complaints.createComplaint).mockResolvedValue({ id: 1 } as never);
  vi.mocked(complaints.listComplaints).mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
  vi.mocked(messages.sendMessage).mockResolvedValue({ id: 1 } as never);
});

const validTask = { projectId: 4, name: " Pour slab ", description: "", startDate: "2026-12-01", deadlineDate: "2026-12-10", supervisorEngId: 9 };

describe("POST /api/v1/tasks (ENG-003)", () => {
  it("needs a session and an Engineer or General/Super Administrator", async () => {
    expect((await call("post", "/api/v1/tasks", undefined, validTask)).status).toBe(401);
    for (const who of ["worker", "client", "supplier", "materialAdmin"] as const) {
      expect((await call("post", "/api/v1/tasks", who, validTask)).status, who).toBe(403);
    }
    expect(tasks.createTask).not.toHaveBeenCalled();
  });

  it("hands the cleaned body and the signed-in actor to the repository", async () => {
    const res = await call("post", "/api/v1/tasks", "engineer", validTask);
    expect(res.status).toBe(201);
    expect(tasks.createTask).toHaveBeenCalledWith(db, expect.objectContaining({ userId: 7, role: "Engineer" }), {
      projectId: 4,
      name: "Pour slab",
      description: null,
      startDate: "2026-12-01",
      deadlineDate: "2026-12-10",
      taskStatus: "In progress",
      supervisorEngId: 9,
    });
    expect((await call("post", "/api/v1/tasks", "generalAdmin", validTask)).status).toBe(201);
    expect((await call("post", "/api/v1/tasks", "superAdmin", validTask)).status).toBe(201);
  });

  it("accepts exactly the shape the frontend sends, including taskStatus", async () => {
    const res = await call("post", "/api/v1/tasks", "engineer", { ...validTask, description: null, taskStatus: "Completed" });
    expect(res.status).toBe(201);
  });

  it.each([
    ["no project", { projectId: undefined }],
    ["a blank name", { name: "   " }],
    ["a name over 200 characters", { name: "x".repeat(201) }],
    ["a deadline before the start", { deadlineDate: "2026-11-30" }],
    ["an impossible date", { startDate: "2026-02-30" }],
    ["a status outside the list", { taskStatus: "Pending" }],
    ["no supervisor", { supervisorEngId: undefined }],
    ["a string project id", { projectId: "abc" }],
    ["an unknown field", { workerUserId: 5 }],
  ])("refuses %s with 422 and does not call the repository", async (_label, change) => {
    const res = await call("post", "/api/v1/tasks", "engineer", { ...validTask, ...change });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe("VALIDATION_ERROR");
    expect(tasks.createTask).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/v1/tasks/:taskId/status (ENG-004) and /:taskId (ENG-013)", () => {
  it("refuses roles that do not manage tasks", async () => {
    for (const who of ["worker", "client", "supplier", "materialAdmin"] as const) {
      expect((await call("patch", "/api/v1/tasks/3/status", who, { taskStatus: "Completed" })).status, who).toBe(403);
      expect((await call("patch", "/api/v1/tasks/3", who, { description: "x" })).status, who).toBe(403);
    }
    expect(tasks.updateTask).not.toHaveBeenCalled();
  });

  it("updates the status, and the description with it", async () => {
    expect((await call("patch", "/api/v1/tasks/3/status", "engineer", { taskStatus: "Completed" })).status).toBe(200);
    expect(tasks.updateTask).toHaveBeenLastCalledWith(db, expect.objectContaining({ userId: 7 }), 3, { taskStatus: "Completed" });
    expect((await call("patch", "/api/v1/tasks/3", "engineer", { taskStatus: "In progress", description: " Rebar checked " })).status).toBe(200);
    expect(tasks.updateTask).toHaveBeenLastCalledWith(db, expect.anything(), 3, { taskStatus: "In progress", description: "Rebar checked" });
    expect((await call("patch", "/api/v1/tasks/3", "engineer", { description: "   " })).status).toBe(200);
    expect(tasks.updateTask).toHaveBeenLastCalledWith(db, expect.anything(), 3, { description: null });
  });

  it.each([
    ["/api/v1/tasks/3/status", {}],
    ["/api/v1/tasks/3/status", { taskStatus: "Pending" }],
    ["/api/v1/tasks/3/status", { taskStatus: "Completed", description: "x" }],
    ["/api/v1/tasks/0/status", { taskStatus: "Completed" }],
    ["/api/v1/tasks/abc", { description: "x" }],
    ["/api/v1/tasks/3", {}],
    ["/api/v1/tasks/3", { taskStatus: "Done" }],
    ["/api/v1/tasks/3", { supervisorEngId: 2 }],
    ["/api/v1/tasks/3", { description: "x".repeat(10_001) }],
  ])("refuses PATCH %s %j with 422", async (path, body) => {
    expect((await call("patch", path, "engineer", body)).status).toBe(422);
    expect(tasks.updateTask).not.toHaveBeenCalled();
  });
});

describe("POST /api/v1/tasks/:taskId/worker-requests", () => {
  it("is for Engineers only (the repository narrows it to the leader or supervisor)", async () => {
    for (const who of ["worker", "client", "supplier", "generalAdmin", "superAdmin"] as const) {
      expect((await call("post", "/api/v1/tasks/3/worker-requests", who, { count: 2 })).status, who).toBe(403);
    }
    expect((await call("post", "/api/v1/tasks/3/worker-requests", undefined, { count: 2 })).status).toBe(401);
  });

  it("passes the request on", async () => {
    const res = await call("post", "/api/v1/tasks/3/worker-requests", "engineer", { count: 3, skills: " Welding ", notes: "" });
    expect(res.status).toBe(201);
    expect(tasks.requestWorkers).toHaveBeenCalledWith(db, expect.objectContaining({ userId: 7 }), 3, { count: 3, skills: "Welding", notes: null });
  });

  it.each([{ count: 0 }, { count: 51 }, { count: 1.5 }, { count: "2" }, {}, { count: 2, extra: true }, { count: 2, skills: "x".repeat(1001) }])(
    "refuses %j with 422",
    async (body) => {
      expect((await call("post", "/api/v1/tasks/3/worker-requests", "engineer", body)).status).toBe(422);
      expect(tasks.requestWorkers).not.toHaveBeenCalled();
    },
  );
});

describe("workers: assignment (ENG-005), own assignment (WRK-002) and reports", () => {
  it("lets an Engineer or General/Super Admin assign, and nobody else", async () => {
    const body = { taskId: 4, assignmentDate: "2026-12-01" };
    for (const who of ["worker", "client", "supplier", "materialAdmin"] as const) {
      expect((await call("patch", "/api/v1/workers/3/assignment", who, body)).status, who).toBe(403);
    }
    expect(workers.setWorkerAssignment).not.toHaveBeenCalled();
    expect((await call("patch", "/api/v1/workers/3/assignment", "engineer", body)).status).toBe(200);
    expect(workers.setWorkerAssignment).toHaveBeenLastCalledWith(db, expect.objectContaining({ role: "Engineer" }), 3, body);
    expect((await call("patch", "/api/v1/workers/3/assignment", "generalAdmin", { taskId: null })).status).toBe(200);
    expect(workers.setWorkerAssignment).toHaveBeenLastCalledWith(db, expect.anything(), 3, { taskId: null, assignmentDate: null });
  });

  it("still needs an assignment date with a task, and a real worker id", async () => {
    expect((await call("patch", "/api/v1/workers/3/assignment", "engineer", { taskId: 4 })).status).toBe(422);
    expect((await call("patch", "/api/v1/workers/me/assignment", "engineer", { taskId: null })).status).toBe(422);
  });

  it("GET /me/assignment is the Worker's own", async () => {
    for (const who of ["engineer", "client", "supplier", "generalAdmin"] as const) {
      expect((await call("get", "/api/v1/workers/me/assignment", who)).status, who).toBe(403);
    }
    expect((await call("get", "/api/v1/workers/me/assignment")).status).toBe(401);
    const res = await call("get", "/api/v1/workers/me/assignment", "worker");
    expect(res.status).toBe(200);
    expect(workers.getOwnAssignment).toHaveBeenCalledWith(db, 7);
  });

  it("POST /me/reports is for Workers and validates the body", async () => {
    const valid = { taskId: 4, kind: "completed", details: " Slab finished " };
    for (const who of ["engineer", "client", "generalAdmin"] as const) {
      expect((await call("post", "/api/v1/workers/me/reports", who, valid)).status, who).toBe(403);
    }
    const res = await call("post", "/api/v1/workers/me/reports", "worker", valid);
    expect(res.status).toBe(201);
    expect(workers.reportTask).toHaveBeenCalledWith(db, expect.objectContaining({ userId: 7, role: "Worker" }), { taskId: 4, kind: "completed", details: "Slab finished" });
    for (const bad of [
      { ...valid, kind: "done" },
      { ...valid, details: "  " },
      { ...valid, taskId: 0 },
      { kind: "problem", details: "x" },
      { ...valid, extra: 1 },
    ]) {
      expect((await call("post", "/api/v1/workers/me/reports", "worker", bad)).status, JSON.stringify(bad)).toBe(422);
    }
    expect(workers.reportTask).toHaveBeenCalledTimes(1);
  });
});

describe("PATCH /api/v1/projects/:projectId (ENG-001)", () => {
  it("lets an Engineer reach the repository with a completion percentage (it enforces the leader and In progress rules)", async () => {
    const res = await call("patch", "/api/v1/projects/4", "engineer", { completionPercent: 55.5 });
    expect(res.status).toBe(200);
    expect(projects.updateProject).toHaveBeenCalledWith(db, expect.objectContaining({ role: "Engineer", userId: 7 }), 4, { completionPercent: 55.5 });
  });

  it("refuses other roles and a Material Admin", async () => {
    for (const who of ["worker", "client", "supplier", "materialAdmin"] as const) {
      expect((await call("patch", "/api/v1/projects/4", who, { completionPercent: 10 })).status, who).toBe(403);
    }
    expect(projects.updateProject).not.toHaveBeenCalled();
  });

  it.each([{ completionPercent: 100.5 }, { completionPercent: -1 }, { completionPercent: "50" }, { completionPercent: null }, {}, { name: "x" }])(
    "refuses %j with 422",
    async (body) => {
      expect((await call("patch", "/api/v1/projects/4", "engineer", body)).status).toBe(422);
      expect(projects.updateProject).not.toHaveBeenCalled();
    },
  );
});

describe("PATCH /api/v1/inspections/:siId (ENG-007)", () => {
  it("is for Engineers and General/Super Administrators", async () => {
    for (const who of ["worker", "client", "supplier", "materialAdmin"] as const) {
      expect((await call("patch", "/api/v1/inspections/5", who, { notes: "x" })).status, who).toBe(403);
    }
    expect(inspections.updateInspection).not.toHaveBeenCalled();
    const res = await call("patch", "/api/v1/inspections/5", "engineer", { notes: " All clear ", status: "Completed" });
    expect(res.status).toBe(200);
    expect(inspections.updateInspection).toHaveBeenCalledWith(db, expect.objectContaining({ userId: 7 }), 5, { notes: "All clear", status: "Completed" });
    expect((await call("patch", "/api/v1/inspections/5", "engineer", { notes: "" })).status).toBe(200);
    expect(inspections.updateInspection).toHaveBeenLastCalledWith(db, expect.anything(), 5, { notes: null });
    expect((await call("patch", "/api/v1/inspections/5", "generalAdmin", { estimatedCost: 99.5 })).status).toBe(200);
  });

  it.each([
    {},
    { status: "Scheduled" },
    { status: "Cancelled" },
    { status: "Requested" },
    { description: " " },
    { estimatedCost: -1 },
    { condEngineerId: 3 },
    { notes: "x".repeat(10_001) },
  ])("refuses %j with 422", async (body) => {
    expect((await call("patch", "/api/v1/inspections/5", "engineer", body)).status).toBe(422);
    expect(inspections.updateInspection).not.toHaveBeenCalled();
  });

  it("does not confuse the update with the client's reschedule or the admin's confirm", async () => {
    expect((await call("patch", "/api/v1/inspections/5/reschedule", "engineer", { date: "2999-01-01T09:00:00Z" })).status).toBe(403);
    expect((await call("patch", "/api/v1/inspections/5/confirm", "engineer", {})).status).toBe(403);
  });
});

describe("PATCH /api/v1/inventory/project-stock/:projectId/:materialCode/consumption (ENG-009)", () => {
  const path = "/api/v1/inventory/project-stock/4/ST-016/consumption";

  it("is for the project's engineer or a material-handling Administrator", async () => {
    for (const who of ["worker", "client", "supplier", "generalAdmin"] as const) {
      expect((await call("patch", path, who, { consumedQuantity: 3 })).status, who).toBe(403);
    }
    expect(stock.logConsumption).not.toHaveBeenCalled();
    expect((await call("patch", path, "engineer", { consumedQuantity: 3.25 })).status).toBe(200);
    expect(stock.logConsumption).toHaveBeenLastCalledWith(db, expect.objectContaining({ userId: 7 }), 4, "ST-016", 3.25);
    expect((await call("patch", path, "materialAdmin", { consumedQuantity: 0 })).status).toBe(200);
    expect((await call("patch", "/api/v1/inventory/project-stock/4/A%2FB%20C/consumption", "engineer", { consumedQuantity: 1 })).status).toBe(200);
    expect(stock.logConsumption).toHaveBeenLastCalledWith(db, expect.anything(), 4, "A/B C", 1);
  });

  it.each([{ consumedQuantity: -1 }, { consumedQuantity: 1.0005 }, { consumedQuantity: "3" }, { consumedQuantity: null }, {}, { delta: 1 }, { consumedQuantity: 1, projectId: 2 }])(
    "refuses %j with 422",
    async (body) => {
      expect((await call("patch", path, "engineer", body)).status).toBe(422);
      expect(stock.logConsumption).not.toHaveBeenCalled();
    },
  );

  it("refuses a project id that is not a positive integer", async () => {
    expect((await call("patch", "/api/v1/inventory/project-stock/0/ST-016/consumption", "engineer", { consumedQuantity: 1 })).status).toBe(422);
  });
});

describe("POST /api/v1/project-material-requests (ENG-011)", () => {
  const valid = {
    projectId: 4,
    priority: "High",
    date: "2026-12-01",
    neededByDate: "2026-12-20",
    notes: " ",
    items: [
      { materialCode: "ST-016", quantity: 12.5 },
      { materialCode: "CM-042", quantity: 40 },
    ],
  };

  it("is for Engineers only; the repository checks they lead the project", async () => {
    for (const who of ["worker", "client", "supplier", "generalAdmin", "materialAdmin", "superAdmin"] as const) {
      expect((await call("post", "/api/v1/project-material-requests", who, valid)).status, who).toBe(403);
    }
    expect(pmr.createProjectMaterialRequest).not.toHaveBeenCalled();
    const res = await call("post", "/api/v1/project-material-requests", "engineer", valid);
    expect(res.status).toBe(201);
    // The client's own date is not trusted: the server dates the request.
    expect(pmr.createProjectMaterialRequest).toHaveBeenCalledWith(db, expect.objectContaining({ userId: 7 }), {
      projectId: 4,
      priority: "High",
      neededByDate: "2026-12-20",
      notes: null,
      items: valid.items,
    });
  });

  it.each([
    ["no lines", { items: [] }],
    ["a repeated material", { items: [{ materialCode: "A", quantity: 1 }, { materialCode: "A", quantity: 2 }] }],
    ["a zero quantity", { items: [{ materialCode: "A", quantity: 0 }] }],
    ["a negative quantity", { items: [{ materialCode: "A", quantity: -3 }] }],
    ["four decimals", { items: [{ materialCode: "A", quantity: 1.0001 }] }],
    ["a string quantity", { items: [{ materialCode: "A", quantity: "3" }] }],
    ["a blank code", { items: [{ materialCode: " ", quantity: 1 }] }],
    ["an unknown priority", { priority: "Critical" }],
    ["a bad date", { neededByDate: "20-12-2026" }],
    ["a missing date", { neededByDate: undefined }],
    ["an unknown field", { status: "Approved" }],
  ])("refuses %s with 422", async (_label, change) => {
    expect((await call("post", "/api/v1/project-material-requests", "engineer", { ...valid, ...change })).status).toBe(422);
    expect(pmr.createProjectMaterialRequest).not.toHaveBeenCalled();
  });
});

describe("complaints for staff (COMM-003, COMM-004)", () => {
  it("lets everyone but the Super Admin file and list their own; complaints go to the Super Admin", async () => {
    for (const who of ["engineer", "worker", "client", "supplier", "generalAdmin", "materialAdmin"] as const) {
      const res = await call("post", "/api/v1/complaints", who, { subject: "Unsafe scaffold", body: "Level 3 has no rail." });
      expect(res.status, who).toBe(201);
      expect((await call("get", "/api/v1/complaints", who)).status, who).toBe(200);
    }
    expect(complaints.createComplaint).toHaveBeenLastCalledWith(db, { compUserId: 7, subject: "Unsafe scaffold", body: "Level 3 has no rail." });
    // Refused whatever the body holds, even an invalid one.
    for (const body of [{ subject: "s", body: "b" }, { subject: " " }]) {
      const own = await call("post", "/api/v1/complaints", "superAdmin", body);
      expect([own.status, own.body.code]).toEqual([403, "SUPER_ADMIN_RECEIVES_COMPLAINTS"]);
    }
  });

  it("lets only the Super Admin change a complaint's status", async () => {
    for (const who of ["generalAdmin", "materialAdmin"] as const) {
      const res = await call("patch", "/api/v1/complaints/1/status", who, { status: "Resolved" });
      expect([res.status, res.body.code], who).toEqual([403, "ADMIN_AREA_FORBIDDEN"]);
    }
  });

  it("refuses filing for someone else, extra fields and blanks", async () => {
    expect((await call("post", "/api/v1/complaints", "worker", { compUserId: 99, subject: "s", body: "b" })).status).toBe(422);
    expect((await call("post", "/api/v1/complaints", "worker", { subject: "s", body: "b", status: "Resolved" })).status).toBe(422);
    expect((await call("post", "/api/v1/complaints", "engineer", { subject: " ", body: "b" })).status).toBe(422);
    expect((await call("patch", "/api/v1/complaints/1/status", "engineer", { status: "Resolved" })).status).toBe(403);
  });
});

describe("messages for staff (COMM-002, COMM-005)", () => {
  const send = (who: Who, recipientId: number) => call("post", "/api/v1/messages", who, { recipientId, subject: "Hi", body: "Hello" });

  it("sends only to the engineer's or worker's contacts, 403 RECIPIENT_NOT_ALLOWED otherwise", async () => {
    vi.mocked(messages.listContacts).mockResolvedValue([
      { userId: 21, name: "Site client", role: "Client" },
      { userId: 22, name: "Admin", role: "Administrator" },
    ]);
    expect((await send("engineer", 21)).status).toBe(201);
    expect(messages.sendMessage).toHaveBeenLastCalledWith(db, { senderId: 7, recipientId: 21, subject: "Hi", body: "Hello" });
    const refused = await send("engineer", 99);
    expect(refused.status).toBe(403);
    expect(refused.body.code).toBe("RECIPIENT_NOT_ALLOWED");

    vi.mocked(messages.listContacts).mockResolvedValue([{ userId: 22, name: "Admin", role: "Administrator" }]);
    expect((await send("worker", 22)).status).toBe(201);
    // A worker's list holds no client, so a client is refused whoever the project is.
    const client = await send("worker", 21);
    expect(client.status).toBe(403);
    expect(client.body.code).toBe("RECIPIENT_NOT_ALLOWED");
    expect(messages.sendMessage).toHaveBeenCalledTimes(2);
  });

  it("an Administrator needs no contact list; a Supplier sends to administrators only", async () => {
    expect((await send("generalAdmin", 99)).status).toBe(201);
    expect(messages.listContacts).not.toHaveBeenCalled();
    vi.mocked(messages.listContacts).mockResolvedValue([{ userId: 22, name: "Admin", role: "Administrator" }]);
    expect((await send("supplier", 22)).status).toBe(201);
    const refused = await send("supplier", 23);
    expect(refused.status).toBe(403);
    expect(refused.body.code).toBe("RECIPIENT_NOT_ALLOWED");
  });

  it("keeps refusing a message to yourself and a forged sender", async () => {
    vi.mocked(messages.listContacts).mockResolvedValue([{ userId: 7, name: "Me", role: "Engineer" }]);
    expect((await send("engineer", 7)).status).toBe(422);
    const forged = await call("post", "/api/v1/messages", "worker", { senderId: 8, recipientId: 22, subject: "s", body: "b" });
    expect(forged.status).toBe(422);
  });

  it("serves GET /contacts from the repository for the signed-in viewer", async () => {
    vi.mocked(messages.listContacts).mockResolvedValue([{ userId: 22, name: "Admin", role: "Administrator" }]);
    const res = await call("get", "/api/v1/messages/contacts", "worker");
    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([{ userId: 22, name: "Admin", role: "Administrator" }]);
    expect(messages.listContacts).toHaveBeenCalledWith(db, expect.objectContaining({ role: "Worker" }));
  });
});

describe("GET /api/v1/accounts for Engineers (ADM-001 directory)", () => {
  const dto = (role: string) => ({
    userId: 5,
    name: "Karim",
    role,
    engineer: role === "Engineer" ? { specialization: "MEP", yearsOfExp: 4, salary: 9000 } : null,
    worker: role === "Worker" ? { salary: 400, skills: "Tiling", availability: true, taskId: null, assignmentDate: null } : null,
    administrator: null,
  });

  it("returns Active Workers and Engineers with salaries nulled", async () => {
    vi.mocked(accounts.listAccounts).mockResolvedValue({ items: [dto("Worker"), dto("Engineer")] as never, total: 2, page: 1, pageSize: 20 });
    const res = await call("get", "/api/v1/accounts?role=Worker&status=Active", "engineer");
    expect(res.status).toBe(200);
    expect(accounts.listAccounts).toHaveBeenCalledWith(db, expect.objectContaining({ role: "Worker", status: "Active" }));
    expect(res.body.items[0].worker.salary).toBeNull();
    expect(res.body.items[1].engineer.salary).toBeNull();
    expect(res.body.items[0].worker.skills).toBe("Tiling");
    expect(JSON.stringify(res.body)).not.toContain("9000");
  });

  it("forces Active when no status is given", async () => {
    vi.mocked(accounts.listAccounts).mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
    expect((await call("get", "/api/v1/accounts?role=Engineer", "engineer")).status).toBe(200);
    expect(accounts.listAccounts).toHaveBeenLastCalledWith(db, expect.objectContaining({ role: "Engineer", status: "Active" }));
  });

  it("refuses everything else on /accounts, fail closed", async () => {
    for (const path of [
      "/api/v1/accounts",
      "/api/v1/accounts?role=Client",
      "/api/v1/accounts?role=Administrator&status=Active",
      "/api/v1/accounts?role=Supplier",
      "/api/v1/accounts?role=Worker&status=Pending",
      "/api/v1/accounts?role=Worker&status=Inactive",
    ]) {
      const res = await call("get", path, "engineer");
      expect(res.status, path).toBe(403);
      expect(res.body.code, path).toBe("ROLE_FORBIDDEN");
    }
    expect(accounts.listAccounts).not.toHaveBeenCalled();
    expect((await call("patch", "/api/v1/accounts/5/status", "engineer", { status: "Active", salary: 9 })).status).toBe(403);
    expect((await call("post", "/api/v1/accounts/staff", "engineer", {})).status).toBe(403);
    expect((await call("get", "/api/v1/accounts?role=Worker", "worker")).status).toBe(403);
    expect((await call("get", "/api/v1/accounts?role=Worker", "client")).status).toBe(403);
  });

  it("leaves the administrator's directory unchanged, salaries included", async () => {
    vi.mocked(accounts.listAccounts).mockResolvedValue({ items: [dto("Worker")] as never, total: 1, page: 1, pageSize: 20 });
    const res = await call("get", "/api/v1/accounts?role=Worker&status=Pending", "generalAdmin");
    expect(res.status).toBe(200);
    expect(res.body.items[0].worker.salary).toBe(400);
  });
});

describe("PATCH /api/v1/auth/me/profile for staff", () => {
  it("lets a Worker change skills (blank clears them) and an Engineer their specialization", async () => {
    vi.mocked(accounts.updateOwnProfile).mockResolvedValue({ userId: 7 } as never);
    expect((await call("patch", "/api/v1/auth/me/profile", "worker", { skills: " Welding, tiling " })).status).toBe(200);
    expect(accounts.updateOwnProfile).toHaveBeenLastCalledWith(db, 7, "Worker", { skills: "Welding, tiling" });
    expect((await call("patch", "/api/v1/auth/me/profile", "worker", { skills: "  " })).status).toBe(200);
    expect(accounts.updateOwnProfile).toHaveBeenLastCalledWith(db, 7, "Worker", { skills: null });
    expect((await call("patch", "/api/v1/auth/me/profile", "engineer", { specialization: "MEP", yearsOfExp: 6 })).status).toBe(200);
    expect(accounts.updateOwnProfile).toHaveBeenLastCalledWith(db, 7, "Engineer", { specialization: "MEP", yearsOfExp: 6 });
  });

  it("refuses a field that belongs to another role before touching the database", async () => {
    const real = (await vi.importActual<typeof import("../../src/modules/users/account-repository.js")>("../../src/modules/users/account-repository.js")).updateOwnProfile;
    vi.mocked(accounts.updateOwnProfile).mockImplementation(real);
    const skills = await call("patch", "/api/v1/auth/me/profile", "engineer", { skills: "Welding" });
    expect(skills.status).toBe(422);
    expect(skills.body.errors.skills).toBeDefined();
    expect((await call("patch", "/api/v1/auth/me/profile", "worker", { specialization: "MEP" })).status).toBe(422);
    expect((await call("patch", "/api/v1/auth/me/profile", "client", { yearsOfExp: 3 })).status).toBe(422);
  });

  it("refuses bad values", async () => {
    for (const body of [{ skills: "x".repeat(4001) }, { yearsOfExp: -1 }, { yearsOfExp: 1.5 }, { specialization: " " }, { salary: 5 }, { skills: 7 }]) {
      expect((await call("patch", "/api/v1/auth/me/profile", "worker", body)).status, JSON.stringify(body)).toBe(422);
    }
  });
});
