import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import { schema } from "../db/index.js";
import { parseEnv, requireDatabaseUrl, type AppEnv } from "./env.js";

export type Database = NodePgDatabase<typeof schema> & { $client: pg.Pool };

/** Transaction handle passed to `db.transaction(async (tx) => ...)` callbacks. */
export type DbTx = Parameters<Parameters<Database["transaction"]>[0]>[0];

let cachedDb: Database | null = null;

/**
 * Creates a Drizzle database wired to PostgreSQL through its own node-postgres pool.
 * Close it with `db.$client.end()` when you own the instance (tests, scripts).
 */
export function createDatabase(connectionString: string): Database {
  const pool = new pg.Pool({ connectionString });
  return drizzle({ client: pool, schema });
}

/**
 * Lazily returns the shared Drizzle database, validating DATABASE_URL only when database access is invoked.
 */
export function getDatabase(env?: AppEnv): Database {
  if (cachedDb) {
    return cachedDb;
  }
  const resolvedEnv = env ?? parseEnv();
  const connectionString = requireDatabaseUrl(resolvedEnv);
  cachedDb = createDatabase(connectionString);
  return cachedDb;
}

/**
 * Gracefully closes the shared connection pool during server shutdown or test teardown.
 */
export async function disconnectDatabase(): Promise<void> {
  if (cachedDb) {
    const db = cachedDb;
    cachedDb = null;
    await db.$client.end();
  }
}
