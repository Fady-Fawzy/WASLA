import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/config/database.js";
import { ORIGIN, openTestDatabase, resetDatabase, signIn, testDatabaseUrl, type TestApp } from "./admin-fixtures.js";

/**
 * ADM-018: administrators add Administrator accounts only, Active from the start. Engineers and
 * workers join through the job application sign-up instead.
 */
describe.skipIf(!testDatabaseUrl)("Phase 9 staff accounts (PostgreSQL integration)", () => {
  let db: Database;
  let app: TestApp;

  beforeAll(() => {
    db = openTestDatabase();
  });

  afterAll(async () => {
    await db?.$client.end();
  });

  beforeEach(async () => {
    ({ app } = await resetDatabase(db));
  });

  const password = "Initial12345";
  const post = async (email: string, body: object) => (await signIn(app, email)).post("/api/v1/accounts/staff").set("Origin", ORIGIN).send(body);

  it("adds an Active administrator who can sign in", async () => {
    const admin = await post("admin@wasla.test", {
      role: "Administrator",
      name: "Omar Said",
      email: "Omar@Wasla.test",
      password,
      administrator: { title: "Material Admin", department: "Procurement", salary: 8000 },
    });
    expect(admin.status).toBe(201);
    expect(admin.body).toMatchObject({ role: "Administrator", accStatus: "Active", email: "omar@wasla.test", administrator: { title: "Material Admin", department: "Procurement" } });
    expect((await (await signInWith("omar@wasla.test")).get("/api/v1/auth/me")).status).toBe(200);
  });

  it("refuses engineer and worker accounts, and writes nothing", async () => {
    const engineer = await post("admin@wasla.test", {
      role: "Engineer",
      name: "Laila Fouad",
      email: "laila@wasla.test",
      password,
      engineer: { specialization: "Structural", yearsOfExp: 6, salary: 9000 },
    });
    expect(engineer.status).toBe(422);
    const worker = await post("admin@wasla.test", { role: "Worker", name: "Karim", email: "karim@wasla.test", password, worker: { salary: 1 } });
    expect(worker.status).toBe(422);
    const accounts = (await (await signIn(app, "admin@wasla.test")).get("/api/v1/accounts?q=wasla.test&pageSize=100")).body.items;
    expect(accounts.map((a: { email: string }) => a.email)).not.toEqual(expect.arrayContaining(["laila@wasla.test"]));
    expect(accounts.map((a: { email: string }) => a.email)).not.toEqual(expect.arrayContaining(["karim@wasla.test"]));
  });

  it("refuses a taken email, a weak password and missing administrator details", async () => {
    const administrator = { title: "General Admin", department: "Projects", salary: 1 };
    const taken = await post("admin@wasla.test", { role: "Administrator", name: "Dup", email: "eng@wasla.test", password, administrator });
    expect(taken.status).toBe(409);
    expect(taken.body.code).toBe("EMAIL_TAKEN");
    expect((await post("admin@wasla.test", { role: "Administrator", name: "A", email: "a@wasla.test", password: "short", administrator })).status).toBe(422);
    expect((await post("admin@wasla.test", { role: "Administrator", name: "A", email: "a@wasla.test", password })).status).toBe(422);
    expect((await post("admin@wasla.test", { role: "Client", name: "C", email: "c@wasla.test", password, client: { address: "A" } })).status).toBe(422);
  });

  it("only administrators may add staff", async () => {
    const body = { role: "Administrator", name: "A", email: "a@wasla.test", password, administrator: { title: "General Admin", department: "D", salary: 1 } };
    expect((await post("eng@wasla.test", body)).status).toBe(403);
    expect((await post("client@wasla.test", body)).status).toBe(403);
  });

  async function signInWith(email: string) {
    const agent = request.agent(app);
    const res = await agent.post("/api/v1/auth/sign-in").set("Origin", ORIGIN).send({ email, password });
    expect(res.status).toBe(200);
    return agent;
  }
});
