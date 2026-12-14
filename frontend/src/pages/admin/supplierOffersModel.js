// Pure consolidation, grouping, filtering, and sorting helpers for the admin Supplier Offers view.
import { procurementView } from "../../services/demoWorkspace.js";
import { day } from "./demoData.js";
import { material } from "./operations.js";
import { AWARDED_OFFER_STATUSES } from "../../services/schema/offerStatus.js";
import { formatQty } from "./projectStockModel.js";

const PENDING_STATUSES = new Set(["Pending", "Submitted"]);
// "Awarded" offers: Accepted, and the order steps after it (Confirmed, Shipped, Delivered); "Selected" is the preview's word for Accepted.
const ACCEPTED_STATUSES = new Set([...AWARDED_OFFER_STATUSES, "Selected"]);

function resolveMaterial(db, code) {
  return db?.materials?.find((m) => m.code === code) ?? material(code) ?? null;
}

// A request's legacy code/target describe just its first line. Compare like materials only.
export function comparisonByMaterial(request, offers, materials) {
  const groups = new Map();
  for (const offer of offers) {
    const code = offer.code ?? request.code;
    if (!groups.has(code)) {
      const meta = resolveMaterial({ materials }, code);
      const target = request.items?.find((item) => item.code === code)?.target
        ?? (request.code === code ? request.target : null) ?? null;
      groups.set(code, { code, name: meta?.name ?? code, unit: meta?.unit ?? "unit", target, offers: [] });
    }
    groups.get(code).offers.push(offer);
  }
  return [...groups.values()];
}

/**
 * Rolls up flattened multi-line supplier offer rows (`OF-042/ST-016`, `OF-042/CM-042`)
 * into one consolidated offer per `(requestId, offerRef ?? id)` so multi-material offers
 * are never duplicated as separate rows.
 */
function safeFinite(value) {
  const num = Number(value ?? 0);
  return Number.isFinite(num) ? num : 0;
}

function lowestActiveValue(list) {
  if (!list.length) return null;
  const eligible = list.filter((o) => !o.isExpired && o.status !== "Rejected" && o.status !== "Withdrawn");
  const pool = eligible.length ? eligible : list;
  return Math.min(...pool.map((o) => o.totalValue));
}

function latestOfferIssued(list) {
  return list.map((o) => o.issued).filter(Boolean).sort().at(-1) ?? "";
}

export function consolidateSupplierOffers(db, today = day()) {
  const safeDb = {
    companyRequests: db?.companyRequests ?? [],
    supplierOffers: db?.supplierOffers ?? [],
    records: db?.records ?? [],
    materials: db?.materials,
  };
  const { requests, offers } = procurementView(safeDb);
  const byOfferKey = new Map();

  for (const row of offers) {
    const offerRef = String(row.offerRef || row.id || "—");
    const key = `${row.requestId ?? ""}::${offerRef}`;
    const code = row.code != null ? String(row.code) : "—";
    const meta = resolveMaterial(db, code);
    const qty = safeFinite(row.qty);
    const unitPrice = safeFinite(row.price);
    const lineTotal = Number((qty * unitPrice).toFixed(2));

    const line = {
      rowId: row.id,
      code,
      materialName: meta?.name || code,
      unit: meta?.unit ?? "",
      qty,
      unitPrice,
      lineTotal,
    };

    if (!byOfferKey.has(key)) {
      const isExpired = Boolean(row.valid && row.valid < today);
      const rawStatus = row.status ?? "Submitted";
      byOfferKey.set(key, {
        key,
        offerRef,
        offerId: row.offerId ?? null,
        primaryLineId: row.id,
        requestId: row.requestId ?? "Unassigned",
        supplier: row.supplier || "Unknown supplier",
        issued: row.issued ?? row.date ?? "",
        valid: row.valid ?? "",
        isExpired,
        status: rawStatus,
        items: [line],
        rawRows: [row],
      });
    } else {
      const existing = byOfferKey.get(key);
      existing.items.push(line);
      existing.rawRows.push(row);
      if (ACCEPTED_STATUSES.has(row.status)) existing.status = row.status;
    }
  }

  const consolidated = Array.from(byOfferKey.values()).map((offer) => {
    const items = [...offer.items].sort((a, b) => a.materialName.localeCompare(b.materialName));
    const totalValue = Number(items.reduce((sum, l) => sum + l.lineTotal, 0).toFixed(2));
    return {
      ...offer,
      items,
      materialCount: items.length,
      totalValue,
      isPending: PENDING_STATUSES.has(offer.status) && !offer.isExpired,
      isAccepted: ACCEPTED_STATUSES.has(offer.status),
    };
  });

  return { requests, rawOffers: offers, offers: consolidated };
}

/**
 * Builds grouped views of supplier offers both by Company Request (`requestGroups`)
 * and by Supplier (`supplierGroups`), plus top-level summary metrics.
 */
export function buildSupplierOfferGroups(db, { includeEmptyRequests = false, today = day() } = {}) {
  const { requests, rawOffers, offers } = consolidateSupplierOffers(db, today);
  const requestById = new Map(requests.map((r) => [r.id, r]));
  const reviewsById = new Map((db?.records ?? []).map((r) => [r.id, r]));

  // 1) Group by Company Material Request
  const reqMap = new Map();
  const ensureReq = (reqId) => {
    if (reqMap.has(reqId)) return reqMap.get(reqId);
    const req = requestById.get(reqId) ?? null;
    const review = req?.reviewId ? reviewsById.get(req.reviewId) ?? null : null;
    const reqLines = (req?.items ?? (req?.code ? [{ code: req.code, target: req.target }] : [])).map((l) => {
      const meta = resolveMaterial(db, l.code);
      return {
        code: l.code,
        name: meta?.name ?? l.code,
        unit: meta?.unit ?? "",
        target: l.target ?? null,
      };
    });
    const entry = {
      key: reqId,
      kind: "request",
      id: reqId,
      title: reqId,
      warehouse: req?.warehouse ?? "Central warehouse",
      status: req?.status ?? "Open",
      date: req?.date ?? req?.issueDate ?? "",
      closingDate: req?.closingDate ?? "",
      reviewId: review?.id ?? null,
      selectedOfferId: review?.offer ?? null,
      requestRecord: req,
      requestedMaterials: reqLines,
      offers: [],
      rawOffers: [],
    };
    reqMap.set(reqId, entry);
    return entry;
  };

  for (const offer of offers) {
    const group = ensureReq(offer.requestId ?? "Unassigned");
    group.offers.push(offer);
    group.rawOffers.push(...offer.rawRows);
  }

  let emptyRequestsCount = 0;
  for (const req of requests) {
    if (!reqMap.has(req.id)) {
      emptyRequestsCount += 1;
      if (includeEmptyRequests) ensureReq(req.id);
    }
  }

  const requestGroups = Array.from(reqMap.values()).map((group) => {
    const sortedOffers = [...group.offers].sort((a, b) => {
      const rank = (o) => (o.isAccepted ? 0 : o.isPending ? 1 : 2);
      return rank(a) - rank(b) || a.totalValue - b.totalValue || a.offerRef.localeCompare(b.offerRef);
    });
    const lowestOfferValue = lowestActiveValue(sortedOffers);
    const pendingCount = sortedOffers.filter((o) => o.isPending).length;
    const acceptedCount = sortedOffers.filter((o) => o.isAccepted).length;
    const supplierCount = new Set(sortedOffers.map((o) => o.supplier).filter(Boolean)).size;
    const latestIssued = latestOfferIssued(sortedOffers);

    return {
      ...group,
      offers: sortedOffers,
      offerCount: sortedOffers.length,
      supplierCount,
      pendingCount,
      acceptedCount,
      lowestOfferValue,
      latestIssued,
      hasOffers: sortedOffers.length > 0,
    };
  });

  // 2) Group by Supplier
  const supMap = new Map();
  for (const offer of offers) {
    const supName = offer.supplier || "Unknown supplier";
    if (!supMap.has(supName)) {
      supMap.set(supName, {
        key: `sup:${supName}`,
        kind: "supplier",
        id: supName,
        title: supName,
        offers: [],
      });
    }
    supMap.get(supName).offers.push(offer);
  }

  const supplierGroups = Array.from(supMap.values()).map((group) => {
    const sortedOffers = [...group.offers].sort(
      (a, b) => (b.issued || "").localeCompare(a.issued || "") || a.offerRef.localeCompare(b.offerRef),
    );
    const pendingCount = sortedOffers.filter((o) => o.isPending).length;
    const acceptedCount = sortedOffers.filter((o) => o.isAccepted).length;
    const requestCount = new Set(sortedOffers.map((o) => o.requestId).filter(Boolean)).size;
    const lowestOfferValue = lowestActiveValue(sortedOffers);
    const latestIssued = latestOfferIssued(sortedOffers);

    return {
      ...group,
      offers: sortedOffers,
      offerCount: sortedOffers.length,
      requestCount,
      pendingCount,
      acceptedCount,
      lowestOfferValue,
      latestIssued,
      hasOffers: sortedOffers.length > 0,
    };
  });

  const summary = {
    totalOffers: offers.length,
    totalLineItems: rawOffers.length,
    requestsWithOffers: requestGroups.filter((g) => g.hasOffers).length,
    totalRequests: requests.length,
    emptyRequestsCount,
    pendingOffers: offers.filter((o) => o.isPending).length,
    acceptedOffers: offers.filter((o) => o.isAccepted).length,
    supplierCount: supplierGroups.length,
  };

  return { requestGroups, supplierGroups, summary };
}

function offerMatchesTerm(offer, term) {
  if (!term) return false;
  const offerText = [
    offer.offerRef,
    offer.supplier,
    offer.requestId,
    offer.status,
    ...offer.items.flatMap((l) => [l.code, l.materialName, l.unit]),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return offerText.includes(term);
}

/** Filters and sorts request or supplier offer groups cleanly. */
export function filterAndSortOfferGroups(
  groups,
  { query = "", status = "All statuses", sort = "Newest first" } = {},
) {
  const term = query.trim().toLowerCase();

  const filtered = groups
    .map((group) => {
      const headerText = [
        group.title,
        group.warehouse,
        group.status,
        ...(group.requestedMaterials ?? []).flatMap((m) => [m.code, m.name]),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      const statusMatchingOffers =
        status === "All statuses"
          ? group.offers
          : group.offers.filter((o) => {
              if (status === "Awaiting review") return o.isPending;
              if (status === "Awarded") return o.isAccepted;
              return o.status === status;
            });

      if (status !== "All statuses" && statusMatchingOffers.length === 0) return null;

      const headerMatches = !term || headerText.includes(term);
      const matchedOffers = term
        ? statusMatchingOffers.filter((o) => offerMatchesTerm(o, term))
        : statusMatchingOffers;

      if (!headerMatches && matchedOffers.length === 0) return null;

      const visibleOffers = headerMatches ? statusMatchingOffers : matchedOffers;
      const matchedOfferRefs = term ? matchedOffers.map((o) => o.offerRef) : [];
      const pendingCount = visibleOffers.filter((o) => o.isPending).length;
      const acceptedCount = visibleOffers.filter((o) => o.isAccepted).length;
      const lowestOfferValue = lowestActiveValue(visibleOffers);
      const rawOffers = visibleOffers.flatMap((o) => o.rawRows);
      const requestCount = new Set(visibleOffers.map((o) => o.requestId).filter(Boolean)).size;
      const supplierCount = new Set(visibleOffers.map((o) => o.supplier).filter(Boolean)).size;
      const latestIssued = latestOfferIssued(visibleOffers);

      return {
        ...group,
        offers: visibleOffers,
        rawOffers,
        offerCount: visibleOffers.length,
        requestCount,
        supplierCount,
        pendingCount,
        acceptedCount,
        lowestOfferValue,
        latestIssued,
        hasOffers: visibleOffers.length > 0,
        matchedOfferRefs,
        matchedByChildOnly: Boolean(term) && !headerMatches && matchedOffers.length > 0,
      };
    })
    .filter(Boolean);

  return [...filtered].sort((a, b) => {
    if (sort === "Most offers") {
      return b.offerCount - a.offerCount || a.title.localeCompare(b.title);
    }
    if (sort === "Lowest total price") {
      const valA = a.lowestOfferValue ?? Number.POSITIVE_INFINITY;
      const valB = b.lowestOfferValue ?? Number.POSITIVE_INFINITY;
      return valA - valB || a.title.localeCompare(b.title);
    }
    if (sort === "Reference / Name (A–Z)") {
      return a.title.localeCompare(b.title);
    }
    // Default: Newest first (by request issue date or latest visible offer issued date)
    const dateA = a.date || a.latestIssued || "";
    const dateB = b.date || b.latestIssued || "";
    return dateB.localeCompare(dateA) || a.title.localeCompare(b.title);
  });
}

export { formatQty };
