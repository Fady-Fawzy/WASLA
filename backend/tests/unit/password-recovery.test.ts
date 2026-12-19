import { describe, expect, it } from "vitest";
import { changePasswordBody } from "../../src/modules/auth/auth.schemas.js";

describe("changePasswordBody schema", () => {
  it("accepts valid current and new passwords", () => {
    expect(changePasswordBody.safeParse({ currentPassword: "OldPassword1", newPassword: "NewPassword2" }).success).toBe(true);
  });

  it("rejects empty current password, identical passwords, and weak new passwords", () => {
    expect(changePasswordBody.safeParse({ currentPassword: "", newPassword: "NewPassword2" }).success).toBe(false);
    expect(changePasswordBody.safeParse({ currentPassword: "SamePassword1", newPassword: "SamePassword1" }).success).toBe(false);
    expect(changePasswordBody.safeParse({ currentPassword: "OldPassword1", newPassword: "short" }).success).toBe(false);
    expect(changePasswordBody.safeParse({ currentPassword: "OldPassword1", newPassword: "alllettersonly" }).success).toBe(false);
  });
});
