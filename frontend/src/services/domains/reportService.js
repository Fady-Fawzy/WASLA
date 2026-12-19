// This service loads the management reports. The database calculates them over every record, so there is
// nothing to show in the local preview, which has no database.
import { PendingBackendError } from "../api/apiClient.js";
import { runDomainOperation } from "./serviceRuntime.js";

const noPreview = () => {
  throw new PendingBackendError("These reports are calculated from the live records. Sign in to the live workspace to see them.");
};

/** Count, minimum, average, maximum and total of each managerial report the administrator may see. */
export async function loadReportStatistics(options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => (await http.request("/api/v1/reports/statistics", { signal: options.signal })).items,
    devCall: noPreview,
  });
}

/** One detailed report: "projects", "engineers", "suppliers" or "materials". */
export async function loadDetailedReport(report, options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => (await http.request(`/api/v1/reports/details/${encodeURIComponent(report)}`, { signal: options.signal })).items,
    devCall: noPreview,
  });
}
