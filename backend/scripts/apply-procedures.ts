import "dotenv/config";
import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { disconnectDatabase, getDatabase } from "../src/config/database.js";
import { parseEnv } from "../src/config/env.js";

/**
 * Creates or replaces the stored procedures in database/stored-procedures.sql (`npm run db:procedures`).
 * Run it after the migrations. It never touches tables or rows, and is safe to run again.
 */
async function main(): Promise<void> {
  const db = getDatabase(parseEnv());
  const source = readFileSync(new URL("../../database/stored-procedures.sql", import.meta.url), "utf8");
  await db.transaction((tx) => tx.execute(sql.raw(source)));
  const { rows } = await db.execute<{ name: string; kind: string }>(
    sql`SELECT routine_name AS name, lower(routine_type) AS kind FROM information_schema.routines
        WHERE routine_schema = 'dbo' ORDER BY routine_type DESC, routine_name`,
  );
  for (const row of rows) console.info(`${row.kind.padEnd(10)} dbo.${row.name}`);
  console.info(`${rows.length} stored procedures and functions are in place.`);
}

main()
  .catch((error: unknown) => {
    console.error("Applying the stored procedures failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
