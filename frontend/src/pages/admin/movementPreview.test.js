// The admin preview runs the server's movement rules on its own demo workspace.
import assert from "node:assert/strict";
import test from "node:test";
import { createDemoWorkspace, executeDemoCommand } from "../../services/demoWorkspace.js";
import { suggestionCount } from "./movementModel.js";
import { withPreviewMovement } from "./movementPreview.js";
import { profiles } from "./operations.js";

const keysOf = (db) => withPreviewMovement(db).movement.suggestions.map((s) => s.key);
const decide = (db, key, decision, actor = profiles.material) => {
  const suggestion = withPreviewMovement(db).movement.suggestions.find((s) => s.key === key);
  return executeDemoCommand("admin", db, actor, { action: "decideSuggestion", key, decision, lines: suggestion.seen, sources: suggestion.seenSources });
};

test("the preview shows a combined, a project-to-project and a return suggestion, and a shortage", () => {
  const view = withPreviewMovement(createDemoWorkspace("admin"));
  assert.deepEqual(new Set(view.movement.suggestions.map((s) => s.type)), new Set(["Combined to Project", "Project to Project", "Project to Warehouse"]));
  assert.equal(view.movement.shortages.length, 1);
  assert.equal(suggestionCount(view), view.movement.suggestions.length);
  const pp = view.movement.suggestions.find((s) => s.type === "Project to Project");
  assert.match(pp.from, /^PR-104 · /);
  assert.match(pp.to, /^PR-10[12] · /);
  const combined = view.movement.suggestions.find((s) => s.type === "Combined to Project");
  assert.equal(combined.typeLabel, "Warehouse + Project → Project");
  assert.deepEqual(combined.sourceRows.map((r) => r.label.split(" · ")[0]), ["Central warehouse", "PR-104"]);
  assert.deepEqual(view.requests.find((r) => r.id === "PMR-033").items[0], { code: "ST-016", qty: 20, covered: 0, delivered: 0, shortage: 7 });
});

test("approving a preview suggestion records an Approved transfer by the acting admin, then completing it moves stock and fulfils the request", () => {
  let db = createDemoWorkspace("admin");
  // The combined request records one transfer per source.
  db = decide(db, "RQ:pmr31", "Approve");
  const approved = db.records.filter((r) => r.kind === "transfer" && r.status === "Approved");
  assert.equal(approved.length, 2);
  assert.ok(approved.every((r) => r.reviewer === profiles.material.name && r.mtId > 100));
  assert.ok(!keysOf(db).includes("RQ:pmr31"));
  // Covered but not delivered: Approved, not Fulfilled; stock has not moved.
  assert.equal(db.requests.find((r) => r.id === "PMR-031").status, "Approved");
  assert.equal(db.stocks.find((s) => s.site === "Central warehouse" && s.code === "ST-016").availableQuantity, 45);

  for (const record of approved) db = executeDemoCommand("admin", db, profiles.material, { id: record.id, action: "Complete transfer" });
  assert.equal(db.stocks.find((s) => s.site === "Central warehouse" && s.code === "ST-016").availableQuantity, 45 - 26);
  assert.deepEqual(db.stocks.find((s) => s.site === "PR-101" && s.code === "ST-016"), { site: "PR-101", projectId: 101, code: "ST-016", allocated: 36 + 32, consumed: 14 });
  assert.equal(db.requests.find((r) => r.id === "PMR-031").status, "Fulfilled");
});

test("rejecting records a Rejected transfer and a stale decision is refused", () => {
  let db = createDemoWorkspace("admin");
  db = decide(db, "PW:p104:w1", "Reject", profiles.super);
  const rejected = db.records.find((r) => r.kind === "transfer" && r.status === "Rejected");
  assert.equal(rejected.reviewer, profiles.super.name);
  const view = withPreviewMovement(db);
  assert.ok(!view.movement.suggestions.some((s) => s.key === "PW:p104:w1"));
  assert.equal(view.movement.awaiting.length, 1);
  assert.throws(
    () => executeDemoCommand("admin", db, profiles.material, { action: "decideSuggestion", key: "PW:p104:w1", decision: "Approve", lines: [], sources: [] }),
    (error) => error.code === "SUGGESTION_NOT_FOUND",
  );
  assert.throws(
    () => executeDemoCommand("admin", db, profiles.material, { action: "decideSuggestion", key: "RQ:pmr31", decision: "Approve", lines: [{ materialCode: "ST-016", quantity: 1 }], sources: [] }),
    (error) => error.code === "SUGGESTION_CHANGED",
  );
});

test("only admins who handle inventory may decide a movement", () => {
  const db = createDemoWorkspace("admin");
  assert.throws(() => decide(db, "PW:p104:w1", "Approve", profiles.general), /unavailable for your current permissions/);
});
