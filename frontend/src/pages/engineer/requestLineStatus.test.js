import assert from "node:assert/strict";
import test from "node:test";
import { requestLineStatus } from "./requestLineStatus.js";

const line = (quantity, extra = {}) => ({ materialCode: "ST-016", quantity, coveredQuantity: 0, deliveredQuantity: 0, shortageQuantity: 0, ...extra });

test("a line is Delivered, In transit, Shortage or Awaiting approval, in that order of precedence", () => {
  assert.equal(requestLineStatus(line(10, { deliveredQuantity: 10, coveredQuantity: 10 })), "Delivered");
  assert.equal(requestLineStatus(line(10, { deliveredQuantity: 12, coveredQuantity: 12 })), "Delivered");
  assert.equal(requestLineStatus(line(10, { coveredQuantity: 10, deliveredQuantity: 4 })), "In transit");
  // Covered in full wins over a leftover shortage figure.
  assert.equal(requestLineStatus(line(10, { coveredQuantity: 10, shortageQuantity: 1 })), "In transit");
  assert.equal(requestLineStatus(line(10, { coveredQuantity: 6, shortageQuantity: 4 })), "Shortage");
  assert.equal(requestLineStatus(line(10, { coveredQuantity: 6 })), "Awaiting approval");
  assert.equal(requestLineStatus(line(10)), "Awaiting approval");
});

test("lines without coverage fields read Awaiting approval, and a rejected request reads Rejected", () => {
  assert.equal(requestLineStatus({ materialCode: "ST-016", quantity: 5 }), "Awaiting approval");
  assert.equal(requestLineStatus(line(10, { deliveredQuantity: 10 }), "Rejected"), "Rejected");
});
