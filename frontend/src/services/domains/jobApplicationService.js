import { FIELD_LIMITS, requireEmail, requireNonEmptyString, optionalString } from "../schema/waslaSchema.js";
import { runDomainOperation } from "./serviceRuntime.js";

export async function submitJobApplication(input, options = {}) {
  if (!["Worker", "Engineer"].includes(input.position)) throw Error("Choose Worker or Engineer.");
  const years = input.experience;
  const experience = years == null || years === "" ? null : Number(years);
  if (experience !== null && (!Number.isInteger(experience) || experience < 0 || experience > 60)) {
    throw Error("Enter whole years of experience between 0 and 60.");
  }
  const application = {
    position: input.position,
    name: requireNonEmptyString(input.name, "Full name", FIELD_LIMITS.Uname),
    email: requireEmail(input.email),
    phone: optionalString(input.phone, "Phone number", FIELD_LIMITS.Uphone_number),
    skills: optionalString(input.skills, "Skills", 500),
    experience,
  };
  const receipt = await runDomainOperation({
    ...options,
    apiCall: (http) => http.request("/api/v1/job-applications", { method: "POST", body: application, signal: options.signal }),
    devCall: (store) => store.addJobApplication(application),
  });
  if (!receipt?.id) throw Error("The server did not confirm your application. Check with WASLA before submitting again.");
  return receipt;
}

export async function listJobApplications(options = {}) {
  const result = await runDomainOperation({
    ...options,
    apiCall: (http) => http.request("/api/v1/admin/job-applications", { method: "GET", signal: options.signal }),
    devCall: (store) => ({ items: store.listJobApplications() }),
  });
  if (!Array.isArray(result?.items)) throw Error("The applications list could not be loaded.");
  return result.items;
}
