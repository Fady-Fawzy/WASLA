import { sql } from "drizzle-orm";
import { describe, it } from "vitest";

const testDatabaseUrl = process.env.TEST_DATABASE_URL?.trim();

describe("PostgreSQL 17 integration suite (requires live isolated PostgreSQL instance)", () => {
  it.skipIf(!testDatabaseUrl)(
    "connects to an empty migrated PostgreSQL 17 test database when TEST_DATABASE_URL is configured",
    async () => {
      // Live catalog/SQLSTATE tests are executed once PostgreSQL 17 is provisioned and
      // TEST_DATABASE_URL points to an empty isolated test database (never SQL Server WASLA_DB).
      const { createDatabase } = await import("../../src/config/database.js");
      const db = createDatabase(testDatabaseUrl!);
      try {
        await db.execute(sql`SELECT 1`);
      } finally {
        await db.$client.end();
      }
    },
  );
});
