// This public configuration separates API runtime mode from development-only demo previews.
const env = import.meta.env ?? {};

function cleanBaseUrl(value) {
  const raw = typeof value === "string" && value.trim() ? value.trim() : "http://localhost:5080";
  return raw.replace(/\/+$/, "");
}

export const API_BASE_URL = cleanBaseUrl(env.VITE_API_BASE_URL);

export function engineerDemoEnabled(environment = {}) {
  return environment.DEV === true && environment.PROD !== true &&
    environment.VITE_DEMO_ENGINEER_SWITCHER !== "false";
}

// No real Worker identity exists yet. Production always fails closed, even with a public flag.
export function workerDemoEnabled(environment = {}) {
  return environment.DEV === true && environment.PROD !== true &&
    environment.VITE_DEMO_WORKER_SWITCHER !== "false";
}

export function supplierDemoEnabled(environment = {}) {
  return environment.DEV === true && environment.PROD !== true &&
    environment.VITE_DEMO_SUPPLIER_SWITCHER !== "false";
}

export function isDevPreviewEnabled(environment = env) {
  return environment?.DEV === true && environment?.PROD !== true &&
    environment?.VITE_DISABLE_SCHEMA_PREVIEW !== "true";
}

export function resolveRuntimeDataMode(search = "", environment = env) {
  if (!isDevPreviewEnabled(environment) || environment?.VITE_FORCE_API_MODE === "true") {
    return "api";
  }
  const params = new URLSearchParams(typeof search === "string" ? search : "");
  if (params.get("mode") === "api") {
    return "api";
  }
  return "dev-preview";
}

export const ENABLE_DEMO_ENGINEER_SWITCHER = engineerDemoEnabled(env);
export const ENABLE_DEMO_WORKER_SWITCHER = workerDemoEnabled(env);
export const ENABLE_DEMO_SUPPLIER_SWITCHER = supplierDemoEnabled(env);
