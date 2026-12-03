import { test } from "node:test";
import assert from "node:assert/strict";
import { DURATION, EASE_IN, EASE_OUT, MAX_STAGGER_ITEMS, STAGGER, enter, leave, staggerDelay } from "./motion.js";

test("entrances ease out and exits ease in", () => {
  assert.deepEqual(enter().ease, EASE_OUT);
  assert.deepEqual(leave().ease, EASE_IN);
  assert.ok(leave().duration < enter(DURATION.slow).duration);
});

test("enter only carries a delay when one is given", () => {
  assert.equal("delay" in enter(DURATION.base), false);
  assert.equal(enter(DURATION.base, 0.1).delay, 0.1);
});

test("list stagger stops growing after a few items", () => {
  assert.equal(staggerDelay(0), 0);
  assert.equal(staggerDelay(2), 2 * STAGGER);
  assert.equal(staggerDelay(50), MAX_STAGGER_ITEMS * STAGGER);
  assert.equal(staggerDelay(-3), 0);
});
