import "dotenv/config";
import { sql } from "drizzle-orm";
import { disconnectDatabase, getDatabase } from "../src/config/database.js";
import { parseEnv } from "../src/config/env.js";

/** Prints the row count of every table in the dbo schema, smallest first. */
async function main(): Promise<void> {
  const db = getDatabase(parseEnv());
  const tables = await db.execute<{ table_name: string }>(
    sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'dbo' AND table_type = 'BASE TABLE'`,
  );
  const counts: [string, number][] = [];
  for (const { table_name } of tables.rows) {
    const result = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM dbo.${sql.identifier(table_name)}`);
    counts.push([table_name, result.rows[0]!.n]);
  }
  counts.sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
  for (const [name, n] of counts) console.info(`${String(n).padStart(5)}  ${name}`);
}

main()
  .catch((error: unknown) => {
    console.error("Counting rows failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
