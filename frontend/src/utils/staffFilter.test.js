// These tests pin how assignment forms narrow engineers and workers.
import test from "node:test";
import assert from "node:assert/strict";
import {
  engineerOptionLabel,
  filterEngineers,
  filterWorkers,
  specializationsOf,
  workerOptionLabel,
} from "./staffFilter.js";

const engineers = [
  { id: 1, name: "Omar", specialization: "Structural", years: 9 },
  { id: 2, name: "Lina", specialization: "Architecture", years: 6 },
  { id: 3, name: "Sara", specialization: "structural ", years: 2 },
  { id: 4, name: "Adel", specialization: "", years: 15 },
];
const workers = [
  { id: 10, name: "Hany", skills: "Masonry, Tiling", status: "Available" },
  { id: 11, name: "Mona", skills: "Plastering", status: "Assigned", taskRef: "PT-04" },
  { id: 12, name: "Tarek", skills: "Formwork, Reinforcement ties", status: "Unavailable" },
];
const ids = (list) => list.map((p) => p.id);

test("specializations are listed once each, ignoring case, spacing and blanks", () => {
  assert.deepEqual(specializationsOf(engineers), ["Architecture", "Structural"]);
});

test("engineers narrow by specialization (any case) and a minimum number of years", () => {
  assert.deepEqual(ids(filterEngineers(engineers)), [1, 2, 3, 4]);
  assert.deepEqual(ids(filterEngineers(engineers, { specialization: "STRUCTURAL" })), [1, 3]);
  assert.deepEqual(ids(filterEngineers(engineers, { minYears: "6" })), [1, 2, 4]);
  assert.deepEqual(ids(filterEngineers(engineers, { specialization: "Structural", minYears: 5 })), [1]);
  assert.deepEqual(ids(filterEngineers(engineers, { specialization: "Structural", minYears: 20 })), []);
});

test("a blank, zero, negative or non-numeric minimum does not filter", () => {
  for (const minYears of ["", "0", "-3", "abc", null]) {
    assert.equal(filterEngineers(engineers, { minYears }).length, 4, `minYears ${minYears}`);
  }
});

test("workers narrow by every typed skill word, in any order", () => {
  assert.deepEqual(ids(filterWorkers(workers, { skills: "tiling" })), [10]);
  assert.deepEqual(ids(filterWorkers(workers, { skills: "tiling mason" })), [10]);
  assert.deepEqual(ids(filterWorkers(workers, { skills: "  " })), [10, 11, 12]);
  assert.deepEqual(ids(filterWorkers(workers, { skills: "mason tiling" })), [10]);
  assert.deepEqual(ids(filterWorkers(workers, { skills: "PLASTER" })), [11]);
  assert.deepEqual(ids(filterWorkers(workers, { skills: "plaster tiling" })), []);
});

test("option labels show what the filters act on", () => {
  assert.equal(engineerOptionLabel(engineers[0]), "Omar · Structural · 9 yrs");
  assert.equal(engineerOptionLabel({ name: "New", specialization: "Civil", years: 1 }), "New · Civil · 1 yr");
  assert.equal(engineerOptionLabel(engineers[3]), "Adel · 15 yrs");
  assert.equal(workerOptionLabel(workers[0]), "Hany · Masonry, Tiling · Available");
  assert.equal(workerOptionLabel(workers[1]), "Mona · Plastering · on PT-04");
  assert.equal(workerOptionLabel({ name: "Ali", skills: "—", status: "Available" }), "Ali · Available");
});
