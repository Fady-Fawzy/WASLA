import { sql } from "drizzle-orm";
import pino from "pino";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { createDatabase, type Database } from "../../src/config/database.js";
import { parseEnv } from "../../src/config/env.js";
import { hashPassword } from "../../src/modules/auth/password.js";
import { SignInLimiter } from "../../src/modules/auth/rate-limit.js";
import { createAccount, updateOwnPassword } from "../../src/modules/users/account-repository.js";

const testDatabaseUrl = process.env.TEST_DATABASE_URL?.trim();
const ORIGIN = "http://localhost:5173";
const PASSWORD = "Password1234";

describe.skipIf(!testDatabaseUrl)("auth & authorization (PostgreSQL integration)", () => {
  let db: Database;
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    // Safety: this suite deletes rows; never let it touch anything but a *test* database.
    if (!new URL(testDatabaseUrl!).pathname.includes("test")) {
      throw new Error("TEST_DATABASE_URL must point at a database whose name contains 'test'.");
    }
    db = createDatabase(testDatabaseUrl!);
  });

  afterAll(async () => {
    await db?.$client.end();
  });

  beforeEach(async () => {
    await db.execute(sql`TRUNCATE auth."Session", dbo."Administrator", dbo."Engineer", dbo."Client",
      dbo."Supplier", dbo."Worker", dbo."UserAccount" RESTART IDENTITY CASCADE`);
    // Fresh app per test so the (deliberately small) sign-in limiter never leaks lockouts between tests.
    const env = parseEnv({ NODE_ENV: "test", ALLOWED_ORIGINS: ORIGIN, SESSION_ABSOLUTE_SECONDS: "3600" });
    app = createApp({ env, logger: pino({ level: "silent" }), getDb: () => db, signInLimiter: new SignInLimiter(3) });
  });

  async function seedAdmin(email = "admin@wasla.test") {
    return createAccount(
      db,
      { name: "Root Admin", email, phone: null, passwordHash: await hashPassword(PASSWORD), status: "Active" },
      { role: "Administrator", title: "Super Admin", salary: 1000 },
    );
  }

  async function signedIn(email: string) {
    const agent = request.agent(app);
    const res = await agent.post("/api/v1/auth/sign-in").set("Origin", ORIGIN).send({ email, password: PASSWORD });
    expect(res.status).toBe(200);
    return agent;
  }

  it("registers a client as Pending and blocks sign-in until an admin activates it", async () => {
    const reg = await request(app)
      .post("/api/v1/auth/register/client")
      .set("Origin", ORIGIN)
      .send({ name: "Salma Tarek", email: "Salma@Example.com", password: PASSWORD, phone: "", address: "Heliopolis" });
    expect(reg.status).toBe(201);
    expect(reg.body).toEqual({ userId: 1, accStatus: "Pending", role: "Client" });

    const dup = await request(app)
      .post("/api/v1/auth/register/client")
      .set("Origin", ORIGIN)
      .send({ name: "Other", email: "salma@example.com", password: PASSWORD, address: "X" });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe("EMAIL_TAKEN");

    const pending = await request(app).post("/api/v1/auth/sign-in").set("Origin", ORIGIN).send({ email: "salma@example.com", password: PASSWORD });
    expect(pending.status).toBe(403);
    expect(pending.body).toMatchObject({ code: "ACCOUNT_PENDING", accStatus: "Pending" });
    expect(pending.headers["set-cookie"]).toBeUndefined();

    await seedAdmin();
    const admin = await signedIn("admin@wasla.test");
    const activate = await admin.patch("/api/v1/accounts/1/status").set("Origin", ORIGIN).send({ status: "Active" });
    expect(activate.status).toBe(200);
    expect(activate.body).toMatchObject({ userId: 1, accStatus: "Active", role: "Client", client: { address: "Heliopolis" } });

    const clientAgent = await signedIn("salma@example.com");
    const me = await clientAgent.get("/api/v1/auth/me");
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ email: "salma@example.com", role: "Client", accStatus: "Active" });
    expect(me.body).not.toHaveProperty("Upassword");
  });

  it("issues an HttpOnly cookie, restores the session, and signs out", async () => {
    await seedAdmin();
    const agent = request.agent(app);
    const res = await agent.post("/api/v1/auth/sign-in").set("Origin", ORIGIN).send({ email: "ADMIN@wasla.test", password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe("Administrator");
    expect(res.body.expiresAt).toEqual(expect.any(String));
    const cookie = String(res.headers["set-cookie"]);
    expect(cookie).toMatch(/wasla_session=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);

    expect((await agent.get("/api/v1/auth/me")).status).toBe(200);
    expect((await agent.post("/api/v1/auth/sign-out").set("Origin", ORIGIN)).status).toBe(204);
    const after = await agent.get("/api/v1/auth/me");
    expect(after.status).toBe(401);
    // A second sign-out is still a clean 204.
    expect((await agent.post("/api/v1/auth/sign-out").set("Origin", ORIGIN)).status).toBe(204);
  });

  it("rejects wrong passwords and unknown emails identically, then rate-limits", async () => {
    await seedAdmin();
    const wrong = await request(app).post("/api/v1/auth/sign-in").set("Origin", ORIGIN).send({ email: "admin@wasla.test", password: "nope" });
    const unknown = await request(app).post("/api/v1/auth/sign-in").set("Origin", ORIGIN).send({ email: "ghost@wasla.test", password: "nope" });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.detail).toBe(unknown.body.detail);

    for (let i = 0; i < 2; i++) {
      await request(app).post("/api/v1/auth/sign-in").set("Origin", ORIGIN).send({ email: "admin@wasla.test", password: "nope" });
    }
    const limited = await request(app).post("/api/v1/auth/sign-in").set("Origin", ORIGIN).send({ email: "admin@wasla.test", password: PASSWORD });
    expect(limited.status).toBe(429);
    expect(limited.body.code).toBe("TOO_MANY_ATTEMPTS");
  });

  it("enforces role-based access on admin endpoints", async () => {
    await seedAdmin();
    await request(app)
      .post("/api/v1/auth/register/supplier")
      .set("Origin", ORIGIN)
      .send({ name: "Delta Concrete", email: "sales@delta.test", password: PASSWORD, taxRegNo: "TAX-1", address: "Badr City" });
    const admin = await signedIn("admin@wasla.test");
    await admin.patch("/api/v1/accounts/2/status").set("Origin", ORIGIN).send({ status: "Active" });

    expect((await request(app).get("/api/v1/accounts")).status).toBe(401);

    const supplier = await signedIn("sales@delta.test");
    const forbidden = await supplier.get("/api/v1/accounts");
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.code).toBe("ROLE_FORBIDDEN");
    expect((await supplier.patch("/api/v1/accounts/1/status").set("Origin", ORIGIN).send({ status: "Inactive" })).status).toBe(403);

    const list = await admin.get("/api/v1/accounts").query({ role: "Supplier" });
    expect(list.status).toBe(200);
    expect(list.body).toMatchObject({ total: 1, page: 1, pageSize: 20 });
    expect(list.body.items[0]).toMatchObject({ role: "Supplier", supplier: { taxRegNo: "TAX-1", rating: null } });

    const self = await admin.patch("/api/v1/accounts/1/status").set("Origin", ORIGIN).send({ status: "Inactive" });
    expect(self.status).toBe(409);
  });

  it("lets admins create staff, and deactivation ends sessions and clears worker assignment", async () => {
    await seedAdmin();
    const admin = await signedIn("admin@wasla.test");

    const created = await admin
      .post("/api/v1/accounts/staff")
      .set("Origin", ORIGIN)
      .send({ role: "Administrator", name: "Mona", email: "mona@wasla.test", password: PASSWORD, administrator: { title: "General Admin", salary: 5000 } });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ role: "Administrator", accStatus: "Active" });

    // Engineers and workers are not created here; they apply through sign-up.
    const badStaff = await admin
      .post("/api/v1/accounts/staff")
      .set("Origin", ORIGIN)
      .send({ role: "Worker", name: "K", email: "k@wasla.test", password: PASSWORD, worker: { salary: 5000 } });
    expect(badStaff.status).toBe(422);

    const workerId = await createAccount(
      db,
      { name: "Karim", email: "karim@wasla.test", phone: null, passwordHash: await hashPassword(PASSWORD), status: "Active" },
      { role: "Worker", salary: 5000, skills: "Masonry", availability: true },
    );

    const workerAgent = await signedIn("karim@wasla.test");
    expect((await workerAgent.get("/api/v1/auth/me")).status).toBe(200);

    const deactivate = await admin.patch(`/api/v1/accounts/${workerId}/status`).set("Origin", ORIGIN).send({ status: "Inactive" });
    expect(deactivate.status).toBe(200);
    expect(deactivate.body.worker).toMatchObject({ availability: false, taskId: null, assignmentDate: null });

    expect((await workerAgent.get("/api/v1/auth/me")).status).toBe(401);
    const again = await request(app).post("/api/v1/auth/sign-in").set("Origin", ORIGIN).send({ email: "karim@wasla.test", password: PASSWORD });
    expect(again.status).toBe(403);
    expect(again.body).toMatchObject({ code: "ACCOUNT_INACTIVE", accStatus: "Inactive" });
  });

  it("blocks public registration of staff roles and unsupported fields", async () => {
    const res = await request(app)
      .post("/api/v1/auth/register/client")
      .set("Origin", ORIGIN)
      .send({ name: "X", email: "x@x.test", password: PASSWORD, address: "A", type: "Applicant" });
    expect(res.status).toBe(422);
    expect((await request(app).post("/api/v1/accounts/staff").set("Origin", ORIGIN).send({})).status).toBe(401);
  });

  it("rejects state-changing requests from untrusted origins or with non-JSON bodies", async () => {
    await seedAdmin();
    const evil = await request(app).post("/api/v1/auth/sign-in").set("Origin", "https://evil.example").send({ email: "admin@wasla.test", password: PASSWORD });
    expect(evil.status).toBe(403);
    expect(evil.body.code).toBe("ORIGIN_FORBIDDEN");

    const form = await request(app)
      .post("/api/v1/auth/sign-in")
      .set("Origin", ORIGIN)
      .type("form")
      .send("email=admin@wasla.test&password=" + PASSWORD);
    expect(form.status).toBe(403);
    expect(form.body.code).toBe("CONTENT_TYPE_FORBIDDEN");
  });

  // Every sign-in and password check here is a real scrypt hash, so this needs more than the default 5 s.
  it("changes the signed-in user's password, keeps this session and revokes the others", async () => {
    const NEXT = "NextPassword5678";
    expect((await request(app).patch("/api/v1/auth/me/password").set("Origin", ORIGIN).send({ currentPassword: PASSWORD, newPassword: NEXT })).status).toBe(401);

    await seedAdmin();
    await seedAdmin("other@wasla.test");
    const agent = await signedIn("admin@wasla.test");
    const otherDevice = await signedIn("admin@wasla.test");
    const otherUser = await signedIn("other@wasla.test");
    const change = (body: object) => agent.patch("/api/v1/auth/me/password").set("Origin", ORIGIN).send(body);

    // A wrong current password is a 422, not a 401, so the browser stays signed in.
    const wrong = await change({ currentPassword: "WrongPassword1", newPassword: NEXT });
    expect(wrong.status).toBe(422);
    expect(wrong.body).toMatchObject({ code: "INVALID_CURRENT_PASSWORD", errors: { currentPassword: ["Current password is incorrect."] } });
    expect((await change({ currentPassword: PASSWORD, newPassword: "short" })).status).toBe(422);
    expect((await change({ currentPassword: PASSWORD, newPassword: PASSWORD })).status).toBe(422);
    expect((await change({ currentPassword: PASSWORD, newPassword: NEXT, userId: 2 })).status).toBe(422);
    expect((await otherDevice.get("/api/v1/auth/me")).status).toBe(200);

    const changed = await change({ currentPassword: PASSWORD, newPassword: NEXT });
    expect(changed.status).toBe(200);
    expect(changed.body).toEqual({ updated: true });
    expect((await agent.get("/api/v1/auth/me")).status).toBe(200);
    expect((await otherDevice.get("/api/v1/auth/me")).status).toBe(401);
    expect((await otherUser.get("/api/v1/auth/me")).status).toBe(200);

    const signIn = (password: string) => request(app).post("/api/v1/auth/sign-in").set("Origin", ORIGIN).send({ email: "admin@wasla.test", password });
    expect((await signIn(PASSWORD)).status).toBe(401);
    expect((await signIn(NEXT)).status).toBe(200);
  }, 20_000);

  it("limits guesses at the current password without blocking sign-in", async () => {
    await seedAdmin();
    const agent = await signedIn("admin@wasla.test");
    const change = (currentPassword: string) =>
      agent.patch("/api/v1/auth/me/password").set("Origin", ORIGIN).send({ currentPassword, newPassword: "NextPassword5678" });
    for (let i = 0; i < 3; i++) expect((await change("WrongPassword1")).status).toBe(422);
    const limited = await change(PASSWORD);
    expect(limited.status).toBe(429);
    expect(limited.body.code).toBe("TOO_MANY_ATTEMPTS");
    await signedIn("admin@wasla.test");
  });

  it("does not overwrite a password that changed after the current one was verified", async () => {
    const userId = await seedAdmin();
    await expect(updateOwnPassword(db, userId, "stale-hash", "next-hash")).rejects.toMatchObject({ status: 409, code: "PASSWORD_CHANGED" });
    await signedIn("admin@wasla.test");
  });

  it("rejects a session whose password has changed", async () => {
    await seedAdmin();
    const agent = await signedIn("admin@wasla.test");
    await db.execute(sql`UPDATE dbo."UserAccount" SET "Upassword" = ${await hashPassword("Different12345")} WHERE "User_ID" = 1`);
    expect((await agent.get("/api/v1/auth/me")).status).toBe(401);
  });
});
