// This service manages UserAccount Complaint submissions and status updates.
import { validateComplaintInput } from "../schema/waslaSchema.js";
import { mapComplaintDto } from "../api/mappers.js";
import { normalizePage, runDomainOperation } from "./serviceRuntime.js";

export async function listComplaints({ compUserId, status, page, pageSize, ...options } = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => normalizePage(await http.request("/api/v1/complaints", { method: "GET", query: { status, page, pageSize }, signal: options.signal }), mapComplaintDto),
    devCall: (store) => {
      const items = store.snapshot().complaints
        .filter((c) => (!compUserId || c.Comp_User_ID === compUserId) && (!status || c.COMstatus === status))
        .map(mapComplaintDto);
      return { items, total: items.length, page: 1, pageSize: items.length || 20 };
    },
  });
}

export async function createComplaint(input, options = {}) {
  const clean = validateComplaintInput(input);
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapComplaintDto(await http.request("/api/v1/complaints", { method: "POST", body: clean, signal: options.signal })),
    devCall: (store) => mapComplaintDto(store.createComplaint(clean).complaints[0]),
  });
}

export async function updateComplaintStatus(comId, status, options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapComplaintDto(await http.request(`/api/v1/complaints/${comId}/status`, { method: "PATCH", body: { status }, signal: options.signal })),
    devCall: (store) => mapComplaintDto(store.resolveComplaint(comId, status).complaints.find((c) => c.COM_ID === comId)),
  });
}
