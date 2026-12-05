import test from "node:test";
import assert from "node:assert/strict";
import { buildPaymentGroups, filterAndSortPaymentGroups } from "./paymentsModel.js";

const sampleDb = {
  projects: [
    { id: "PR-101", name: "East Cairo Residences", status: "In progress" },
    { id: "PR-102", name: "Delta Logistics Hub", status: "In progress" },
  ],
};

const clientPayments = [
  { id: "PAY-1", paymentKind: "client", who: "Northline", project: "PR-101", amount: 250000, date: "2026-11-10", status: "Verified", reviewer: "Dina Amin", fields: { "Transaction reference": "TX-101" } },
  { id: "PAY-2", paymentKind: "client", who: "Northline", project: "PR-101", amount: 150000, date: "2026-12-01", status: "Pending", fields: { "Transaction reference": "TX-102" } },
  { id: "PAY-3", paymentKind: "client", who: "Delta", project: "PR-102", amount: 300000, date: "2026-11-20", status: "Verified", reviewer: "Dina Amin", fields: { "Transaction reference": "TX-103" } },
];

const supplierPayments = [
  { id: "PAY-4", paymentKind: "supplier", who: "Nile Metals", project: "PR-101", supplierOfferId: "OF-42", amount: 80000, date: "2026-11-28", status: "Pending", fields: { "Transaction reference": "SUP-1", "Recorded by": "Karim Nabil" } },
  { id: "PAY-5", paymentKind: "supplier", who: "Nile Metals", project: "PR-102", supplierOfferId: "OF-45", amount: 40000, date: "2026-11-15", status: "Verified", reviewer: "Nile Metals", fields: { "Transaction reference": "SUP-2", "Recorded by": "Karim Nabil" } },
];

test("groups client payments by project and calculates verified vs total amounts", () => {
  const { groups, summary } = buildPaymentGroups(sampleDb, clientPayments, { kind: "client" });
  assert.equal(groups.length, 2);

  const pr101 = groups.find((g) => g.ref === "PR-101");
  assert.equal(pr101.title, "East Cairo Residences");
  assert.equal(pr101.paymentCount, 2);
  assert.equal(pr101.totalAmount, 400000);
  assert.equal(pr101.verifiedAmount, 250000);
  assert.equal(pr101.pendingCount, 1);
  // Pending surfaced first
  assert.equal(pr101.payments[0].id, "PAY-2");

  assert.equal(summary.totalPayments, 3);
  assert.equal(summary.verifiedAmount, 550000);
});

test("groups supplier payments by supplier and filters by offer or status", () => {
  const { groups } = buildPaymentGroups(sampleDb, supplierPayments, { kind: "supplier" });
  assert.equal(groups.length, 1);
  assert.equal(groups[0].title, "Nile Metals");
  assert.equal(groups[0].totalAmount, 120000);
  assert.equal(groups[0].offerCount, 2);

  const byOffer = filterAndSortPaymentGroups(groups, { query: "OF-45" });
  assert.equal(byOffer.length, 1);
  assert.deepEqual(byOffer[0].payments.map((p) => p.id), ["PAY-5"]);

  const pendingOnly = filterAndSortPaymentGroups(groups, { status: "Pending" });
  assert.deepEqual(pendingOnly[0].payments.map((p) => p.id), ["PAY-4"]);
  assert.equal(pendingOnly[0].pendingCount, 1);
  assert.equal(pendingOnly[0].verifiedCount, 0);
  assert.equal(pendingOnly[0].verifiedAmount, 0);
  assert.equal(pendingOnly[0].totalAmount, 80000);
});
