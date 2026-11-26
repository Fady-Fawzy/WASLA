// These checks cover stock movement, review limits and project creation.
import test from "node:test";
import assert from "node:assert/strict";
import { initialData } from "./demoData.js";
import { applyAction, available, profiles, shortage, stockAt } from "./operations.js";

const move = (db, action) => applyAction(db, profiles.ceo, "MT-028", action);
test("approval reserves stock, dispatch moves it out, and receipt fulfills the request once", () => {
  const db = initialData();
  const approved = move(db, "Approve");
  const balance = (db) => stockAt(db, "PR-102", "ST-016");
  assert.equal(available(balance(db)) - available(balance(approved)), 8);
  assert.equal(balance(db).allocated, balance(approved).allocated);
  assert.equal(shortage(approved, approved.requests[0]).committed, 8);
  const sent = move(approved, "Dispatch");
  assert.equal(balance(db).allocated - balance(sent).allocated, 8);
  assert.equal(sent.requests[0].fulfilled, 6);
  const received = move(sent, "Confirm receipt");
  assert.equal(stockAt(received, "PR-101", "ST-016").allocated, 36);
  assert.equal(received.requests[0].fulfilled, 14);
  assert.throws(() => move(received, "Confirm receipt"));
});
test("invalid quantity, code, stock, stage and permissions cannot alter balances", () => {
  for (const patch of [{ qty: 0 }, { qty: 50 }, { code: "CM-042" }, { to: "PR-102" }]) {
    const db = initialData();
    db.records[0] = { ...db.records[0], ...patch };
    assert.throws(() => move(db, "Approve"));
    assert.equal(stockAt(db, "PR-102", "ST-016").reserved, 0);
  }
  const db = initialData();
  assert.throws(() => move(db, "Dispatch"));
  assert.throws(() => applyAction(db, profiles.finance, "MT-028", "Approve"));
  assert.deepEqual(shortage(db, db.requests[0]), {
    outstanding: 26,
    committed: 0,
    surplus: 8,
    central: 12,
    transfer: 8,
    fromWarehouse: 12,
    procure: 6,
  });
});
test("a new project needs an accepted quotation that has not already been used", () => {
  const db = initialData();
  const create = (state) => applyAction(state, profiles.ceo, "QT-019", "Create project");
  assert.throws(() => create({ ...db, quotations: [{ ...db.quotations[0], status: "Draft" }] }));
  const next = create(db);
  assert.equal(next.projects.at(-1).id, next.quotations[0].project);
  assert.throws(() => create(next));
});
