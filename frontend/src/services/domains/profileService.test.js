import test from "node:test";
import assert from "node:assert/strict";
import { profileChanges, updateMyProfile } from "./profileService.js";

test("profile updates include only editable fields for the current role", () => {
  assert.deepEqual(profileChanges("Worker", { skills: "", phone: " 123 ", avatar: null }),
    { skills: null, phone: "123", avatar: null });
  assert.deepEqual(profileChanges("Engineer", { yearsOfExp: "0" }), { yearsOfExp: 0 });
  for (const key of ["role", "userId", "salary", "availability", "accStatus", "taxRegNo"]) {
    assert.throws(() => profileChanges("Worker", { [key]: "changed" }), /managed/);
  }
  assert.throws(() => profileChanges("Engineer", { yearsOfExp: -1 }), /years/);
  assert.throws(() => profileChanges("Client", { email: "invalid" }), /email/i);
  assert.throws(() => profileChanges("Client", { avatar: "file.png" }), /photo/);
});

test("saving uses the current account endpoint and requires its updated account DTO", async () => {
  const user = { userId: 5, role: "Client" };
  const update = (dto) => updateMyProfile(user, { address: " Cairo " }, { request: async (path, options) => {
    assert.equal(path, "/api/v1/auth/me/profile");
    assert.deepEqual(options, { method: "PATCH", body: { address: "Cairo" } });
    return dto;
  } });
  assert.equal((await update({ ...user, client: { address: "Cairo" } })).client.address, "Cairo");
  await assert.rejects(update({ ...user, userId: 6 }), /confirm/);
  await assert.rejects(update({ ...user, role: "Worker" }), /confirm/);
  await assert.rejects(update(null));
  await assert.rejects(updateMyProfile(user, { email: "new@example.com" }, { request: async () => assert.fail("must not call the server") }), /email/);
  await assert.rejects(updateMyProfile(user, { avatar: null }, { request: async () => assert.fail("must not call the server") }), /photo/);
});
