import { describe, expect, it } from "vitest";
import request from "supertest";
import { z } from "zod";
import { createApp, type CreateAppOptions } from "../../src/app.js";
import { parseEnv } from "../../src/config/env.js";
import { createLogger } from "../../src/config/logger.js";
import { validateRequest } from "../../src/middleware/validate.js";

function buildTestApp(configureRoutes?: CreateAppOptions["configureRoutes"]) {
  const env = parseEnv({
    NODE_ENV: "test",
    PORT: "5080",
    LOG_LEVEL: "silent",
    ALLOWED_ORIGINS: "http://localhost:5173",
  });
  return createApp({
    env,
    logger: createLogger("silent"),
    configureRoutes,
  });
}

describe("Backend foundation HTTP pipeline", () => {
  it("GET /health returns 200 OK plain-text Healthy without authentication", async () => {
    const app = buildTestApp();
    const res = await request(app).get("/health");

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/plain");
    expect(res.text).toBe("Healthy");
    expect(res.headers["x-trace-id"]).toBeTruthy();
  });

  it("sets CORS headers for configured origin and omits them for disallowed origin", async () => {
    const app = buildTestApp();

    const allowed = await request(app)
      .get("/health")
      .set("Origin", "http://localhost:5173");
    expect(allowed.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
    expect(allowed.headers["access-control-allow-credentials"]).toBe("true");

    const blocked = await request(app)
      .get("/health")
      .set("Origin", "https://untrusted.example");
    expect(blocked.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("returns 404 ProblemDetails for unknown routes", async () => {
    const app = buildTestApp();
    const res = await request(app).get("/does-not-exist");

    expect(res.status).toBe(404);
    expect(res.headers["content-type"]).toContain("application/problem+json");
    expect(res.body).toMatchObject({
      title: "Not Found",
      status: 404,
      code: "NOT_FOUND",
    });
    expect(typeof res.body.traceId).toBe("string");
  });

  it("returns 501 ProblemDetails for /api/v1 endpoints that are not built yet", async () => {
    const app = buildTestApp();
    const res = await request(app).get("/api/v1/does-not-exist");

    expect(res.status).toBe(501);
    expect(res.headers["content-type"]).toContain("application/problem+json");
    expect(res.body).toMatchObject({ status: 501, code: "NOT_IMPLEMENTED" });
  });

  it("returns 400 ProblemDetails for malformed JSON payloads", async () => {
    const app = buildTestApp((instance) => {
      instance.post("/test/json", (_req, res) => {
        res.status(200).json({ ok: true });
      });
    });

    const res = await request(app)
      .post("/test/json")
      .set("Content-Type", "application/json")
      .send('{"broken":');

    expect(res.status).toBe(400);
    expect(res.headers["content-type"]).toContain("application/problem+json");
    expect(res.body).toMatchObject({
      title: "Malformed JSON",
      status: 400,
      code: "INVALID_JSON",
    });
  });

  it("returns 422 ProblemDetails with field errors from Zod validation middleware", async () => {
    const app = buildTestApp((instance) => {
      instance.post(
        "/test/validate",
        validateRequest({
          body: z.object({
            email: z.string().email(),
            count: z.number().int().positive(),
          }),
          query: z.object({
            page: z.coerce.number().int().positive().default(1),
          }),
        }),
        (_req, res) => {
          res.status(200).json(res.locals.validated);
        },
      );
    });

    const invalid = await request(app)
      .post("/test/validate")
      .send({ email: "not-an-email", count: -1 });

    expect(invalid.status).toBe(422);
    expect(invalid.headers["content-type"]).toContain("application/problem+json");
    expect(invalid.body).toMatchObject({
      title: "Validation Failed",
      status: 422,
      code: "VALIDATION_ERROR",
    });
    expect(invalid.body.errors.email?.length).toBeGreaterThan(0);
    expect(invalid.body.errors.count?.length).toBeGreaterThan(0);

    const valid = await request(app)
      .post("/test/validate?page=2")
      .send({ email: "user@wasla.example", count: 3 });

    expect(valid.status).toBe(200);
    expect(valid.body).toEqual({
      body: { email: "user@wasla.example", count: 3 },
      query: { page: 2 },
    });
  });

  it("sanitizes unhandled internal errors without exposing stack traces", async () => {
    const app = buildTestApp((instance) => {
      instance.get("/test/crash", () => {
        throw new Error("Sensitive database connection string leak");
      });
    });

    const res = await request(app).get("/test/crash");

    expect(res.status).toBe(500);
    expect(res.headers["content-type"]).toContain("application/problem+json");
    expect(res.body).toMatchObject({
      title: "Internal Server Error",
      status: 500,
      detail: "An unexpected internal error occurred.",
      code: "INTERNAL_ERROR",
    });
    expect(JSON.stringify(res.body)).not.toContain("Sensitive database");
  });
});
