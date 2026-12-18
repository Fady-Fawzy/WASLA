import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("dashboard classes avoid generic EasyList and AdGuard cosmetic filters", () => {
  // These selectors hid the sidebar, header and entire panels on the public site.
  const blocked = /\bad-(?:bar|footer|group|icon|link|main|note|panel|primary|sidebar|stack|tabs|top)(?![\w-])/g;
  const src = fileURLToPath(new URL("../", import.meta.url));
  const conflicts = [];
  for (const file of readdirSync(src, { recursive: true })) {
    if (!/\.(jsx|css)$/.test(file)) continue;
    const matches = readFileSync(join(src, file), "utf8").match(blocked);
    if (matches) conflicts.push([file, ...new Set(matches)]);
  }
  assert.deepEqual(conflicts, []);
});
