import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSupplierOfferGroups,
  consolidateSupplierOffers,
  comparisonByMaterial,
  filterAndSortOfferGroups,
} from "./supplierOffersModel.js";

test("offer comparison keeps each material's target, unit and price range together", () => {
  const request = { code: "CM-042", target: 12, items: [{ code: "CM-042", target: 12 }, { code: "ST-016", target: 415.25 }] };
  const rows = [{ code: "ST-016", price: 399 }, { code: "CM-042", price: 11 }, { code: "ST-016", price: 390.5 }];
  const groups = comparisonByMaterial(request, rows, sampleDb.materials);
  assert.deepEqual(groups.map(({ code, target, unit, offers }) => [code, target, unit, offers.map(o => o.price)]), [
    ["ST-016", 415.25, "t", [399, 390.5]], ["CM-042", 12, "bags", [11]],
  ]);
  assert.equal(comparisonByMaterial({ code: "ST-016", target: 0 }, [rows[0]])[0].target, 0);
  assert.equal(comparisonByMaterial(request, [{ code: "unknown" }])[0].target, null);
});

const sampleDb = {
  materials: [
    { code: "ST-016", name: "Reinforcing steel · 16 mm", unit: "t" },
    { code: "CM-042", name: "Portland cement", unit: "bags" },
  ],
  companyRequests: [
    {
      id: "CMR-01",
      warehouse: "Central warehouse",
      date: "2026-11-20",
      closingDate: "2026-12-20",
      status: "Open",
      reviewId: "OFF-01",
      code: "ST-016",
      target: 38000,
      items: [
        { code: "ST-016", target: 38000 },
        { code: "CM-042", target: 220 },
      ],
    },
    {
      id: "CMR-02",
      warehouse: "Delta depot",
      date: "2026-11-25",
      closingDate: "2026-12-25",
      status: "Open",
      code: "CM-042",
      target: 215,
    },
  ],
  supplierOffers: [
    // Multi-line offer OF-042 split across 2 flattened rows
    { id: "OF-042/ST-016", offerId: 42, offerRef: "OF-042", requestId: "CMR-01", supplier: "Atlas Steel", code: "ST-016", qty: 10, price: 37000, issued: "2026-11-21", valid: "2026-12-30", status: "Pending" },
    { id: "OF-042/CM-042", offerId: 42, offerRef: "OF-042", requestId: "CMR-01", supplier: "Atlas Steel", code: "CM-042", qty: 100, price: 210, issued: "2026-11-21", valid: "2026-12-30", status: "Pending" },
    // Competing single-line offer on CMR-01
    { id: "OF-043", offerId: 43, offerRef: "OF-043", requestId: "CMR-01", supplier: "Nile Metals", code: "ST-016", qty: 10, price: 36000, issued: "2026-11-22", valid: "2026-12-28", status: "Accepted" },
  ],
  records: [
    { id: "OFF-01", kind: "offer", who: "CMR-01", status: "Approved", offer: "OF-043" },
  ],
};

test("consolidates multi-line supplier offers into a single offer record with summed total", () => {
  const { offers } = consolidateSupplierOffers(sampleDb, "2026-12-05");
  assert.equal(offers.length, 2);

  const of42 = offers.find((o) => o.offerRef === "OF-042");
  assert.equal(of42.materialCount, 2);
  assert.equal(of42.totalValue, 10 * 37000 + 100 * 210);
  assert.equal(of42.primaryLineId, "OF-042/ST-016");
  assert.equal(of42.isPending, true);

  const of43 = offers.find((o) => o.offerRef === "OF-043");
  assert.equal(of43.isAccepted, true);
  assert.equal(of43.totalValue, 360000);
});

test("groups offers by company request and by supplier without duplicating requests", () => {
  const { requestGroups, supplierGroups, summary } = buildSupplierOfferGroups(sampleDb, { today: "2026-12-05" });
  assert.equal(requestGroups.length, 1);
  assert.equal(requestGroups[0].id, "CMR-01");
  assert.equal(requestGroups[0].offerCount, 2);
  assert.equal(requestGroups[0].lowestOfferValue, 360000);
  // Accepted offer appears first
  assert.equal(requestGroups[0].offers[0].offerRef, "OF-043");

  assert.equal(supplierGroups.length, 2);
  assert.equal(summary.totalOffers, 2);
  assert.equal(summary.totalLineItems, 3);
  assert.equal(summary.emptyRequestsCount, 1);
  assert.equal(summary.pendingOffers, 1);
  assert.equal(summary.acceptedOffers, 1);
});

test("optionally includes company requests with no offers yet", () => {
  const { requestGroups } = buildSupplierOfferGroups(sampleDb, { includeEmptyRequests: true, today: "2026-12-05" });
  assert.equal(requestGroups.length, 2);
  const cmr2 = requestGroups.find((g) => g.id === "CMR-02");
  assert.equal(cmr2.hasOffers, false);
});

test("filters and sorts offer groups by material, supplier, and status", () => {
  const { requestGroups, supplierGroups } = buildSupplierOfferGroups(sampleDb, { today: "2026-12-05" });

  const pendingOnly = filterAndSortOfferGroups(requestGroups, { status: "Awaiting review" });
  assert.equal(pendingOnly.length, 1);
  assert.deepEqual(pendingOnly[0].offers.map((o) => o.offerRef), ["OF-042"]);
  assert.equal(pendingOnly[0].acceptedCount, 0);
  assert.equal(pendingOnly[0].pendingCount, 1);
  assert.equal(pendingOnly[0].lowestOfferValue, 10 * 37000 + 100 * 210);

  const byMaterial = filterAndSortOfferGroups(supplierGroups, { query: "cement" });
  assert.deepEqual(byMaterial.map((g) => g.title), ["Atlas Steel"]);
  assert.equal(byMaterial[0].matchedByChildOnly, true);
});

test("an order the supplier has confirmed, shipped or delivered still counts as awarded, and withdrawn offers do not set the lowest price", () => {
  const db = {
    ...sampleDb,
    supplierOffers: [
      ...sampleDb.supplierOffers.filter((o) => o.offerRef !== "OF-043"),
      { id: "OF-043", offerId: 43, offerRef: "OF-043", requestId: "CMR-01", supplier: "Nile Metals", code: "ST-016", qty: 10, price: 36000, issued: "2026-11-22", valid: "2026-12-28", status: "Shipped" },
      { id: "OF-044", offerId: 44, offerRef: "OF-044", requestId: "CMR-01", supplier: "Delta Supply", code: "ST-016", qty: 10, price: 1000, issued: "2026-11-23", valid: "2026-12-28", status: "Withdrawn" },
    ],
  };
  for (const status of ["Accepted", "Confirmed", "Shipped", "Delivered"]) {
    const { offers } = consolidateSupplierOffers({ ...db, supplierOffers: db.supplierOffers.map((o) => (o.offerRef === "OF-043" ? { ...o, status } : o)) }, "2026-12-05");
    assert.equal(offers.find((o) => o.offerRef === "OF-043").isAccepted, true, status);
  }
  const { offers } = consolidateSupplierOffers(db, "2026-12-05");
  assert.equal(offers.find((o) => o.offerRef === "OF-044").isAccepted, false);
  assert.equal(offers.find((o) => o.offerRef === "OF-044").isPending, false);
  const { requestGroups, summary } = buildSupplierOfferGroups(db, { today: "2026-12-05" });
  assert.equal(summary.acceptedOffers, 1);
  assert.equal(requestGroups[0].lowestOfferValue, 360000);
  const awarded = filterAndSortOfferGroups(requestGroups, { status: "Awarded" });
  assert.deepEqual(awarded[0].offers.map((o) => o.offerRef), ["OF-043"]);
});
