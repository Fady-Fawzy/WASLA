// These tests verify Supplier portal isolation, SQL procurement rules, payment verification and safety gates.
import test from "node:test";
import assert from "node:assert/strict";
import { supplierDemoEnabled } from "../../services/demoConfig.js";
import { createSupplierDemo, pendingSupplierAccount } from "./demoData.js";
import { supplierView, updateSupplierDemo, offerLineDefaults } from "./supplierState.js";

const ATLAS = 8;
const NILE = 9;

test("catalog prices default new lines without replacing a supplier's sent terms", () => {
  const steel = { materialCode: "ST-016", targetUnitPrice: 415.25 };
  const saved = [{ materialCode: "ST-016", unitPrice: 399, deliveryDays: 2 }];
  assert.equal(offerLineDefaults(steel, saved).unitPrice, "399");
  assert.equal(offerLineDefaults(steel, []).unitPrice, "415.25");
  assert.equal(offerLineDefaults(steel, [{ ...saved[0], unitPrice: 0 }]).unitPrice, "0");
  assert.deepEqual(offerLineDefaults(steel, saved, { items: [{ materialCode: "ST-016", qty: 7, unitPrice: 390 }] }),
    { materialCode: "ST-016", qty: "7", unitPrice: "390" });
});

test("closed and overdue requests keep the offer readable without edit or withdrawal", () => {
  for (const change of [{ status: "Closed" }, { closingDate: "2000-01-01" }]) {
    const state = createSupplierDemo();
    Object.assign(state.companyRequests.find(r => r.id === 36), change);
    const view = supplierView(state, ATLAS);
    const request = view.companyRequests.find(r => r.id === 36);
    const offer = view.offers.find(o => o.id === 41);
    assert.deepEqual([request.status, request.activeOfferId, request.canSubmitOffer, offer.canEdit, offer.canWithdraw],
      ["Closed", 41, false, false, false]);
    assert.throws(() => updateSupplierDemo(state, ATLAS, { action: "withdrawOffer", id: 41 }), /not open/);
  }
});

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

test("offers say whether they are purchase orders and what the supplier can still do with them", () => {
  const state = createSupplierDemo();
  const atlas = supplierView(state, ATLAS);
  const nile = supplierView(state, NILE);
  const submitted = atlas.offers.find((o) => o.id === 41);
  assert.deepEqual([submitted.isOrder, submitted.canEdit, submitted.canWithdraw, submitted.nextStep], [false, true, true, null]);
  const order = nile.offers.find((o) => o.id === 42);
  assert.deepEqual([order.isOrder, order.canEdit, order.canWithdraw, order.nextStep.status], [true, false, false, "Confirmed"]);
  // A request holding a Submitted offer of yours is edited, not bid on twice.
  assert.equal(atlas.companyRequests.find((r) => r.id === 36).activeOfferId, 41);
  assert.equal(atlas.companyRequests.find((r) => r.id === 37).activeOfferId, null);
  assert.equal(nile.companyRequests.find((r) => r.id === 36).activeOfferId, null);
  assert.ok(nile.activityItems.some((item) => item.kind === "orders" && item.recordId === 42));
});

test("a supplier edits or withdraws only their own Submitted offer, and bids once per request", () => {
  const state = createSupplierDemo();
  const sameRequest = { companyMaterialRequestId: 36, validityDays: 5, items: [{ materialCode: "ST-016", qty: 1, unitPrice: 100 }] };
  assert.throws(() => updateSupplierDemo(state, ATLAS, { action: "submitOffer", values: sameRequest }), /already have a submitted offer/);

  const edited = updateSupplierDemo(state, ATLAS, { action: "updateOffer", id: 41, values: { validityDays: 21, items: [{ materialCode: "ST-016", qty: 12, unitPrice: 40000 }] } });
  const offer = supplierView(edited, ATLAS).offers.find((o) => o.id === 41);
  assert.equal(offer.validityDays, 21);
  assert.equal(offer.totalAmount, 12 * 40000);
  assert.equal(offer.status, "Submitted");
  const onlyValidity = updateSupplierDemo(edited, ATLAS, { action: "updateOffer", id: 41, values: { validityDays: 3 } });
  assert.equal(supplierView(onlyValidity, ATLAS).offers.find((o) => o.id === 41).items.length, 1);

  assert.throws(() => updateSupplierDemo(state, ATLAS, { action: "updateOffer", id: 41, values: {} }), /Nothing to change/);
  assert.throws(() => updateSupplierDemo(state, ATLAS, { action: "updateOffer", id: 41, values: { items: [{ materialCode: "CM-042", qty: 1, unitPrice: 1 }] } }), /not requested/);
  assert.throws(() => updateSupplierDemo(state, NILE, { action: "updateOffer", id: 41, values: { validityDays: 3 } }), /no supplier offer/);
  assert.throws(() => updateSupplierDemo(state, NILE, { action: "withdrawOffer", id: 41 }), /no supplier offer/);
  assert.throws(() => updateSupplierDemo(state, NILE, { action: "withdrawOffer", id: 42 }), /Only Submitted offers/);

  const withdrawn = updateSupplierDemo(state, ATLAS, { action: "withdrawOffer", id: 41 });
  const gone = supplierView(withdrawn, ATLAS).offers.find((o) => o.id === 41);
  assert.deepEqual([gone.status, gone.canEdit, gone.canWithdraw], ["Withdrawn", false, false]);
  assert.throws(() => updateSupplierDemo(withdrawn, ATLAS, { action: "withdrawOffer", id: 41 }), /Only Submitted offers/);
  assert.throws(() => updateSupplierDemo(withdrawn, ATLAS, { action: "updateOffer", id: 41, values: { validityDays: 3 } }), /Only Submitted offers/);
  // After a withdrawal the supplier may bid on that request again.
  assert.ok(supplierView(updateSupplierDemo(withdrawn, ATLAS, { action: "submitOffer", values: sameRequest }), ATLAS).offers.some((o) => o.status === "Submitted" && o.companyMaterialRequestId === 36));
});

test("a purchase order moves Accepted, Confirmed, Shipped, Delivered one step at a time and tells the administrators", () => {
  let state = createSupplierDemo();
  const step = (status, deliveryNotes) => (state = updateSupplierDemo(state, NILE, { action: "updateOrderStatus", id: 42, values: { status, deliveryNotes } }));
  const order = () => supplierView(state, NILE).offers.find((o) => o.id === 42);

  assert.throws(() => step("Shipped"), /cannot be set to Shipped/);
  assert.throws(() => step("Delivered"), /cannot be set to Delivered/);
  assert.throws(() => step("Accepted"), /Confirmed, Shipped or Delivered/);
  assert.throws(() => updateSupplierDemo(state, ATLAS, { action: "updateOrderStatus", id: 42, values: { status: "Confirmed" } }), /no supplier offer/);
  assert.throws(() => updateSupplierDemo(state, ATLAS, { action: "updateOrderStatus", id: 41, values: { status: "Confirmed" } }), /cannot be set/);

  step("Confirmed");
  assert.deepEqual([order().status, order().nextStep.label], ["Confirmed", "Mark shipped"]);
  assert.throws(() => step("Confirmed"), /cannot be set to Confirmed/);
  step("Shipped", "  Truck arrives Friday, carrier DHL  ");
  assert.equal(order().nextStep.label, "Mark delivered");
  step("Delivered");
  assert.deepEqual([order().status, order().nextStep, order().isOrder], ["Delivered", null, true]);
  assert.throws(() => step("Delivered"), /cannot be set to Delivered/);

  // Every step is a message from the supplier to the Super Admin (the preview has no Material Admin), notes included.
  const sent = state.messages.filter((m) => m.senderId === NILE && m.subject.startsWith("Order SO-42"));
  assert.deepEqual(sent.map((m) => m.subject), ["Order SO-42 — Confirmed", "Order SO-42 — Shipped", "Order SO-42 — Delivered"]);
  assert.ok(sent.every((m) => m.recipientId === 1));
  assert.match(sent[1].body, /Truck arrives Friday, carrier DHL/);
  assert.ok(!/Delivery notes/.test(sent[0].body));
  // The paid order still shows its payments, and the supplier can still verify them.
  assert.deepEqual(supplierView(state, NILE).payments.map((p) => p.supplierOfferId), [42]);
});

test("supplierDemoEnabled strictly fails closed in production", () => {
  assert.equal(supplierDemoEnabled({ DEV: true, PROD: false }), true);
  assert.equal(supplierDemoEnabled({ DEV: false, PROD: true, VITE_DEMO_SUPPLIER_SWITCHER: "true" }), false);
  assert.equal(supplierDemoEnabled({ DEV: true, PROD: false, VITE_DEMO_SUPPLIER_SWITCHER: "false" }), false);
});
