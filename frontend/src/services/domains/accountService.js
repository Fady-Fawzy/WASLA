// This service manages UserAccount listings and Active/Inactive/Pending lifecycle transitions.
import { assertAccountStatus } from "../schema/waslaSchema.js";
import { mapUserAccountDto } from "../api/mappers.js";
import { buildDirectoryMap, normalizePage, runDomainOperation } from "./serviceRuntime.js";

export async function listAccounts({ role, status, q, page = 1, pageSize = 20, ...options } = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => {
      const payload = await http.request("/api/v1/accounts", {
        method: "GET",
        query: { role, status, q, page, pageSize },
        signal: options.signal,
      });
      return normalizePage(payload, mapUserAccountDto);
    },
    devCall: (store) => {
      const directory = [...buildDirectoryMap(store.snapshot()).values()];
      const term = String(q ?? "").trim().toLowerCase();
      const filtered = directory.filter((acc) =>
        (!role || acc.role === role) &&
        (!status || acc.accStatus === status) &&
        (!term || acc.name.toLowerCase().includes(term) || acc.email.toLowerCase().includes(term)),
      );
      return { items: filtered, total: filtered.length, page, pageSize };
    },
  });
}

export async function updateAccountStatus(userId, status, options = {}) {
  assertAccountStatus(status);
  return runDomainOperation({
    ...options,
    apiCall: async (http) => {
      const dto = await http.request(`/api/v1/accounts/${userId}/status`, {
        method: "PATCH",
        body: { status },
        signal: options.signal,
      });
      return mapUserAccountDto(dto);
    },
    devCall: (store) => {
      const snap = store.setAccountStatus(userId, status);
      return buildDirectoryMap(snap).get(userId);
    },
  });
}
