// Updates the live Neon database in the order that never breaks the live site.
//
//   1. npm run neon:prepare   stored procedures, then sample data (before the new code is deployed)
//   2. deploy main with the Vercel CLI (the project is not linked to GitHub, so a push does not deploy)
//   3. npm run neon:finish    table migrations, such as a dropped column (refused until step 2 is live)
//
// The connection string is read from backend/.env.neon (git-ignored): DATABASE_URL=postgresql://…
// Use Neon's direct connection string, the one without "-pooler" in the host.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "dotenv";

const SITE = "https://wasla.lol";
const backend = fileURLToPath(new URL("..", import.meta.url));
const envFile = fileURLToPath(new URL("../.env.neon", import.meta.url));

function stop(message) {
  console.error(message);
  process.exit(1);
}

const url = existsSync(envFile) ? parse(readFileSync(envFile)).DATABASE_URL?.trim() : "";
if (!url) stop("Paste the Neon connection string into backend/.env.neon after DATABASE_URL= and run this again.");
let host;
try {
  host = new URL(url).hostname;
} catch {
  stop("DATABASE_URL in backend/.env.neon is not a valid connection string.");
}
if (!host.endsWith(".neon.tech")) stop(`DATABASE_URL in backend/.env.neon points at ${host}, which is not a Neon database.`);
if (host.includes("-pooler")) stop('Use the direct connection string: turn off "Connection pooling" in Neon\'s Connect window.');

// Both names are set because drizzle-kit prefers MIGRATION_DATABASE_URL, which backend/.env points at the local database.
const env = { ...process.env, NODE_ENV: "development", DATABASE_URL: url, MIGRATION_DATABASE_URL: url };
function run(command) {
  console.info(`\n> ${command}`);
  const { status } = spawnSync(command, { cwd: backend, env, stdio: "inherit", shell: true });
  if (status !== 0) stop(`"${command}" failed, so the steps after it were not run.`);
}

const step = process.argv[2];
if (step === "check") {
  run("npx tsx scripts/db-counts.ts");
} else if (step === "prepare") {
  run("npx tsx scripts/apply-procedures.ts");
  run("npx tsx scripts/seed-bulk.ts --keep-catalogue");
  run("npx tsx scripts/db-counts.ts");
} else if (step === "finish") {
  // Signed out, the new code answers 401 here; the old code has no such endpoint and answers 501.
  const { status } = await fetch(`${SITE}/api/v1/reports/statistics`);
  if (status !== 401) stop(`${SITE} is not running the new code yet (reports answered ${status}). Deploy main first, then run this again.`);
  run("npx drizzle-kit migrate");
} else {
  stop("Usage: node scripts/neon.mjs check | prepare | finish");
}
