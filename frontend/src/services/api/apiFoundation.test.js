// These tests verify API client errors, production fail-closed behavior and domain services.
import test from "node:test";
import assert from "node:assert/strict";
import { isDevPreviewEnabled, resolveRuntimeDataMode } from "../demoConfig.js";
import { ApiError, PendingBackendError, SessionExpiredError, createApiClient, onSessionExpired, redactSensitivePayload } from "./apiClient.js";
import { createSchemaDemoStore } from "../demo/schemaDemoStore.js";
import {
  accountService,
  authService,
  complaintService,
  getDevPreviewStore,
  inspectionService,
  inventoryService,
  messageService,
  paymentService,
  procurementService,
  projectService,
  resetDevPreviewStore,
  taskService,
} from "../domains/index.js";

const DEV_ENV = { DEV: true, PROD: false };
const PROD_ENV = { DEV: false, PROD: true, VITE_DEMO_ENGINEER_SWITCHER: "true", VITE_DEMO_WORKER_SWITCHER: "true" };

function jsonResponse(data, status = 200, contentType = "application/json") {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => (name.toLowerCase() === "content-type" ? contentType : null) },
    json: async () => data,
    text: async () => JSON.stringify(data),
  };
}

test("runtime mode ALWAYS forces API mode in production and forbids dev preview access", () => {
  assert.equal(isDevPreviewEnabled(PROD_ENV), false);
  assert.equal(resolveRuntimeDataMode("", PROD_ENV), "api");
  assert.equal(resolveRuntimeDataMode("?mode=preview", PROD_ENV), "api");
  assert.equal(resolveRuntimeDataMode("?mode=api", DEV_ENV), "api");
  assert.equal(resolveRuntimeDataMode("", DEV_ENV), "dev-preview");
  assert.throws(() => getDevPreviewStore({ mode: "api", environment: PROD_ENV }), PendingBackendError);
});

test("apiClient handles /health, ProblemDetails 422, 401 SessionExpiredError, and 404/501 PendingBackendError", async () => {
  const client = createApiClient({
    baseUrl: "http://localhost:5080/",
    fetchImpl: async (url) => {
      if (url.endsWith("/health")) {
        return { ok: true, status: 200, headers: { get: () => "text/plain" }, text: async () => "Healthy" };
      }
      if (url.includes("/problem")) {
        return jsonResponse({ title: "Validation failed", status: 422, detail: "Bad budget", errors: { approvedBudget: ["Must be >= 0"] } }, 422, "application/problem+json");
      }
      if (url.includes("/unauth")) {
        return jsonResponse({ title: "Unauthorized", status: 401, detail: "Token expired" }, 401, "application/problem+json");
      }
      return { ok: false, status: 404, headers: { get: () => "text/html" }, text: async () => "<html>Not found</html>" };
    },
  });

  const health = await client.checkHealth();
  assert.equal(health.ok, true);
  assert.equal(health.text, "Healthy");

  await assert.rejects(
    () => client.request("/api/v1/problem"),
    (err) => err instanceof ApiError && err.status === 422 && err.fieldErrors.approvedBudget[0] === "Must be >= 0",
  );

  let eventFired = false;
  const unsub = onSessionExpired(() => { eventFired = true; });
  await assert.rejects(() => client.request("/api/v1/unauth"), SessionExpiredError);
  unsub();
  assert.equal(eventFired, true);

  await assert.rejects(
    () => client.request("/api/v1/projects"),
    (err) => err instanceof PendingBackendError && err.isPendingBackend === true,
  );
});

test("redactSensitivePayload strips credentials before logging", () => {
  const safe = redactSensitivePayload({ email: "a@b.com", password: "Secret123!", nested: { currentPassword: "Old", token: "abc" } });
  assert.equal(safe.password, "[REDACTED]");
  assert.equal(safe.nested.currentPassword, "[REDACTED]");
  assert.equal(safe.nested.token, "[REDACTED]");
  assert.equal(safe.email, "a@b.com");
});

test("API mode domain services build exact requests, map DTOs and never fall back to demo data on errors", async () => {
  const calls = [];
  const client = createApiClient({
    baseUrl: "http://localhost:5080",
    fetchImpl: async (url, init) => {
      const { pathname } = new URL(url);
      calls.push({ url, pathname, method: init.method, body: init.body ? JSON.parse(init.body) : null });
      if (pathname === "/api/v1/projects") {
        return jsonResponse({
          items: [{
            P_ID: 101, Pname: "East Cairo Residences", Plocation: "East Cairo",
            Papproved_budget: 1850000, Pstatus: "In progress", Pcompletion_percent: 64,
            Pstart_date: "2026-10-01", Ptarget_date: "2026-12-30", Leader_eng_id: 3, Assignment_date: "2026-10-01", Client_quotation_id: 1,
          }],
          total: 1, page: 1, pageSize: 20,
        });
      }
      if (pathname === "/api/v1/messages" && init.method === "POST") {
        return jsonResponse({ M_ID: 50, Msubject: "Slab update", Mbody: "Ready for check", Msent_time: "2026-11-27T10:00:00Z", Sender_ID: 11, Recipient_ID: 4 }, 201);
      }
      return { ok: false, status: 501, headers: { get: () => "text/plain" }, text: async () => "Not Implemented" };
    },
  });

  const projects = await projectService.listProjects({ mode: "api", environment: PROD_ENV, client });
  assert.equal(projects.items[0].displayRef, "PR-101");
  assert.equal(projects.items[0].isOperational, true);

  const sent = await messageService.sendMessage({ senderId: 11, recipientId: 4, subject: "Slab update", body: "Ready for check" }, { mode: "api", environment: PROD_ENV, client });
  assert.equal(sent.subject, "Slab update");
  assert.equal(calls[1].method, "POST");
  assert.equal(calls[1].body.subject, "Slab update");

  // Pending endpoint in API mode MUST reject with PendingBackendError, never return demo fallback data.
  await assert.rejects(() => authService.signIn({ email: "nour.hassan@wasla.example", password: "Password12", mode: "api", environment: PROD_ENV, client }), PendingBackendError);
  await assert.rejects(() => inventoryService.listWarehouses({ mode: "api", environment: PROD_ENV, client }), PendingBackendError);
  await assert.rejects(() => procurementService.listCompanyMaterialRequests({ mode: "api", environment: PROD_ENV, client }), PendingBackendError);
  await assert.rejects(() => paymentService.listPayments({ mode: "api", environment: PROD_ENV, client }), PendingBackendError);
  await assert.rejects(() => complaintService.listComplaints({ mode: "api", environment: PROD_ENV, client }), PendingBackendError);
  await assert.rejects(() => inspectionService.listInspections({ mode: "api", environment: PROD_ENV, client }), PendingBackendError);
  await assert.rejects(() => accountService.listAccounts({ mode: "api", environment: PROD_ENV, client }), PendingBackendError);
  await assert.rejects(() => taskService.listTasks({ mode: "api", environment: PROD_ENV, client }), PendingBackendError);
});

test("dev-preview domain services enforce Pending->Active onboarding, single Task_ID and non-reserved transfer stock updates", async () => {
  resetDevPreviewStore();
  const customStore = createSchemaDemoStore({ environment: DEV_ENV });
  const opts = { mode: "dev-preview", environment: DEV_ENV, customStore };

  const reg = await authService.registerClient({
    name: "Horizon Builders", email: "horizon@example.com", password: "Password123", address: "5th Settlement, New Cairo",
  }, opts);
  assert.equal(reg.accStatus, "Pending");

  await assert.rejects(() => authService.signIn({ email: "horizon@example.com", password: "Password123", ...opts }), /Only Active accounts/);

  await accountService.updateAccountStatus(reg.userId, "Active", opts);
  const signedIn = await authService.signIn({ email: "horizon@example.com", password: "Password123", ...opts });
  assert.equal(signedIn.user.role, "Client");

  const wr = await projectService.createWorkRequest(reg.userId, { title: "New boundary wall", description: "Concrete boundary wall", siteAddress: "New Cairo" }, opts);
  assert.equal(wr.status, "Pending");
  await projectService.decideWorkRequest(wr.id, "Approved", opts);

  const cq = await projectService.createQuotation(1, { workRequestId: wr.id, issueDate: "2026-11-27", validUntilDate: "2026-12-27", proposedTotalAmount: 250000, summary: "Boundary turnkey" }, opts);
  await projectService.decideQuotation(cq.id, reg.userId, "Accepted", opts);

  const proj = await projectService.createProject({
    clientQuotationId: cq.id, name: "Horizon Boundary", location: "New Cairo", approvedBudget: 250000,
    startDate: "2026-11-28", targetDate: "2027-01-20", leaderEngId: 3, assignmentDate: "2026-11-28", status: "In progress",
  }, opts);
  assert.equal(proj.isOperational, true);

  const task = await taskService.createTask({
    projectId: proj.id, name: "Excavate footings", startDate: "2026-11-28", deadlineDate: "2026-12-05", supervisorEngId: 4,
  }, opts);
  await taskService.assignWorkerTask(13, { taskId: task.id, assignmentDate: "2026-11-28" }, opts);
  const assignment = await taskService.getWorkerAssignment(13, opts);
  assert.equal(assignment.assignedTask.id, task.id);

  // Material transfer from Central Warehouse (1) -> Project 101 updates Available_Quantity and Allocated_Quantity atomically.
  const whBefore = (await inventoryService.listWarehouseStock({ warehouseId: 1, materialCode: "ST-016", ...opts })).items[0];
  const prBefore = (await inventoryService.listProjectStock({ projectId: 101, materialCode: "ST-016", ...opts })).items[0];
  await inventoryService.updateMaterialTransferStatus(28, "Received", opts);
  const whAfter = (await inventoryService.listWarehouseStock({ warehouseId: 1, materialCode: "ST-016", ...opts })).items[0];
  const prAfter = (await inventoryService.listProjectStock({ projectId: 101, materialCode: "ST-016", ...opts })).items[0];
  assert.equal(whAfter.availableQuantity, whBefore.availableQuantity - 12);
  assert.equal(prAfter.allocatedQuantity, prBefore.allocatedQuantity + 12);
});

test("staff task, worker-request and report calls reach the real endpoints in API mode", async () => {
  const calls = [];
  const taskDto = { id: 9, name: "Pour slab", description: null, startDate: "2026-12-01", deadlineDate: "2026-12-09", taskStatus: "In progress", supervisorEngId: 4, supervisorName: "Lina", projectId: 101, assignedWorkers: [] };
  const client = {
    request: async (path, options = {}) => {
      calls.push({ path, method: options.method, body: options.body });
      if (path === "/api/v1/workers/me/assignment") {
        return {
          worker: { userId: 13, name: "Karim", role: "Worker", accStatus: "Active", worker: { skills: "Welding", availability: false, taskId: 9, assignmentDate: "2026-12-02" } },
          assignedTask: taskDto,
          project: { id: 101, name: "East Cairo Residences", status: "In progress", leaderEngId: 3, completionPercent: 10 },
          supervisor: { userId: 4, name: "Lina", role: "Engineer", accStatus: "Active" },
          mainEngineer: { userId: 3, name: "Omar", role: "Engineer", accStatus: "Active" },
          isReadOnly: false,
        };
      }
      if (path.endsWith("/worker-requests") || path === "/api/v1/workers/me/reports") return { items: [], total: 0 };
      return taskDto;
    },
  };
  const opts = { mode: "api", environment: PROD_ENV, client };

  const view = await taskService.getWorkerAssignment(13, opts);
  assert.equal(calls[0].path, "/api/v1/workers/me/assignment");
  assert.equal(view.assignedTask.id, 9);
  assert.equal(view.assignedTask.assignedWorkers.length, 0);
  assert.equal(view.supervisor.name, "Lina");
  assert.equal(view.mainEngineer.userId, 3);
  assert.equal(view.project.status, "In progress");
  assert.equal(view.isReadOnly, false);

  const updated = await taskService.updateTask(9, { taskStatus: "Completed", description: "" }, opts);
  assert.equal(updated.id, 9);
  assert.deepEqual(calls.at(-1), { path: "/api/v1/tasks/9", method: "PATCH", body: { taskStatus: "Completed", description: null } });
  await assert.rejects(() => taskService.updateTask(9, {}, opts), /Nothing to change/);

  await taskService.requestWorkers(9, { count: "3", skills: " Welding ", notes: "" }, opts);
  assert.deepEqual(calls.at(-1), { path: "/api/v1/tasks/9/worker-requests", method: "POST", body: { count: 3, skills: "Welding" } });
  await assert.rejects(() => taskService.requestWorkers(9, { count: 0 }, opts), /between 1 and 50/);

  await taskService.reportTaskProgress({ taskId: 9, kind: "problem", details: " Leak in the slab " }, opts);
  assert.deepEqual(calls.at(-1), { path: "/api/v1/workers/me/reports", method: "POST", body: { taskId: 9, kind: "problem", details: "Leak in the slab" } });
  await assert.rejects(() => taskService.reportTaskProgress({ taskId: 9, kind: "completed", details: "  " }, opts), /Describe/);
  await assert.rejects(() => taskService.reportTaskProgress({ taskId: 9, kind: "other", details: "x" }, opts), /done or there is a problem/);
});

test("dev-preview preview of worker requests and reports writes messages", async () => {
  resetDevPreviewStore();
  const customStore = createSchemaDemoStore({ environment: DEV_ENV });
  const opts = { mode: "dev-preview", environment: DEV_ENV, customStore };
  const before = customStore.snapshot().messages.length;
  await taskService.requestWorkers(101, { count: 2, notes: "Soon" }, opts);
  assert.ok(customStore.snapshot().messages.length > before);
});
