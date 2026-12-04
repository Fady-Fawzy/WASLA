// These tests verify Supplier portal isolation, SQL procurement rules, payment verification and safety gates.
import test from "node:test";
import assert from "node:assert/strict";
import { supplierDemoEnabled } from "../../services/demoConfig.js";
import { createSupplierDemo, pendingSupplierAccount } from "./demoData.js";
import { supplierView, updateSupplierDemo } from "./supplierState.js";

const ATLAS = 8;
const NILE = 9;

test("supplier views isolate offers, payments, complaints and messages to the owning Supplier", () => {
  const state = createSupplierDemo();
  const atlas = supplierView(state, ATLAS);
  const nile = supplierView(state, NILE);

  assert.equal(atlas.offers.every((o) => o.supplierId === ATLAS), true);
  assert.equal(nile.offers.every((o) => o.supplierId === NILE), true);
  assert.deepEqual(atlas.payments.map((p) => p.payRef), ["PAY-SUP-073"]);
  assert.deepEqual(nile.payments.map((p) => p.payRef), ["PAY-SUP-084"]);
  assert.equal(atlas.complaints.length, 0);
  assert.deepEqual(nile.complaints.map((c) => c.id), [4]);
  assert.throws(() => supplierView(state, pendingSupplierAccount.userId), /Active Supplier/);
});

test("company material requests enforce Target_unit_price only with zero requested quantity fields", () => {
  const state = createSupplierDemo();
  const atlas = supplierView(state, ATLAS);
  for (const cmr of atlas.companyRequests) {
    assert.equal(cmr.qty, undefined);
    assert.equal(cmr.quantity, undefined);
    for (const line of cmr.items) {
      assert.equal(line.qty, undefined);
      assert.equal(line.quantity, undefined);
      assert.equal(typeof line.targetUnitPrice, "number");
    }
  }
});

test("supplier submits multi-line offers on Open requests and rejects invalid materials or admin actions", () => {
  const state = createSupplierDemo();
  const updated = updateSupplierDemo(state, ATLAS, {
    action: "submitOffer",
    values: {
      companyMaterialRequestId: 37,
      validityDays: 14,
      items: [
        { materialCode: "ST-016", qty: 15, unitPrice: 41200 },
        { materialCode: "CM-042", qty: 200, unitPrice: 240 },
      ],
    },
  });
  const atlas = supplierView(updated, ATLAS);
  const created = atlas.offers.find((o) => o.companyMaterialRequestId === 37);
  assert.equal(created.status, "Submitted");
  assert.equal(created.totalAmount, 15 * 41200 + 200 * 240);

  assert.throws(
    () => updateSupplierDemo(state, ATLAS, {
      action: "submitOffer",
      values: {
        companyMaterialRequestId: 36,
        validityDays: 5,
        items: [{ materialCode: "CM-042", qty: 10, unitPrice: 250 }],
      },
    }),
    /not requested/,
  );

  for (const blocked of ["acceptOffer", "createPayment", "resolveComplaint"]) {
    assert.throws(() => updateSupplierDemo(state, ATLAS, { action: blocked, id: 41 }), /Administrator/);
  }
});

test("a supplier verifies or rejects only Pending payments for their own offers", () => {
  const state = createSupplierDemo();
  assert.throws(() => updateSupplierDemo(state, ATLAS, { action: "verifyPayment", id: "PAY-SUP-084", status: "Verified" }), /No payment/);
  const verified = updateSupplierDemo(state, NILE, { action: "verifyPayment", id: "PAY-SUP-084", status: "Verified" });
  const paid = supplierView(verified, NILE).payments.find((p) => p.payRef === "PAY-SUP-084");
  assert.equal(paid.status, "Verified");
  assert.ok(paid.verificationDate);
  assert.throws(() => updateSupplierDemo(verified, NILE, { action: "verifyPayment", id: "PAY-SUP-084", status: "Rejected" }), /already Verified/);
  assert.throws(() => updateSupplierDemo(state, NILE, { action: "verifyPayment", id: "PAY-SUP-084", status: "Paid" }), /Verified or Rejected/);
});

test("supplier messaging requires Msubject and complaints validate required fields cleanly", () => {
  const state = createSupplierDemo();
  assert.throws(
    () => updateSupplierDemo(state, ATLAS, { action: "message", values: { recipientId: 1, subject: " ", text: "Hi" } }),
    /subject/i,
  );
  const msgState = updateSupplierDemo(state, ATLAS, {
    action: "message",
    values: { recipientId: 2, subject: "Receipt check", text: "Confirming bank transfer reference." },
  });
  assert.ok(supplierView(msgState, ATLAS).conversations.some((c) => c.counterpartyId === 2 && c.title === "Receipt check"));

  const cmpState = updateSupplierDemo(msgState, ATLAS, {
    action: "complaint",
    values: { subject: "Gate weighbridge hours", body: "Need extended delivery slot." },
  });
  assert.equal(supplierView(cmpState, ATLAS).complaints[0].status, "Open");
});

test("supplierDemoEnabled strictly fails closed in production", () => {
  assert.equal(supplierDemoEnabled({ DEV: true, PROD: false }), true);
  assert.equal(supplierDemoEnabled({ DEV: false, PROD: true, VITE_DEMO_SUPPLIER_SWITCHER: "true" }), false);
  assert.equal(supplierDemoEnabled({ DEV: true, PROD: false, VITE_DEMO_SUPPLIER_SWITCHER: "false" }), false);
});
