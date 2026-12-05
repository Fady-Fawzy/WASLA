// This service manages UserAccount listings and Active/Inactive/Pending lifecycle transitions.
import { assertAccountStatus, validateStaffInput } from "../schema/waslaSchema.js";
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

/** Changes an account's status. `options.salary` sets a Worker's or Engineer's salary on activation. */
export async function updateAccountStatus(userId, status, options = {}) {
  assertAccountStatus(status);
  const { salary } = options;
  if (salary !== undefined && (status !== "Active" || !(Number(salary) >= 0))) {
    throw Error("Set a salary of 0 or more, and only when activating.");
  }
  return runDomainOperation({
    ...options,
    apiCall: async (http) => {
      const dto = await http.request(`/api/v1/accounts/${userId}/status`, {
        method: "PATCH",
        body: salary === undefined ? { status } : { status, salary: Number(salary) },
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

/** ADM-018: creates an Active Administrator account. Server only. */
export async function createStaffAccount(input, options = {}) {
  const body = validateStaffInput(input);
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapUserAccountDto(await http.request("/api/v1/accounts/staff", { method: "POST", body, signal: options.signal })),
    devCall: () => {
      throw Error("Administrator accounts can be created only when connected to the WASLA server.");
    },
  });
}

/** Rejects a job applicant by deleting their Pending Worker or Engineer account. */
export async function deleteApplicant(userId, options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: (http) => http.request(`/api/v1/accounts/${userId}`, { method: "DELETE", signal: options.signal }),
    devCall: (store) => {
      store.deleteApplicant(userId);
      return null;
    },
  });
}
