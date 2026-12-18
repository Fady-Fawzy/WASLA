import { createApp } from "../backend/dist/src/app.js";
import { parseEnv } from "../backend/dist/src/config/env.js";

const hosts = [process.env.VERCEL_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL, process.env.VERCEL_BRANCH_URL];
const origins = hosts.filter(Boolean).map(host => "https://" + host);
if (process.env.ALLOWED_ORIGINS) origins.push(process.env.ALLOWED_ORIGINS);
if (!origins.length || !process.env.DATABASE_URL) throw new Error("Missing site origin or database configuration");

const env = parseEnv({
  ...process.env,
  NODE_ENV: "production",
  ALLOWED_ORIGINS: origins.join(","),
  WASLA_CATALOG_STORE: "postgres",
  LOG_LEVEL: "silent",
});
export default createApp({ env });
