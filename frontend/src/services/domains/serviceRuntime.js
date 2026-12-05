// This shared runtime helper routes domain calls strictly between API mode and dev-only preview.
import { isDevPreviewEnabled, resolveRuntimeDataMode } from "../demoConfig.js";
import { apiClient, PendingBackendError } from "../api/apiClient.js";
import { mapUserAccountDto } from "../api/mappers.js";
import { createSchemaDemoStore } from "../demo/schemaDemoStore.js";

let devStoreSingleton = null;

export function getDevPreviewStore({ environment, mode, customStore } = {}) {
  const effectiveMode = mode ?? resolveRuntimeDataMode(globalThis?.location?.search ?? "", environment);
  if (effectiveMode !== "dev-preview" || !isDevPreviewEnabled(environment)) {
    throw new PendingBackendError("Preview data store cannot be accessed in API or production mode.");
  }
  if (customStore) return customStore;
  if (!devStoreSingleton) {
    devStoreSingleton = createSchemaDemoStore({ environment });
  }
  return devStoreSingleton;
}

export function resetDevPreviewStore() {
  devStoreSingleton = null;
}

export async function runDomainOperation({ mode, environment, client = apiClient, customStore, apiCall, devCall }) {
  const effectiveMode = mode ?? resolveRuntimeDataMode(globalThis?.location?.search ?? "", environment);
  if (effectiveMode !== "dev-preview") {
    // Production and forced-API mode never touch local demo fixtures or fake persistence.
    return await apiCall(client);
  }
  const store = getDevPreviewStore({ environment, mode: effectiveMode, customStore });
  return devCall(store);
}

export function buildDirectoryMap(snapshot) {
  const map = new Map();
  const subtypeLookup = new Map();
  for (const row of snapshot.administrators ?? []) subtypeLookup.set(row.User_ID, { administrator: row });
  for (const row of snapshot.engineers ?? []) subtypeLookup.set(row.User_ID, { engineer: row });
  for (const row of snapshot.clients ?? []) subtypeLookup.set(row.User_ID, { client: row });
  for (const row of snapshot.suppliers ?? []) subtypeLookup.set(row.User_ID, { supplier: row });
  for (const row of snapshot.workers ?? []) subtypeLookup.set(row.User_ID, { worker: row });

  for (const account of snapshot.userAccounts ?? []) {
    const mapped = mapUserAccountDto({ ...account, ...(subtypeLookup.get(account.User_ID) ?? {}) });
    map.set(mapped.userId, mapped);
  }
  return map;
}

/**
 * Loads every page of a list: `loadPage(page, pageSize)` returns a normalized page, and pages are
 * requested in turn (100 at a time, the API maximum) until all `total` items are in or a page
 * comes back empty. Use it where a screen must show the complete history, not the first page.
 */
export async function fetchAllPages(loadPage, pageSize = 100) {
  const items = [];
  for (let page = 1; ; page += 1) {
    const result = await loadPage(page, pageSize);
    items.push(...result.items);
    if (!result.items.length || items.length >= result.total) return { items, total: items.length, page: 1, pageSize };
  }
}

export function normalizePage(payload, mapItem) {
  if (Array.isArray(payload)) {
    return { items: payload.map(mapItem), total: payload.length, page: 1, pageSize: payload.length || 20 };
  }
  const rawItems = Array.isArray(payload?.items) ? payload.items : [];
  return {
    items: rawItems.map(mapItem),
    total: Number(payload?.total ?? rawItems.length),
    page: Number(payload?.page ?? 1),
    pageSize: Number(payload?.pageSize ?? (rawItems.length || 20)),
  };
}
