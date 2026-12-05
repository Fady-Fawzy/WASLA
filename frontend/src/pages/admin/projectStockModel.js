// Pure grouping, filtering, and stock-health helpers for the admin Project Stock view.
import { available, isWarehouseStock, material, siteName } from "./operations.js";

export const LOW_STOCK_THRESHOLD = 0.2;

/**
 * Classifies a single project stock allocation line as Depleted, Low, or Healthy.
 * `remaining <= 0` is Depleted; `remaining / allocated <= 20%` is Low; otherwise Healthy.
 */
export function stockHealthOf(allocated, remaining) {
  const alloc = Number(allocated ?? 0);
  const rem = Number(remaining ?? 0);
  if (!Number.isFinite(rem) || rem <= 0) return "Depleted";
  if (Number.isFinite(alloc) && alloc > 0 && rem / alloc <= LOW_STOCK_THRESHOLD) return "Low";
  return "Healthy";
}

/** Formats a numeric stock quantity without trailing floating-point noise. */
export function formatQty(value, unit = "") {
  const num = Number(value ?? 0);
  const formatted = Number.isFinite(num)
    ? num.toLocaleString("en-GB", { maximumFractionDigits: 3 })
    : "0";
  return unit ? `${formatted} ${unit}` : formatted;
}

/**
 * Resolves material metadata preferring the workspace catalog (`db.materials`)
 * before falling back to the shared material lookup.
 */
function resolveMaterial(db, code) {
  return db?.materials?.find((m) => m.code === code) ?? material(code) ?? null;
}

/**
 * Groups flat `db.stocks` project rows by project so each project appears once
 * with its materials, aggregate utilization, and stock health counts.
 *
 * When `includeEmptyProjects` is true, projects from `db.projects` that have no
 * allocations yet are also included with an empty `items` array.
 */
export function buildProjectStockGroups(db, { includeEmptyProjects = false } = {}) {
  const projects = db?.projects ?? [];
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const projectStocks = (db?.stocks ?? []).filter((s) => !isWarehouseStock(s));

  const grouped = new Map();

  const ensureGroup = (rawSiteKey) => {
    const siteKey = rawSiteKey != null && String(rawSiteKey).trim() ? String(rawSiteKey) : "Unassigned";
    if (grouped.has(siteKey)) return grouped.get(siteKey);
    const project = projectById.get(siteKey) ?? null;
    const entry = {
      site: siteKey,
      projectId: project?.numericId ?? null,
      name: project?.name || siteName(db ?? { projects }, siteKey) || siteKey,
      status: project?.status ?? null,
      location: project?.location ?? "",
      engineer: project?.engineer ?? "",
      client: project?.client ?? "",
      completion: project?.completion ?? null,
      hasProjectRecord: Boolean(project),
      items: [],
    };
    grouped.set(siteKey, entry);
    return entry;
  };

  for (const row of projectStocks) {
    const group = ensureGroup(row.site);
    const code = row.code != null ? String(row.code) : "—";
    const meta = resolveMaterial(db, code);
    const rawAlloc = Number(row.allocated ?? 0);
    const rawCons = Number(row.consumed ?? 0);
    const allocated = Number.isFinite(rawAlloc) ? rawAlloc : 0;
    const consumed = Number.isFinite(rawCons) ? rawCons : 0;
    const rawRem = available(row);
    const remaining = Number.isFinite(rawRem) ? rawRem : 0;
    const usagePct = allocated > 0 ? Math.min(100, Math.max(0, Math.round((consumed / allocated) * 100))) : 0;
    const remainingPct = allocated > 0 ? Math.min(100, Math.max(0, Math.round((remaining / allocated) * 100))) : 0;
    const health = stockHealthOf(allocated, remaining);

    group.items.push({
      key: `${group.site}:${code}`,
      site: group.site,
      code,
      name: meta?.name || code,
      unit: meta?.unit ?? "",
      allocated,
      consumed,
      remaining,
      usagePct,
      remainingPct,
      health,
    });
  }

  let emptyProjectsCount = 0;
  for (const project of projects) {
    if (!grouped.has(project.id)) {
      emptyProjectsCount += 1;
      if (includeEmptyProjects) {
        ensureGroup(project.id);
      }
    }
  }

  const groups = Array.from(grouped.values()).map((group) => {
    // Sort materials inside each project: Depleted -> Low -> Healthy, then by material name.
    const healthRank = { Depleted: 0, Low: 1, Healthy: 2 };
    const items = [...group.items].sort(
      (a, b) => healthRank[a.health] - healthRank[b.health] || a.name.localeCompare(b.name),
    );
    const lowCount = items.filter((i) => i.health === "Low").length;
    const depletedCount = items.filter((i) => i.health === "Depleted").length;
    const healthyCount = items.filter((i) => i.health === "Healthy").length;
    const attentionCount = lowCount + depletedCount;
    const avgUsagePct = items.length
      ? Math.round(items.reduce((sum, item) => sum + item.usagePct, 0) / items.length)
      : 0;
    const minRemainingPct = items.length
      ? Math.min(...items.map((item) => item.remainingPct))
      : 100;

    return {
      ...group,
      items,
      materialCount: items.length,
      lowCount,
      depletedCount,
      healthyCount,
      attentionCount,
      avgUsagePct,
      minRemainingPct,
      hasStock: items.length > 0,
    };
  });

  const stockedGroups = groups.filter((g) => g.hasStock);
  const allItems = stockedGroups.flatMap((g) => g.items);
  const summary = {
    stockedProjects: stockedGroups.length,
    totalProjects: projects.length,
    emptyProjectsCount,
    totalMaterialLines: allItems.length,
    attentionLines: allItems.filter((i) => i.health !== "Healthy").length,
    depletedLines: allItems.filter((i) => i.health === "Depleted").length,
    lowLines: allItems.filter((i) => i.health === "Low").length,
    avgUsagePct: allItems.length
      ? Math.round(allItems.reduce((sum, i) => sum + i.usagePct, 0) / allItems.length)
      : 0,
  };

  return { groups, summary };
}

/** Checks whether a material item matches a normalized lowercase search term. */
export function materialMatchesQuery(item, normalizedTerm) {
  if (!normalizedTerm) return false;
  return `${item.name} ${item.code} ${item.unit}`.toLowerCase().includes(normalizedTerm);
}

/**
 * Filters and sorts grouped project stock entries according to toolbar controls.
 */
export function filterAndSortProjectStock(
  groups,
  { query = "", status = "All statuses", health = "All stock levels", sort = "Project name (A–Z)" } = {},
) {
  const term = query.trim().toLowerCase();

  const filtered = groups
    .map((group) => {
      const projectText = [group.name, group.site, group.location, group.engineer, group.client, group.status]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      const projectMatches = !term || projectText.includes(term);
      const matchedMaterialCodes = term
        ? group.items.filter((item) => materialMatchesQuery(item, term)).map((item) => item.code)
        : [];
      const matchesSearch = projectMatches || matchedMaterialCodes.length > 0;
      const matchesStatus = status === "All statuses" || (group.status ?? "Unassigned") === status;

      let matchesHealth = true;
      if (health === "Low or depleted") {
        matchesHealth = group.attentionCount > 0;
      } else if (health === "Depleted only") {
        matchesHealth = group.depletedCount > 0;
      } else if (health === "Healthy stock") {
        matchesHealth = group.hasStock && group.attentionCount === 0;
      } else if (health === "No stock allocated") {
        matchesHealth = !group.hasStock;
      }

      if (!matchesSearch || !matchesStatus || !matchesHealth) return null;
      return {
        ...group,
        matchedMaterialCodes,
        matchedByMaterialOnly: Boolean(term) && !projectMatches && matchedMaterialCodes.length > 0,
      };
    })
    .filter(Boolean);

  const sorted = [...filtered].sort((a, b) => {
    // Always keep projects with stock ahead of empty ones unless sorting alphabetically.
    if (sort === "Most materials") {
      return b.materialCount - a.materialCount || a.name.localeCompare(b.name);
    }
    if (sort === "Lowest remaining %") {
      if (a.hasStock !== b.hasStock) return a.hasStock ? -1 : 1;
      return a.minRemainingPct - b.minRemainingPct || b.attentionCount - a.attentionCount || a.name.localeCompare(b.name);
    }
    if (sort === "Highest consumption") {
      if (a.hasStock !== b.hasStock) return a.hasStock ? -1 : 1;
      return b.avgUsagePct - a.avgUsagePct || a.name.localeCompare(b.name);
    }
    return a.name.localeCompare(b.name);
  });

  return sorted;
}
