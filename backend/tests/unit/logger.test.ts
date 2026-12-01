import pino from "pino";
import { describe, expect, it } from "vitest";
import { createLogger } from "../../src/config/logger.js";

describe("Structured logger sensitive-key redaction", () => {
  it("redacts passwords, tokens, cookies, authorization headers, and database URLs", () => {
    const logger = createLogger("info");
    const lines: string[] = [];

    const stream = (
      logger as unknown as Record<symbol, { write: (chunk: string) => boolean }>
    )[pino.symbols.streamSym];
    expect(stream).toBeDefined();
    stream!.write = (chunk: string) => {
      lines.push(chunk);
      return true;
    };

    logger.info(
      {
        password: "secret-password-value",
        Upassword: "secret-upassword-hash",
        token: "secret-reset-token",
        DATABASE_URL: "postgresql://wasla_app:topsecret@127.0.0.1:5433/wasla_dev",
        req: {
          headers: {
            authorization: "Bearer secret-auth-token",
            cookie: "sid=secret-session-cookie",
          },
        },
        safeField: "visible-context",
      },
      "Audit redaction test",
    );

    expect(lines).toHaveLength(1);
    const serialized = lines[0]!;
    const parsed = JSON.parse(serialized) as Record<string, unknown>;

    expect(parsed.password).toBe("[REDACTED]");
    expect(parsed.Upassword).toBe("[REDACTED]");
    expect(parsed.token).toBe("[REDACTED]");
    expect(parsed.DATABASE_URL).toBe("[REDACTED]");
    expect(
      (parsed.req as { headers: Record<string, unknown> }).headers.authorization,
    ).toBe("[REDACTED]");
    expect(
      (parsed.req as { headers: Record<string, unknown> }).headers.cookie,
    ).toBe("[REDACTED]");
    expect(parsed.safeField).toBe("visible-context");

    expect(serialized).not.toContain("secret-password-value");
    expect(serialized).not.toContain("secret-upassword-hash");
    expect(serialized).not.toContain("secret-reset-token");
    expect(serialized).not.toContain("topsecret");
    expect(serialized).not.toContain("secret-auth-token");
    expect(serialized).not.toContain("secret-session-cookie");
  });
});
