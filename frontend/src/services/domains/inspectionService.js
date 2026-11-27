// This service manages SiteInspection and WorkRequestSiteInspection records with non-null Project IDs.
import { validateSiteInspectionInput } from "../schema/waslaSchema.js";
import { mapSiteInspectionDto } from "../api/mappers.js";
import { normalizePage, runDomainOperation } from "./serviceRuntime.js";

export async function listInspections({ projectId, workRequestId, condEngineerId, status, page = 1, pageSize = 20, ...options } = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => {
      const payload = await http.request("/api/v1/inspections", {
        method: "GET",
        query: { projectId, workRequestId, condEngineerId, status, page, pageSize },
        signal: options.signal,
      });
      return normalizePage(payload, (dto) => mapSiteInspectionDto(dto));
    },
    devCall: (store) => {
      const snap = store.snapshot();
      const items = snap.siteInspections
        .map((si) => mapSiteInspectionDto(si, snap.workRequestSiteInspections))
        .filter((si) =>
          (!projectId || si.projectId === projectId) &&
          (!condEngineerId || si.condEngineerId === condEngineerId) &&
          (!status || si.status === status) &&
          (!workRequestId || si.workRequestIds.includes(workRequestId)),
        );
      return { items, total: items.length, page, pageSize };
    },
  });
}

export async function createInspection(input, options = {}) {
  const clean = validateSiteInspectionInput(input);
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapSiteInspectionDto(await http.request("/api/v1/inspections", { method: "POST", body: clean, signal: options.signal })),
    devCall: (store) => {
      const snap = store.createSiteInspection(clean);
      return mapSiteInspectionDto(snap.siteInspections[0], snap.workRequestSiteInspections);
    },
  });
}

export async function updateInspection(siId, patch, options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapSiteInspectionDto(await http.request(`/api/v1/inspections/${siId}`, { method: "PATCH", body: patch, signal: options.signal })),
    devCall: (store) => {
      const snap = store.updateSiteInspection(siId, patch);
      return mapSiteInspectionDto(snap.siteInspections.find((s) => s.SI_ID === siId), snap.workRequestSiteInspections);
    },
  });
}
