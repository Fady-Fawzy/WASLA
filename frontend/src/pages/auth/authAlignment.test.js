// These tests verify schema-aligned authentication routing, status gates and sign-up constraints.
import test from "node:test";
import assert from "node:assert/strict";
import { ROLE_ROUTES, canAccountAccessOperationalDashboard, canAccountAuthenticate } from "../../services/schema/waslaSchema.js";
import { PendingBackendError, createApiClient } from "../../services/api/apiClient.js";
import { createSchemaDemoStore } from "../../services/demo/schemaDemoStore.js";
import { accountService, authService } from "../../services/domains/index.js";
test("Worker and Engineer applicants become Pending accounts that an admin activates or deletes", async () => {
  const customStore = createSchemaDemoStore({ environment: { DEV: true } });
  const options = { mode: "dev-preview", environment: { DEV: true }, customStore };
  const form = { name: "Site applicant", password: "Applicant2026", phone: "" };
  const worker = await authService.registerApplicant({ ...form, position: "Worker", email: "worker.applicant@example.test", skills: "Masonry" }, options);
  const engineer = await authService.registerApplicant(
    { ...form, position: "Engineer", email: "engineer.applicant@example.test", specialization: "Structural", yearsOfExp: "4" },
    options,
  );
  assert.deepEqual([worker.role, worker.accStatus, engineer.role, engineer.accStatus], ["Worker", "Pending", "Engineer", "Pending"]);
  await assert.rejects(authService.registerApplicant({ ...form, position: "Administrator", email: "x@example.test" }, options), /Worker or Engineer/);
  await assert.rejects(
    authService.registerApplicant({ ...form, position: "Engineer", email: "y@example.test", specialization: "Civil", yearsOfExp: "-1" }, options),
    /years/,
  );

  await accountService.updateAccountStatus(worker.userId, "Active", { ...options, salary: 9000 });
  await accountService.deleteApplicant(engineer.userId, options);
  const users = customStore.snapshot().userAccounts;
  assert.equal(users.find((u) => u.User_ID === worker.userId).Uacc_status, "Active");
  assert.equal(users.some((u) => u.User_ID === engineer.userId), false);
  await assert.rejects(accountService.deleteApplicant(worker.userId, options), /Pending Worker or Engineer/);
});

test("an applicant signs up through the position's register route", async () => {
  const form = { name: "Applicant", email: "applicant@example.test", position: "Worker", password: "Applicant2026", skills: "Tiling" };
  const options = { mode: "api", client: { request: async (path, request) => {
    assert.equal(path, "/api/v1/auth/register/worker");
    assert.equal(request.method, "POST");
    assert.deepEqual(Object.keys(request.body).sort(), ["email", "name", "password", "phone", "skills"]);
    return { userId: 7 };
  } } };
  assert.deepEqual(await authService.registerApplicant(form, options), { userId: 7 });
});

const DEV_ENV = { DEV: true, PROD: false };
const PROD_ENV = { DEV: false, PROD: true };

test("Active accounts across all five subtypes authenticate and map to their exact role routes", async () => {
  const customStore = createSchemaDemoStore({ environment: DEV_ENV });
  const opts = { mode: "dev-preview", environment: DEV_ENV, customStore };

  const expected = [
    ["nour.hassan@wasla.example", "Administrator", "/admin"],
    ["omar.sami@wasla.example", "Engineer", "/engineer"],
    ["projects@northline.example", "Client", "/client"],
    ["sales@atlas.example", "Supplier", "/supplier"],
    ["tarek.zaki@wasla.example", "Worker", "/worker"],
  ];

  for (const [email, role, route] of expected) {
    const res = await authService.signIn({ email, password: "Password123", ...opts });
    assert.equal(res.user.role, role);
    assert.equal(canAccountAuthenticate(res.user), true);
    assert.equal(canAccountAccessOperationalDashboard(res.user, role), true);
    assert.equal(ROLE_ROUTES[res.user.role], route);
  }
});

test("Pending and Inactive accounts cannot authenticate or access dashboards", async () => {
  const customStore = createSchemaDemoStore({ environment: DEV_ENV });
  const opts = { mode: "dev-preview", environment: DEV_ENV, customStore };

  await assert.rejects(
    () => authService.signIn({ email: "office@stoneworks.example", password: "Password123", ...opts }),
    /Pending/,
  );
  await assert.rejects(
    () => authService.signIn({ email: "hany.samir@wasla.example", password: "Password123", ...opts }),
    /Inactive/,
  );
});

test("Client and Supplier sign-up follow SQL constraints and Applicant payloads are rejected", async () => {
  const customStore = createSchemaDemoStore({ environment: DEV_ENV });
  const opts = { mode: "dev-preview", environment: DEV_ENV, customStore };

  await assert.rejects(
    () => authService.registerClient({
      name: "Bad Client", email: "bad@example.com", password: "Password123", clientType: "Corporate", address: "Cairo",
    }, opts),
    /Client type/,
  );
  await assert.rejects(
    () => authService.registerClient({
      name: "No Address", email: "noaddr@example.com", password: "Password123", address: " ",
    }, opts),
    /Address is required/,
  );
  await assert.rejects(
    () => authService.registerClient({
      name: "Bad Applicant", email: "app@example.com", password: "Password123", type: "Applicant", address: "Cairo",
    }, opts),
    /unsupported/,
  );

  const clientReg = await authService.registerClient({
    name: "Salma Tarek", email: "salma@example.com", password: "Password123", phone: "+201001119999", address: "Heliopolis, Cairo",
  }, opts);
  assert.equal(clientReg.accStatus, "Pending");
  assert.equal(clientReg.role, "Client");

  await assert.rejects(
    () => authService.registerSupplier({
      name: "Missing Tax", email: "tax@example.com", password: "Password123", address: "10th of Ramadan",
    }, opts),
    /Tax registration number/,
  );

  const supReg = await authService.registerSupplier({
    name: "Delta Concrete", email: "sales@deltaconcrete.example", password: "Password123", taxRegNo: "TAX-555-001", address: "Badr City",
  }, opts);
  assert.equal(supReg.accStatus, "Pending");
  assert.equal(supReg.role, "Supplier");

  // Pending registrations require Admin activation before sign-in works.
  await assert.rejects(() => authService.signIn({ email: "sales@deltaconcrete.example", password: "Password123", ...opts }), /Pending/);
  await accountService.updateAccountStatus(supReg.userId, "Active", opts);
  const activated = await authService.signIn({ email: "sales@deltaconcrete.example", password: "Password123", ...opts });
  assert.equal(activated.user.accStatus, "Active");
});

test("Production API mode sign-in surfaces PendingBackendError without falling back to demo data", async () => {
  const client = createApiClient({
    baseUrl: "http://localhost:5080",
    fetchImpl: async () => ({ ok: false, status: 404, headers: { get: () => "text/html" }, text: async () => "Not Found" }),
  });
  await assert.rejects(
    () => authService.signIn({ email: "nour.hassan@wasla.example", password: "Password123", mode: "api", environment: PROD_ENV, client }),
    PendingBackendError,
  );
});

test("Pending and Inactive sign-in rejections include structured accountStatus for status page routing", async () => {
  const customStore = createSchemaDemoStore({ environment: DEV_ENV });
  const opts = { mode: "dev-preview", environment: DEV_ENV, customStore };

  await assert.rejects(
    () => authService.signIn({ email: "office@stoneworks.example", password: "Password123", ...opts }),
    (error) => error?.accountStatus === "Pending",
  );
  await assert.rejects(
    () => authService.signIn({ email: "hany.samir@wasla.example", password: "Password123", ...opts }),
    (error) => error?.accountStatus === "Inactive",
  );
});

test("Forgot password and reset password validate inputs, call Backend contracts in API mode and never fake success when Backend is absent", async () => {
  await assert.rejects(
    () => authService.requestPasswordRecovery("not-an-email", { mode: "dev-preview", environment: DEV_ENV }),
    /valid email/i,
  );
  await assert.rejects(
    () => authService.requestPasswordRecovery("nour.hassan@wasla.example", { mode: "dev-preview", environment: DEV_ENV }),
    PendingBackendError,
  );

  await assert.rejects(
    () => authService.resetPassword({ token: "   ", password: "Password123" }, { mode: "dev-preview", environment: DEV_ENV }),
    (error) => error?.code === "INVALID_RESET_TOKEN",
  );
  await assert.rejects(
    () => authService.resetPassword({ token: "tok-123", password: "short" }, { mode: "dev-preview", environment: DEV_ENV }),
    /10/,
  );
  await assert.rejects(
    () => authService.resetPassword({ token: "tok-123", password: "Password123" }, { mode: "dev-preview", environment: DEV_ENV }),
    PendingBackendError,
  );

  const calls = [];
  const okClient = createApiClient({
    baseUrl: "http://localhost:5080",
    fetchImpl: async (url, init) => {
      calls.push({ url, method: init.method, body: JSON.parse(init.body) });
      return {
        ok: true,
        status: 200,
        headers: { get: () => "application/json" },
        json: async () => ({ accepted: true }),
      };
    },
  });

  const forgotRes = await authService.requestPasswordRecovery("user@example.com", {
    mode: "api",
    environment: PROD_ENV,
    client: okClient,
  });
  assert.equal(forgotRes.accepted, true);

  const resetRes = await authService.resetPassword(
    { token: "reset-token-abc", password: "NewPassword123" },
    { mode: "api", environment: PROD_ENV, client: okClient },
  );
  assert.equal(resetRes.accepted, true);
  assert.deepEqual(calls, [
    { url: "http://localhost:5080/api/v1/auth/forgot-password", method: "POST", body: { email: "user@example.com" } },
    { url: "http://localhost:5080/api/v1/auth/reset-password", method: "POST", body: { token: "reset-token-abc", password: "NewPassword123" } },
  ]);

  const expiredTokenClient = createApiClient({
    baseUrl: "http://localhost:5080",
    fetchImpl: async () => ({
      ok: false,
      status: 410,
      headers: { get: () => "application/problem+json" },
      json: async () => ({ title: "Reset link expired", detail: "Token has expired.", code: "EXPIRED_RESET_TOKEN" }),
    }),
  });
  await assert.rejects(
    () => authService.resetPassword({ token: "expired-tok", password: "NewPassword123" }, { mode: "api", environment: PROD_ENV, client: expiredTokenClient }),
    (error) => error?.status === 410 && error?.code === "EXPIRED_RESET_TOKEN",
  );

  const pendingApiClient = createApiClient({
    baseUrl: "http://localhost:5080",
    fetchImpl: async () => ({
      ok: false,
      status: 403,
      headers: { get: () => "application/problem+json" },
      json: async () => ({ title: "Account pending", detail: "Account is pending approval.", code: "ACCOUNT_PENDING", accStatus: "Pending" }),
    }),
  });
  await assert.rejects(
    () => authService.signIn({ email: "pending@example.com", password: "Password123", mode: "api", environment: PROD_ENV, client: pendingApiClient }),
    (error) => error?.accountStatus === "Pending",
  );

  const missingEndpointClient = createApiClient({
    baseUrl: "http://localhost:5080",
    fetchImpl: async () => ({ ok: false, status: 404, headers: { get: () => "text/html" }, text: async () => "Not Found" }),
  });
  await assert.rejects(
    () => authService.requestPasswordRecovery("user@example.com", { mode: "api", environment: PROD_ENV, client: missingEndpointClient }),
    PendingBackendError,
  );
  await assert.rejects(
    () => authService.resetPassword({ token: "tok-123", password: "NewPassword123" }, { mode: "api", environment: PROD_ENV, client: missingEndpointClient }),
    PendingBackendError,
  );
});

test("In-settings changeOwnPassword validates inputs and calls PATCH /api/v1/auth/me/password", async () => {
  await assert.rejects(
    () => authService.changeOwnPassword({ currentPassword: "", newPassword: "NewPassword123" }, { mode: "dev-preview", environment: DEV_ENV }),
    /current password/i,
  );
  await assert.rejects(
    () => authService.changeOwnPassword({ currentPassword: "SamePassword1", newPassword: "SamePassword1" }, { mode: "dev-preview", environment: DEV_ENV }),
    /different/i,
  );
  const previewChange = await authService.changeOwnPassword(
    { currentPassword: "OldPassword1", newPassword: "NewPassword2" },
    { mode: "dev-preview", environment: DEV_ENV },
  );
  assert.equal(previewChange.updated, true);

  const calls = [];
  const okClient = createApiClient({
    baseUrl: "http://localhost:5080",
    fetchImpl: async (url, init) => {
      calls.push({ url, method: init.method, body: JSON.parse(init.body) });
      return {
        ok: true,
        status: 200,
        headers: { get: () => "application/json" },
        json: async () => ({ updated: true }),
      };
    },
  });

  const apiChange = await authService.changeOwnPassword(
    { currentPassword: "OldPassword1", newPassword: "NewPassword2" },
    { mode: "api", environment: PROD_ENV, client: okClient },
  );
  assert.equal(apiChange.updated, true);
  assert.deepEqual(calls, [
    { url: "http://localhost:5080/api/v1/auth/me/password", method: "PATCH", body: { currentPassword: "OldPassword1", newPassword: "NewPassword2" } },
  ]);
});
