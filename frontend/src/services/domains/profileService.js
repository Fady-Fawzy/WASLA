import { apiClient } from "../api/apiClient.js";
import { mapUserAccountDto } from "../api/mappers.js";
import { FIELD_LIMITS as limits, requireEmail, requireNonEmptyString, optionalString } from "../schema/waslaSchema.js";

const common = { name: limits.Uname, email: limits.Uemail, phone: limits.Uphone_number };
const byRole = {
  Administrator: {}, Client: { address: limits.Caddress },
  Supplier: { address: limits.Saddress, taxRegNo: limits.Stax_reg_no },
  Engineer: { specialization: limits.ENGspecialization, yearsOfExp: null },
  Worker: { skills: null },
};

export function profileChanges(role, input) {
  if (!Object.hasOwn(byRole, role)) throw Error("Unknown profile role.");
  const allowed = { ...common, ...byRole[role] };
  const changes = {};
  for (const [field, value] of Object.entries(input)) {
    if (field === "avatar") {
      if (value !== null && (typeof value !== "string" || value.length > 160000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(value))) {
        throw Error("Choose a valid profile photo.");
      }
      changes.avatar = value;
    } else if (!Object.hasOwn(allowed, field)) {
      throw Error("This account field is managed by WASLA.");
    } else if (field === "yearsOfExp") {
      if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(Number(value)) || Number(value) > 2147483647) throw Error("Enter whole years of experience.");
      changes[field] = Number(value);
    } else if (field === "email") {
      changes.email = requireEmail(value);
    } else if (field === "phone" || field === "skills") {
      changes[field] = optionalString(value, field, allowed[field] ?? Infinity);
    } else {
      changes[field] = requireNonEmptyString(value, field, allowed[field]);
    }
  }
  return changes;
}

export async function updateMyProfile(user, input, client = apiClient) {
  const body = profileChanges(user.role, input);
  // The server saves name, phone and (Clients) address only; email and the photo have no home there yet.
  for (const field of ["email", "avatar"]) {
    if (Object.hasOwn(body, field)) throw Error(field === "email" ? "Your email address cannot be changed here." : "Profile photos are not saved by the server yet.");
  }
  const dto = await client.request("/api/v1/auth/me/profile", { method: "PATCH", body });
  const updated = mapUserAccountDto(dto);
  if (!updated.userId || updated.userId !== user.userId || updated.role !== user.role) {
    throw Error("The server did not confirm the updated profile.");
  }
  return updated;
}
