import test from "node:test";
import assert from "node:assert/strict";
import { fetchAllPages } from "./serviceRuntime.js";

/** A fake paged endpoint over `total` numbered rows; records the pages it was asked for. */
function endpoint(total) {
  const asked = [];
  const load = async (page, pageSize) => {
    asked.push([page, pageSize]);
    const all = Array.from({ length: total }, (_, i) => i + 1);
    return { items: all.slice((page - 1) * pageSize, page * pageSize), total, page, pageSize };
  };
  return { load, asked };
}

test("fetchAllPages follows every page until the total is reached", async () => {
  const { load, asked } = endpoint(250);
  const result = await fetchAllPages(load);
  assert.equal(result.items.length, 250);
  assert.deepEqual(result.items.slice(95, 105), [96, 97, 98, 99, 100, 101, 102, 103, 104, 105]);
  assert.deepEqual(asked, [[1, 100], [2, 100], [3, 100]]);
});

test("fetchAllPages stops without an extra request when the total is an exact multiple of the page size", async () => {
  const { load, asked } = endpoint(200);
  assert.equal((await fetchAllPages(load)).items.length, 200);
  assert.equal(asked.length, 2);
});

test("fetchAllPages handles an empty list and a page that comes back empty early", async () => {
  const { load, asked } = endpoint(0);
  assert.deepEqual((await fetchAllPages(load)).items, []);
  assert.equal(asked.length, 1);
  // A server that reports more rows than it returns must not loop forever.
  let calls = 0;
  const result = await fetchAllPages(async () => ({ items: calls++ === 0 ? [1, 2] : [], total: 10, page: 1, pageSize: 100 }));
  assert.deepEqual(result.items, [1, 2]);
  assert.equal(calls, 2);
});
