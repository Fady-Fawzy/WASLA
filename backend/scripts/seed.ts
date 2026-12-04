import "dotenv/config";
import { sql } from "drizzle-orm";
import { disconnectDatabase, getDatabase } from "../src/config/database.js";
import { parseEnv } from "../src/config/env.js";

/**
 * Synthetic-only seed entrypoint for isolated PostgreSQL development and test environments.
 * Never connects to SQL Server WASLA_DB or copies legacy records.
 */
async function main(): Promise<void> {
  const env = parseEnv();
  if (env.NODE_ENV === "production") {
    throw new Error("Refusing to run development seed in NODE_ENV=production.");
  }

  const db = getDatabase(env);
  await db.execute(sql`SELECT 1`);
  console.info(
    "PostgreSQL synthetic seed scaffold connected cleanly. Add domain test fixtures via Developer A/B/C builders.",
  );
}

main()
  .catch((error: unknown) => {
    console.error("Seed execution failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
