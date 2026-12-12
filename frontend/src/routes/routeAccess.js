// This pure module centralizes WASLA route-access decisions, role routing and safe redirect handling.
import { ROLE_ROUTES, ROLE_SUBTYPES } from "../services/schema/waslaSchema.js";

export const ROLE_DASHBOARD_LABELS = Object.freeze({
  Administrator: "Admin Dashboard",
  Engineer: "Engineer Dashboard",
  Client: "Client Dashboard",
  Supplier: "Supplier Dashboard",
  Worker: "Worker Dashboard",
});

const NON_RETURNABLE_PREFIXES = ["/auth", "/forbidden", "/account"];

export function isValidRole(role) {
  return typeof role === "string" && ROLE_SUBTYPES.includes(role) && Boolean(ROLE_ROUTES[role]);
}

export function resolveHomeRoute(user) {
  if (!user || user.accStatus !== "Active" || !isValidRole(user.role)) {
    return "/";
  }
  return ROLE_ROUTES[user.role];
}

export function resolveDashboardLabel(role) {
  return isValidRole(role) ? ROLE_DASHBOARD_LABELS[role] : "Sign in";
}

export function isSafeInternalPath(rawPath) {
  if (typeof rawPath !== "string") return false;
  const trimmed = rawPath.trim();
  if (!trimmed || !trimmed.startsWith("/") || trimmed.startsWith("//")) return false;
  if (/[\r\n\t\\]/.test(trimmed)) return false;
  const pathname = trimmed.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  if (pathname === "/") return false;
  if (NON_RETURNABLE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix + "/"))) {
    return false;
  }
  return Object.values(ROLE_ROUTES).some((base) => pathname === base || pathname.startsWith(base + "/"));
}

export function sanitizeReturnTo(rawPath, allowedRole = null) {
  if (!isSafeInternalPath(rawPath)) return null;
  const trimmed = rawPath.trim();
  if (!allowedRole) return trimmed;
  if (!isValidRole(allowedRole)) return null;
  const base = ROLE_ROUTES[allowedRole];
  const pathname = trimmed.split(/[?#]/)[0].replace(/\/+$/, "");
  if (pathname === base || pathname.startsWith(base + "/")) {
    return trimmed;
  }
  return null;
}

export function buildSignInRedirectUrl(pathname, search = "") {
  const cleanSearch = typeof search === "string" && search.startsWith("?") ? search : "";
  const candidate = `${pathname || ""}${cleanSearch}`;
  const safe = sanitizeReturnTo(candidate);
  if (!safe) return "/";
  return `/?redirect=${encodeURIComponent(safe)}`;
}

export function resolvePostSignInTarget(user, rawReturnTo = null) {
  if (!user) return "/";
  if (user.accStatus === "Pending") return "/account/pending";
  if (user.accStatus === "Inactive") return "/account/inactive";
  if (user.accStatus !== "Active") return "/";
  if (!isValidRole(user.role)) return null;
  return sanitizeReturnTo(rawReturnTo, user.role) ?? ROLE_ROUTES[user.role];
}

export function resolveRouteAccess({
  mode = "api",
  status = "unauthenticated",
  user = null,
  expectedRole = null,
  sessionExpired = false,
  allowDevUnauthenticated = false,
} = {}) {
  if (mode === "api" && status === "loading") {
    return "loading";
  }
  // The session could not be checked (server or network down): not the same as being signed out.
  if (mode === "api" && status === "unreachable") {
    return "session-unreachable";
  }

  if (user) {
    if (user.accStatus === "Pending") return "pending-account";
    if (user.accStatus === "Inactive") return "inactive-account";
    if (user.accStatus !== "Active") return "sign-in-required";
    if (!isValidRole(user.role)) return "unknown-role";
    if (expectedRole && user.role !== expectedRole) return "forbidden";
  }

  if (mode === "api") {
    if (sessionExpired) return "session-expired";
    if (status !== "authenticated" || !user) return "sign-in-required";
    return "allow";
  }

  // Local development preview mode: signed-in users are strictly role-isolated above;
  // unauthenticated preview entry is allowed only when explicitly permitted for that workspace.
  if (!user && !allowDevUnauthenticated) {
    return "sign-in-required";
  }
  return "allow";
}
