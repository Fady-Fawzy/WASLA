// This centralized HTTP client calls the WASLA Web API and surfaces honest errors.
import { API_BASE_URL } from "../demoConfig.js";

const SENSITIVE_KEYS = new Set(["password", "upassword", "currentpassword", "newpassword", "confirmpassword", "token"]);
const sessionExpiredListeners = new Set();

export class ApiError extends Error {
  constructor(message, { status = 0, title = "Request failed", detail = "", fieldErrors = {}, traceId = null, code = "API_ERROR", accountStatus = null } = {}) {
    super(message || detail || title);
    this.name = "ApiError";
    this.status = status;
    this.title = title;
    this.detail = detail;
    this.fieldErrors = fieldErrors;
    this.traceId = traceId;
    this.code = code;
    if (accountStatus) this.accountStatus = accountStatus;
  }
}

export class SessionExpiredError extends ApiError {
  constructor(message = "Your session has expired. Sign in again with an Active account.", meta = {}) {
    super(message, { ...meta, status: 401, code: "SESSION_EXPIRED" });
    this.name = "SessionExpiredError";
  }
}

export class PendingBackendError extends ApiError {
  constructor(message = "This service is currently unavailable. Please try again later.", meta = {}) {
    super(message, { ...meta, code: "PENDING_BACKEND" });
    this.name = "PendingBackendError";
    this.isPendingBackend = true;
  }
}

export function redactSensitivePayload(value) {
  if (Array.isArray(value)) return value.map(redactSensitivePayload);
  if (!value || typeof value !== "object") return value;
  const output = {};
  for (const [key, item] of Object.entries(value)) {
    output[key] = SENSITIVE_KEYS.has(key.toLowerCase()) ? "[REDACTED]" : redactSensitivePayload(item);
  }
  return output;
}

export function onSessionExpired(listener) {
  if (typeof listener !== "function") return () => {};
  sessionExpiredListeners.add(listener);
  return () => sessionExpiredListeners.delete(listener);
}

function buildUrl(baseUrl, path, query) {
  const cleanBase = String(baseUrl || "").replace(/\/+$/, "");
  const cleanPath = String(path || "").startsWith("/") ? path : `/${path || ""}`;
  const params = new URLSearchParams();
  if (query && typeof query === "object") {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== "") {
        params.append(key, String(value));
      }
    }
  }
  const suffix = params.toString();
  return `${cleanBase}${cleanPath}${suffix ? `?${suffix}` : ""}`;
}

async function parseJsonSafe(response) {
  const type = response?.headers?.get?.("content-type") ?? "";
  if (!type.toLowerCase().includes("json")) {
    return { isJson: false, data: null };
  }
  try {
    return { isJson: true, data: await response.json() };
  } catch {
    return { isJson: false, data: null };
  }
}

/** "approvedBudget" → "Approved budget"; "items.1.quantity" → "Quantity". */
function fieldLabel(key) {
  const last = String(key).split(".").filter((part) => part && !/^\d+$/.test(part)).pop() ?? String(key);
  const words = last.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim().toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : "";
}

/**
 * What the server said about each field, as one sentence a form can show: the problem's `detail` on a
 * 422 is only "One or more validation errors occurred.", which does not tell the user what to fix.
 * A message that does not already name its field is prefixed with it ("Quantity: Must be more than 0.").
 */
export function fieldErrorSummary(fieldErrors) {
  if (!fieldErrors || typeof fieldErrors !== "object") return "";
  const parts = [];
  for (const [key, value] of Object.entries(fieldErrors)) {
    const message = (Array.isArray(value) ? value : [value]).find((m) => typeof m === "string" && m.trim());
    if (!message) continue;
    // The server files errors about the whole body (or query, params) under "_root" or that name.
    const label = ["_root", "body", "query", "params", ""].includes(key) ? "" : fieldLabel(key);
    const named = !label || message.toLowerCase().includes(label.toLowerCase());
    parts.push(named ? message.trim() : `${label}: ${message.trim()}`);
  }
  return [...new Set(parts)].join(" ");
}

function toProblemMeta(status, problem) {
  const errors = problem && typeof problem.errors === "object" && !Array.isArray(problem.errors) ? problem.errors : {};
  const title = typeof problem?.title === "string" && problem.title ? problem.title : `HTTP ${status}`;
  const detail = typeof problem?.detail === "string" ? problem.detail : "";
  const traceId = typeof problem?.traceId === "string" ? problem.traceId : null;
  const code = typeof problem?.code === "string" && problem.code ? problem.code : "API_ERROR";
  const rawAccStatus = problem?.accStatus ?? problem?.accountStatus ?? null;
  const accountStatus = rawAccStatus === "Pending" || rawAccStatus === "Inactive" ? rawAccStatus : null;
  return { status, title, detail, fieldErrors: errors, traceId, code, accountStatus };
}

export function createApiClient({ baseUrl = API_BASE_URL, fetchImpl = globalThis.fetch, onUnauthorized } = {}) {
  async function request(path, { method = "GET", query, body, headers, signal, credentials = "include" } = {}) {
    if (typeof fetchImpl !== "function") {
      throw new PendingBackendError("Unable to connect from this browser environment.", { status: 0, title: "Service unavailable" });
    }
    const url = buildUrl(baseUrl, path, query);
    const requestHeaders = { Accept: "application/json, application/problem+json", ...headers };
    const init = { method, credentials, headers: requestHeaders, signal };
    if (body !== undefined) {
      requestHeaders["Content-Type"] = requestHeaders["Content-Type"] ?? "application/json";
      init.body = typeof body === "string" ? body : JSON.stringify(body);
    }

    let response;
    try {
      response = await fetchImpl(url, init);
    } catch (error) {
      if (error?.name === "AbortError" || signal?.aborted) throw error;
      throw new PendingBackendError(
        "Unable to reach the WASLA service right now. Please try again later.",
        { status: 0, title: "Service unavailable" },
      );
    }

    const { isJson, data } = await parseJsonSafe(response);

    if (response.status === 401) {
      const error = new SessionExpiredError(data?.detail || undefined, toProblemMeta(401, data));
      onUnauthorized?.(error);
      for (const listener of sessionExpiredListeners) listener(error);
      throw error;
    }

    if (response.status === 501 || (response.status === 404 && !isJson)) {
      throw new PendingBackendError(
        "This feature is not available on the server yet.",
        { status: response.status, title: "Service unavailable" },
      );
    }

    if (!response.ok) {
      const meta = toProblemMeta(response.status, isJson ? data : null);
      throw new ApiError(fieldErrorSummary(meta.fieldErrors) || meta.detail || meta.title, meta);
    }

    if (response.status === 204) return null;
    if (isJson) return data;
    return await response.text();
  }

  async function checkHealth({ signal } = {}) {
    if (typeof fetchImpl !== "function") {
      throw new PendingBackendError("HTTP client unavailable.");
    }
    const url = buildUrl(baseUrl, "/health");
    const response = await fetchImpl(url, { method: "GET", signal });
    const text = await response.text();
    return { ok: response.ok, status: response.status, text };
  }

  return { request, checkHealth };
}

export const apiClient = createApiClient();
export default apiClient;
