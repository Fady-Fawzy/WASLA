import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "../generated/prisma/client.js";
import { parseEnv, requireDatabaseUrl, type AppEnv } from "./env.js";

export type DbTx = Prisma.TransactionClient;

let cachedClient: PrismaClient | null = null;

/**
 * Creates a Prisma 7 client wired to PostgreSQL via @prisma/adapter-pg.
 */
export function createPrismaClient(connectionString: string): PrismaClient {
  const adapter = new PrismaPg({ connectionString });
  return new PrismaClient({ adapter });
}

/**
 * Lazily returns the shared PrismaClient instance, validating DATABASE_URL only when database access is invoked.
 */
export function getPrismaClient(env?: AppEnv): PrismaClient {
  if (cachedClient) {
    return cachedClient;
  }
  const resolvedEnv = env ?? parseEnv();
  const connectionString = requireDatabaseUrl(resolvedEnv);
  cachedClient = createPrismaClient(connectionString);
  return cachedClient;
}

/**
 * Gracefully disconnects the cached PrismaClient instance during server shutdown or test teardown.
 */
export async function disconnectDatabase(): Promise<void> {
  if (cachedClient) {
    await cachedClient.$disconnect();
    cachedClient = null;
  }
}
