import assert from "node:assert/strict";
import test from "node:test";
import * as motion from "./constructionMotion.js";
import { advanceDampedMotion, cinematicEase, getAutoResumeState, getCycleOpacity, getPointerTarget } from "./constructionMotion.js";

test("pointer control stays within the jib at either edge of a resized scene", () => {
  assert.equal(getPointerTarget(50, { left: 100, width: 400 }, 486, 614), 486);
  assert.equal(getPointerTarget(300, { left: 100, width: 400 }, 486, 614), 550);
  assert.equal(getPointerTarget(600, { left: 100, width: 400 }, 486, 614), 614);
});

test("mouse following converges without jumping and is consistent across frame rates", () => {
  function run(fps) {
    let motion = { position: 605, velocity: 0 };
    for (let frame = 0; frame < fps; frame += 1) {
      motion = advanceDampedMotion(motion, 486, 1 / fps);
      assert.ok(motion.position >= 486 && motion.position <= 605);
    }
    return motion.position;
  }
  assert.ok(Math.abs(run(30) - run(120)) < 0.15);
  assert.ok(Math.abs(run(60) - 486) < 1.5);
  const first = advanceDampedMotion({ position: 605, velocity: 0 }, 486, 1 / 60);
  assert.ok(first.position > 600);
  const stalled = advanceDampedMotion(first, 486, 3);
  assert.ok(Number.isFinite(stalled.position) && Number.isFinite(stalled.velocity));
});

test("automatic handoff starts at the current crane position, cable length and phase zero", () => {
  for (const carryingBeam of [true, false]) {
    const sim = { trolleyX: 553.4, cableLen: 61.2, carryingBeam, floors: 2, steelStock: 1 };
    const resume = getAutoResumeState(sim);
    assert.equal(resume.autoT, 0);
    assert.equal(resume.stageStartX, sim.trolleyX);
    assert.equal(resume.stageStartCable, sim.cableLen);
    assert.equal(resume.autoStage, carryingBeam ? "hoistAndGlide" : "moveToStaging");
    assert.equal(resume.manual, false);
  }
});

test("the finished tower fades out before resetting and fades back in", () => {
  assert.equal(getCycleOpacity("celebrate", 0.5), 1);
  assert.equal(getCycleOpacity("celebrate", 1), 0);
  assert.equal(getCycleOpacity("revealSite", 0), 0);
  assert.equal(getCycleOpacity("revealSite", 1), 1);
  assert.ok(getCycleOpacity("celebrate", 0.85) > 0);
  assert.ok(getCycleOpacity("celebrate", 0.85) < 1);
});

test("a completed tower parks the crane and remains visible until an explicit restart", () => {
  const resume = getAutoResumeState({ floors: 4, steelStock: 2, carryingBeam: false, trolleyX: 528, cableLen: 18 });
  assert.equal(resume.autoStage, "parkCrane");
  for (const stage of ["parkCrane", "handover"]) {
    for (const progress of [0, 0.5, 1, 100]) assert.equal(getCycleOpacity(stage, progress), 1);
  }
});

test("cinematic easing arrives at rest at both ends without exceeding its path", () => {
  assert.equal(cinematicEase(-1), 0);
  assert.equal(cinematicEase(2), 1);
  assert.equal(cinematicEase(0.5), 0.5);
  assert.ok(cinematicEase(0.01) < 0.00002);
  assert.ok(1 - cinematicEase(0.99) < 0.00002);
});
test("the loader grips at the truck bed and releases at the pallet before returning home", () => {
  assert.equal(typeof motion.sampleUnloading, "function");
  const sample = t => motion.sampleUnloading(t, 9, 140, -45, 148);
  assert.deepEqual(sample(0), sample(1));
  assert.deepEqual(sample(0.18), { x: 9, y: 140, carrying: true });
  assert.deepEqual(sample(0.78), { x: -45, y: 148, carrying: false });
  assert.ok(sample(0.48).y < 135);
});
