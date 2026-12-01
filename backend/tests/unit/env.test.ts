import { describe, expect, it } from "vitest";
import { parseEnv, requireDatabaseUrl } from "../../src/config/env.js";

describe("Environment configuration validation", () => {
  it("parses valid defaults without requiring DATABASE_URL for liveness startup", () => {
    const env = parseEnv({});
    expect(env.NODE_ENV).toBe("development");
    expect(env.PORT).toBe(5080);
    expect(env.ALLOWED_ORIGINS).toEqual(["http://localhost:5173"]);
    expect(env.DATABASE_URL).toBeUndefined();
    expect(() => requireDatabaseUrl(env)).toThrow(/DATABASE_URL is not configured/);
  });

  it("rejects wildcard origins when credentialed CORS is enabled", () => {
    expect(() =>
      parseEnv({
        ALLOWED_ORIGINS: "*",
      }),
    ).toThrow(/ALLOWED_ORIGINS/);
  });

  it("rejects non-postgres DATABASE_URL values", () => {
    expect(() =>
      parseEnv({
        DATABASE_URL: "sqlserver://localhost:1433;database=WASLA_DB",
      }),
    ).toThrow(/DATABASE_URL/);
  });

  it("accepts multiple explicit origins and valid PostgreSQL URLs", () => {
    const env = parseEnv({
      NODE_ENV: "test",
      PORT: "5081",
      ALLOWED_ORIGINS: "http://localhost:5173, http://localhost:4173",
      DATABASE_URL: "postgresql://wasla_app:secret@127.0.0.1:5433/wasla_test?schema=dbo",
    });

    expect(env.PORT).toBe(5081);
    expect(env.ALLOWED_ORIGINS).toEqual(["http://localhost:5173", "http://localhost:4173"]);
    expect(requireDatabaseUrl(env)).toContain("postgresql://");
  });
});
