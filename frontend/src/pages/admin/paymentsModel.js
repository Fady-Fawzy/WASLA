// Pure grouping, filtering, and sorting helpers for Admin Client & Supplier Payments.
import { paymentsWithStatus, safeExternalUrl, siteName } from "./operations.js";

/**
 * Groups payment records so related installments live under a single card:
 * - Client payments group by Project (showing client name in subtitle)
 * - Supplier payments group by Supplier
 */
export function buildPaymentGroups(db, paymentRows = [], { kind = "supplier" } = {}) {
  const projects = db?.projects ?? [];
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const grouped = new Map();

  for (const row of paymentRows ?? []) {
    const isClient = kind === "client";
    const projectObj = row.project ? projectById.get(row.project) ?? null : null;
    const projectLabel = row.project ? siteName(db ?? { projects }, row.project) : "";

    const groupKey = isClient
      ? row.project
        ? `pr:${row.project}`
        : `client:${row.who || "unknown"}`
      : `sup:${row.who || "unknown"}`;

    if (!grouped.has(groupKey)) {
      grouped.set(groupKey, {
        key: groupKey,
        kind,
        title: isClient
          ? projectLabel || row.who || "Unassigned project"
          : row.who || "Unknown supplier",
        ref: isClient ? row.project ?? "" : "",
        subtitle: isClient && projectLabel ? row.who ?? "" : "",
        status: isClient ? projectObj?.status ?? null : null,
        hasProjectRecord: isClient && Boolean(projectObj),
        payments: [],
      });
    }

    const group = grouped.get(groupKey);
    const rawAmount = Number(row.amount ?? 0);
    const amount = Number.isFinite(rawAmount) ? rawAmount : 0;
    const txRef = row.fields?.["Transaction reference"] ?? row.id;
    const payDate = row.fields?.["Payment date"] ?? row.date ?? "";
    const offerRef = row.supplierOfferId ?? row.fields?.["Supplier offer"] ?? "";
    const recordedBy = row.fields?.["Recorded by"] ?? "";
    const status = row.status ?? "Pending";

    group.payments.push({
      id: row.id,
      txRef,
      who: row.who ?? "",
      project: row.project ?? "",
      projectName: projectLabel,
      offerRef,
      recordedBy,
      amount,
      date: payDate,
      validationLink: safeExternalUrl(row.validationLink ?? row.fields?.["Validation link"]),
      verificationDate: status === "Pending" ? null : row.verificationDate,
      status,
      reviewer: status === "Verified" ? row.reviewer ?? "—" : "—",
      isPending: status === "Pending",
      isVerified: status === "Verified",
    });
  }

  const groups = Array.from(grouped.values()).map((group) => {
    // Surface Pending first, then newest payment date.
    const payments = [...group.payments].sort((a, b) => {
      if (a.isPending !== b.isPending) return a.isPending ? -1 : 1;
      return (b.date || "").localeCompare(a.date || "") || String(a.txRef).localeCompare(String(b.txRef));
    });
    const totalAmount = Number(payments.reduce((sum, p) => sum + p.amount, 0).toFixed(2));
    const verifiedAmount = Number(payments.filter((p) => p.isVerified).reduce((sum, p) => sum + p.amount, 0).toFixed(2));
    const pendingAmount = Number(payments.filter((p) => p.isPending).reduce((sum, p) => sum + p.amount, 0).toFixed(2));
    const pendingCount = payments.filter((p) => p.isPending).length;
    const verifiedCount = payments.filter((p) => p.isVerified).length;
    const latestDate = payments.map((p) => p.date).filter(Boolean).sort().at(-1) ?? "";
    const offerCount = new Set(payments.map((p) => p.offerRef).filter(Boolean)).size;

    return {
      ...group,
      payments,
      paymentCount: payments.length,
      pendingCount,
      verifiedCount,
      totalAmount,
      verifiedAmount,
      pendingAmount,
      latestDate,
      offerCount,
    };
  });

  const allPayments = groups.flatMap((g) => g.payments);
  const summary = {
    groupCount: groups.length,
    totalPayments: allPayments.length,
    pendingCount: allPayments.filter((p) => p.isPending).length,
    verifiedCount: allPayments.filter((p) => p.isVerified).length,
    totalAmount: Number(allPayments.reduce((sum, p) => sum + p.amount, 0).toFixed(2)),
    verifiedAmount: Number(allPayments.filter((p) => p.isVerified).reduce((sum, p) => sum + p.amount, 0).toFixed(2)),
  };

  return { groups, summary };
}

export function paymentMatchesQuery(p, normalizedTerm) {
  if (!normalizedTerm) return false;
  return [p.txRef, p.id, p.who, p.project, p.projectName, p.offerRef, p.recordedBy, p.status, p.reviewer]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .includes(normalizedTerm);
}

export function filterAndSortPaymentGroups(
  groups,
  { query = "", status = "All statuses", sort = "Pending first" } = {},
) {
  const term = query.trim().toLowerCase();

  const filtered = groups
    .map((group) => {
      const statusMatching = paymentsWithStatus(group.payments, status === "All statuses" ? "All" : status);

      if (status !== "All statuses" && statusMatching.length === 0) return null;

      const headerText = [group.title, group.ref, group.subtitle, group.status]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      const headerHit = !term || headerText.includes(term);
      const matchedIds = term
        ? statusMatching.filter((p) => paymentMatchesQuery(p, term)).map((p) => p.id)
        : [];

      if (!headerHit && matchedIds.length === 0) return null;

      const visiblePayments = headerHit
        ? statusMatching
        : statusMatching.filter((p) => matchedIds.includes(p.id));
      const visibleTotal = Number(visiblePayments.reduce((sum, p) => sum + p.amount, 0).toFixed(2));
      const verifiedAmount = Number(visiblePayments.filter((p) => p.isVerified).reduce((sum, p) => sum + p.amount, 0).toFixed(2));
      const pendingAmount = Number(visiblePayments.filter((p) => p.isPending).reduce((sum, p) => sum + p.amount, 0).toFixed(2));
      const pendingCount = visiblePayments.filter((p) => p.isPending).length;
      const verifiedCount = visiblePayments.filter((p) => p.isVerified).length;
      const latestDate = visiblePayments.map((p) => p.date).filter(Boolean).sort().at(-1) ?? "";
      const offerCount = new Set(visiblePayments.map((p) => p.offerRef).filter(Boolean)).size;

      return {
        ...group,
        payments: visiblePayments,
        paymentCount: visiblePayments.length,
        pendingCount,
        verifiedCount,
        totalAmount: visibleTotal,
        verifiedAmount,
        pendingAmount,
        latestDate,
        offerCount,
        matchedIds,
        matchedByChildOnly: Boolean(term) && !headerHit && matchedIds.length > 0,
      };
    })
    .filter(Boolean);

  return [...filtered].sort((a, b) => {
    if (sort === "Highest total") {
      return b.totalAmount - a.totalAmount || a.title.localeCompare(b.title);
    }
    if (sort === "Newest payment") {
      return (b.latestDate || "").localeCompare(a.latestDate || "") || a.title.localeCompare(b.title);
    }
    if (sort === "Name (A–Z)") {
      return a.title.localeCompare(b.title);
    }
    // Pending first
    return b.pendingCount - a.pendingCount || b.totalAmount - a.totalAmount || a.title.localeCompare(b.title);
  });
}
