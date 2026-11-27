// These tests verify schema-aligned authentication routing, status gates and sign-up constraints.
import test from "node:test";
import assert from "node:assert/strict";
import { ROLE_ROUTES, canAccountAccessOperationalDashboard, canAccountAuthenticate } from "../../services/schema/waslaSchema.js";
import { PendingBackendError, createApiClient } from "../../services/api/apiClient.js";
import { createSchemaDemoStore } from "../../services/demo/schemaDemoStore.js";
import { accountService, authService } from "../../services/domains/index.js";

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
