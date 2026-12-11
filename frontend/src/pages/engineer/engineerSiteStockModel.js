// Pure grouping and filtering helpers for the Engineer portal's Site Stock view.
import { engineerPolicy } from "./engineerState.js";
import { formatQty, stockHealthOf } from "../admin/projectStockModel.js";
import { deriveDisplayRef } from "../../services/api/mappers.js";

function materialMeta(materials, code) {
  return (materials ?? []).find((m) => m.code === code) ?? null;
}

/**
 * Groups Engineer site stock entries by project so each assigned project appears once
 * with its materials, stock health counts, and active/read-only consumption status.
 */
export function buildEngineerSiteStockGroups({ stocks = [], assignedProjects = [], materials = [] } = {}) {
  const projectMap = new Map((assignedProjects ?? []).map((p) => [p.id, p]));
  const grouped = new Map();

  for (const row of stocks ?? []) {
    const pid = row.projectId;
    if (!grouped.has(pid)) {
      const project = projectMap.get(pid) ?? null;
      const ref = project?.displayRef || deriveDisplayRef("PR", pid);
      grouped.set(pid, {
        projectId: pid,
        ref,
        name: project?.name || ref,
        status: project?.status ?? null,
        location: project?.location ?? "",
        active: engineerPolicy.isProjectActive(project),
        hasProjectRecord: Boolean(project),
        items: [],
      });
    }

    const group = grouped.get(pid);
    const code = row.materialCode != null ? String(row.materialCode) : "—";
    const meta = materialMeta(materials, code);
    const rawAlloc = Number(row.allocatedQuantity ?? 0);
    const rawCons = Number(row.consumedQuantity ?? 0);
    const allocated = Number.isFinite(rawAlloc) ? rawAlloc : 0;
    const consumed = Number.isFinite(rawCons) ? rawCons : 0;
    const rawRem = row.remainingQuantity != null
      ? Number(row.remainingQuantity)
      : Number(Math.max(0, allocated - consumed).toFixed(3));
    const remaining = Number.isFinite(rawRem) ? rawRem : 0;
    const usagePct = allocated > 0 ? Math.min(100, Math.max(0, Math.round((consumed / allocated) * 100))) : 0;
    const health = stockHealthOf(allocated, remaining);

    group.items.push({
      key: `${pid}:${code}`,
      projectId: pid,
      code,
      name: row.materialName || meta?.name || code,
      unit: row.unit || meta?.unitOfMeasure || "",
      allocated,
      consumed,
      remaining,
      usagePct,
      health,
    });
  }

  const healthRank = { Depleted: 0, Low: 1, Healthy: 2 };
  return Array.from(grouped.values())
    .map((group) => {
      const items = [...group.items].sort(
        (a, b) => healthRank[a.health] - healthRank[b.health] || a.name.localeCompare(b.name),
      );
      const lowCount = items.filter((i) => i.health === "Low").length;
      const depletedCount = items.filter((i) => i.health === "Depleted").length;
      const avgUsagePct = items.length
        ? Math.round(items.reduce((sum, item) => sum + item.usagePct, 0) / items.length)
        : 0;

      return {
        ...group,
        items,
        materialCount: items.length,
        lowCount,
        depletedCount,
        attentionCount: lowCount + depletedCount,
        avgUsagePct,
      };
    })
    .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
}

export function filterEngineerSiteStockGroups(groups, { query = "", health = "All stock levels" } = {}) {
  const term = query.trim().toLowerCase();
  return groups
    .map((group) => {
      const projectText = [group.name, group.ref, group.location, group.status]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      const projectHit = !term || projectText.includes(term);
      const matchedCodes = term
        ? group.items
            .filter((item) => `${item.name} ${item.code} ${item.unit}`.toLowerCase().includes(term))
            .map((item) => item.code)
        : [];
      if (!projectHit && matchedCodes.length === 0) return null;

      if (health === "Low or depleted" && group.attentionCount === 0) return null;
      if (health === "Healthy stock" && group.attentionCount > 0) return null;

      return {
        ...group,
        matchedCodes,
        matchedByMaterialOnly: Boolean(term) && !projectHit && matchedCodes.length > 0,
      };
    })
    .filter(Boolean);
}

export { formatQty };
