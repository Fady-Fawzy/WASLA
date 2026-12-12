// These tests verify centralized route access guards, role isolation, fail-closed unknown roles and safe redirects.
import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSignInRedirectUrl,
  isSafeInternalPath,
  isValidRole,
  resolveDashboardLabel,
  resolveHomeRoute,
  resolvePostSignInTarget,
  resolveRouteAccess,
  sanitizeReturnTo,
} from "./routeAccess.js";

const VALID_ROLES = [
  ["Administrator", "/admin", "Admin Dashboard"],
  ["Engineer", "/engineer", "Engineer Dashboard"],
  ["Client", "/client", "Client Dashboard"],
  ["Supplier", "/supplier", "Supplier Dashboard"],
  ["Worker", "/worker", "Worker Dashboard"],
];

test("Role validation and home routing map all five valid roles and fail closed for unknown roles", () => {
  for (const [role, expectedPath, expectedLabel] of VALID_ROLES) {
    assert.equal(isValidRole(role), true);
    assert.equal(resolveDashboardLabel(role), expectedLabel);
    assert.equal(resolveHomeRoute({ role, accStatus: "Active" }), expectedPath);
  }

  for (const invalidRole of [null, undefined, "", "Applicant", "Guest", "SuperAdmin", 42]) {
    assert.equal(isValidRole(invalidRole), false);
    assert.equal(resolveDashboardLabel(invalidRole), "Sign in");
    assert.equal(resolveHomeRoute({ role: invalidRole, accStatus: "Active" }), "/");
  }

  // Non-Active accounts never resolve to an operational dashboard.
  assert.equal(resolveHomeRoute({ role: "Client", accStatus: "Pending" }), "/");
  assert.equal(resolveHomeRoute({ role: "Administrator", accStatus: "Inactive" }), "/");
});

test("API mode route access enforces loading, session expiry, unauthenticated blocking and strict 403 isolation", () => {
  assert.equal(
    resolveRouteAccess({ mode: "api", status: "loading", expectedRole: "Client" }),
    "loading",
  );
  assert.equal(
    resolveRouteAccess({ mode: "api", status: "unauthenticated", sessionExpired: true, expectedRole: "Client" }),
    "session-expired",
  );
  // A session check that could not reach the server is not a sign-out.
  assert.equal(
    resolveRouteAccess({ mode: "api", status: "unreachable", expectedRole: "Client" }),
    "session-unreachable",
  );
  assert.equal(
    resolveRouteAccess({
      mode: "api",
      status: "unauthenticated",
      user: null,
      expectedRole: "Administrator",
      allowDevUnauthenticated: true,
    }),
    "sign-in-required",
  );

  // Every valid Active role can access ONLY its own portal and gets 403 Forbidden on the other 4.
  for (const [userRole] of VALID_ROLES) {
    const user = { userId: 1, role: userRole, accStatus: "Active" };
    for (const [expectedRole] of VALID_ROLES) {
      const decision = resolveRouteAccess({
        mode: "api",
        status: "authenticated",
        user,
        expectedRole,
      });
      assert.equal(decision, userRole === expectedRole ? "allow" : "forbidden");
    }
  }
});

test("Pending, Inactive and unknown/corrupt roles fail closed in both API and dev-preview modes", () => {
  for (const mode of ["api", "dev-preview"]) {
    assert.equal(
      resolveRouteAccess({
        mode,
        status: "authenticated",
        user: { role: "Client", accStatus: "Pending" },
        expectedRole: "Client",
        allowDevUnauthenticated: true,
      }),
      "pending-account",
    );
    assert.equal(
      resolveRouteAccess({
        mode,
        status: "authenticated",
        user: { role: "Supplier", accStatus: "Inactive" },
        expectedRole: "Supplier",
        allowDevUnauthenticated: true,
      }),
      "inactive-account",
    );
    assert.equal(
      resolveRouteAccess({
        mode,
        status: "authenticated",
        user: { role: "Applicant", accStatus: "Active" },
        expectedRole: "Client",
        allowDevUnauthenticated: true,
      }),
      "unknown-role",
    );
    assert.equal(
      resolveRouteAccess({
        mode,
        status: "authenticated",
        user: { role: "", accStatus: "Active" },
        expectedRole: "Client",
        allowDevUnauthenticated: true,
      }),
      "unknown-role",
    );
  }
});

test("Dev-preview mode enforces 403 cross-role isolation when signed in and honors allowDevUnauthenticated when signed out", () => {
  assert.equal(
    resolveRouteAccess({
      mode: "dev-preview",
      status: "unauthenticated",
      user: null,
      expectedRole: "Worker",
      allowDevUnauthenticated: false,
    }),
    "sign-in-required",
  );
  assert.equal(
    resolveRouteAccess({
      mode: "dev-preview",
      status: "unauthenticated",
      user: null,
      expectedRole: "Worker",
      allowDevUnauthenticated: true,
    }),
    "allow",
  );
  assert.equal(
    resolveRouteAccess({
      mode: "dev-preview",
      status: "authenticated",
      user: { role: "Worker", accStatus: "Active" },
      expectedRole: "Administrator",
      allowDevUnauthenticated: true,
    }),
    "forbidden",
  );
});

test("Redirect sanitization prevents open redirects, auth loops and wrong-role landings while preserving valid deep links", () => {
  const unsafePaths = [
    "",
    "/",
    "https://evil.example/admin",
    "//evil.example/admin",
    "/\\evil.example/admin",
    "javascript:alert(1)",
    "/auth/sign-in",
    "/auth/sign-up",
    "/auth/forgot-password",
    "/auth/reset-password?token=abc",
    "/forbidden",
    "/account/pending",
    "/account/inactive",
    "/unknown-page",
    "/admin\r\nSet-Cookie: x=1",
  ];
  for (const path of unsafePaths) {
    assert.equal(isSafeInternalPath(path), false, `Expected unsafe path to be rejected: ${path}`);
    assert.equal(sanitizeReturnTo(path), null);
  }

  assert.equal(isSafeInternalPath("/client/projects"), true);
  assert.equal(isSafeInternalPath("/admin/work-requests?tab=pending"), true);
  assert.equal(buildSignInRedirectUrl("/client/projects", "?view=active"), "/?redirect=%2Fclient%2Fprojects%3Fview%3Dactive");
  assert.equal(buildSignInRedirectUrl("/auth/sign-in", ""), "/");
  assert.equal(buildSignInRedirectUrl("/unknown", ""), "/");

  // Post sign-in target honors deep links only when they belong to the authenticated user's role.
  const clientUser = { role: "Client", accStatus: "Active" };
  assert.equal(resolvePostSignInTarget(clientUser, "/client/projects"), "/client/projects");
  assert.equal(resolvePostSignInTarget(clientUser, "/admin/users"), "/client");
  assert.equal(resolvePostSignInTarget(clientUser, "//evil.example/client"), "/client");

  assert.equal(resolvePostSignInTarget({ role: "Client", accStatus: "Pending" }, "/client"), "/account/pending");
  assert.equal(resolvePostSignInTarget({ role: "Client", accStatus: "Inactive" }, "/client"), "/account/inactive");
  assert.equal(resolvePostSignInTarget({ role: "UnknownRole", accStatus: "Active" }, "/client"), null);
});
