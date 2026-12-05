import "dotenv/config";
import { defineConfig } from "drizzle-kit";

const datasourceUrl =
  process.env.MIGRATION_DATABASE_URL?.trim() ||
  process.env.DATABASE_URL?.trim() ||
  "postgresql://wasla_migration:placeholder@127.0.0.1:5432/wasla_dev";

export default defineConfig({
  dialect: "postgresql",
  schema: ["./src/db/schema.ts", "./src/db/auth-schema.ts"],
  out: "./drizzle",
  schemaFilter: ["dbo", "auth"],
  dbCredentials: { url: datasourceUrl },
  migrations: {
    schema: "drizzle",
    table: "__drizzle_migrations",
  },
  strict: true,
  verbose: true,
});
