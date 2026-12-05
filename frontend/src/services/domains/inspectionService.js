// This service manages SiteInspection and WorkRequestSiteInspection records. A Client-booked inspection has
// no project, engineer or cost until an administrator confirms it, so those fields can be null.
import { validateInspectionBooking, validateInspectionConfirmation, validateInspectionReschedule, validateSiteInspectionInput } from "../schema/waslaSchema.js";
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

/**
 * A Client books an inspection for one of their own work requests. `date` is the preferred visit time
 * (an ISO date-time in the future). The preview workspace does this in its own client state.
 */
export async function bookInspection(input, options = {}) {
  const clean = validateInspectionBooking(input);
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapSiteInspectionDto(await http.request("/api/v1/inspections/bookings", { method: "POST", body: clean, signal: options.signal })),
    devCall: () => {
      throw Error("Booking an inspection in preview mode is handled by the Client preview workspace.");
    },
  });
}

/** A Client moves the date of a Requested or Scheduled inspection linked to their work request. */
export async function rescheduleInspection(siId, input, options = {}) {
  const clean = validateInspectionReschedule(input);
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapSiteInspectionDto(await http.request(`/api/v1/inspections/${siId}/reschedule`, { method: "PATCH", body: clean, signal: options.signal })),
    devCall: () => {
      throw Error("Rescheduling an inspection in preview mode is handled by the Client preview workspace.");
    },
  });
}

/**
 * An Administrator (General or Super) confirms a Client's Requested booking: an Active engineer, the
 * assignment date, the estimated cost and optionally a project. It becomes Scheduled.
 */
export async function confirmInspection(siId, input, options = {}) {
  const id = Number(siId);
  if (!Number.isInteger(id) || id <= 0) throw Error("Choose the inspection to confirm.");
  const clean = validateInspectionConfirmation(input);
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapSiteInspectionDto(await http.request(`/api/v1/inspections/${id}/confirm`, { method: "PATCH", body: clean, signal: options.signal })),
    devCall: () => {
      throw Error("Confirming a booking is available only when the page is connected to the server.");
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
