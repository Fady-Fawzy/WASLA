// Run from the repository root. Create a new upload directory on every build.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";

mkdirSync("tmp", { recursive: true });
const dest = mkdtempSync(resolve("tmp/wasla-preview-"));
const run = (cwd, script, args, env = {}) => execFileSync(process.execPath, [script, ...args], {
  cwd, env: { ...process.env, ...env }, stdio: "inherit",
});
const out = mkdtempSync(resolve("tmp/compiled-"));
run("backend", "node_modules/typescript/bin/tsc", ["-p", "tsconfig.json", "--outDir", out, "--sourceMap", "false"]);
const compiled = join(out, "src");
cpSync(compiled, join(dest, "server"), {
  recursive: true, filter: path => path !== join(compiled, "generated"),
});
run("frontend", "node_modules/vite/bin/vite.js", ["build", "--outDir", join(dest, "public"), "--logLevel", "warn"], {
  VITE_API_BASE_URL: "/", VITE_FORCE_API_MODE: "true", VITE_DISABLE_SCHEMA_PREVIEW: "true",
});
const pkg = JSON.parse(readFileSync("backend/package.json", "utf8"));
pkg.engines.node = "24.x";
delete pkg.scripts;
writeFileSync(join(dest, "package.json"), JSON.stringify(pkg));
cpSync("backend/package-lock.json", join(dest, "package-lock.json"));
mkdirSync(join(dest, "api"));
cpSync("deploy/preview/api.mjs", join(dest, "api/index.js"));
cpSync("deploy/preview/vercel.json", join(dest, "vercel.json"));
console.log(dest);
