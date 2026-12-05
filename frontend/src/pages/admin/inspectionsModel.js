// Pure grouping, filtering, and sorting helpers for the admin Site Inspections view.
import { inspections as defaultInspections } from "./demoData.js";
import { siteName } from "./operations.js";

function workRequestsOf(si) {
  if (si.linkedRequests?.length) {
    return si.linkedRequests.map((wr) => [wr.ref, wr.title, wr.client].filter(Boolean).join(" · "));
  }
  if (Array.isArray(si.workRequests) && si.workRequests.length > 0) return si.workRequests;
  if (si.workRequestId) return [si.workRequestId];
  return [];
}

/**
 * Groups site inspections by project so each project appears once with its
 * scheduled/completed visits, work request links, and estimated cost totals.
 */
export function buildProjectInspectionGroups(db, { includeEmptyProjects = false } = {}) {
  const projects = db?.projects ?? [];
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const rawInspections = db?.inspections ?? defaultInspections;

  const grouped = new Map();
  const ensureGroup = (siteKey) => {
    if (grouped.has(siteKey)) return grouped.get(siteKey);
    const project = projectById.get(siteKey) ?? null;
    const entry = {
      site: siteKey,
      name: project?.name ?? siteName(db ?? { projects }, siteKey),
      status: project?.status ?? null,
      location: project?.location ?? "",
      engineer: project?.engineer ?? "",
      hasProjectRecord: Boolean(project),
      inspections: [],
    };
    grouped.set(siteKey, entry);
    return entry;
  };

  for (const si of rawInspections) {
    const siteKey = si.project ?? "Unassigned";
    const group = ensureGroup(siteKey);
    const links = workRequestsOf(si);
    const rawCost = si.estimatedCost == null ? null : Number(si.estimatedCost);
    const estimatedCost = Number.isFinite(rawCost) ? rawCost : null;

    group.inspections.push({
      ...si,
      workRequestLinks: links,
      workRequestsText: links.join(", ") || "—",
      estimatedCost,
      isScheduled: si.status === "Scheduled",
      isCompleted: si.status === "Completed",
    });
  }

  let emptyProjectsCount = 0;
  for (const project of projects) {
    if (!grouped.has(project.id)) {
      emptyProjectsCount += 1;
      if (includeEmptyProjects) ensureGroup(project.id);
    }
  }

  const groups = Array.from(grouped.values()).map((group) => {
    // Surface Scheduled visits first by earliest date, then Completed/others newest first.
    const inspections = [...group.inspections].sort((a, b) => {
      const rank = (i) => (i.isScheduled ? 0 : i.isCompleted ? 1 : 2);
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      if (a.isScheduled) return (a.date || "9999-99-99").localeCompare(b.date || "9999-99-99");
      return (b.date || "").localeCompare(a.date || "");
    });
    const scheduledCount = inspections.filter((i) => i.isScheduled).length;
    const completedCount = inspections.filter((i) => i.isCompleted).length;
    const totalEstimatedCost = Number(inspections.reduce((sum, i) => sum + i.estimatedCost, 0).toFixed(2));
    const nextVisitDate = inspections.find((i) => i.isScheduled && i.date)?.date ?? "";

    return {
      ...group,
      inspections,
      inspectionCount: inspections.length,
      scheduledCount,
      completedCount,
      totalEstimatedCost,
      nextVisitDate,
      hasInspections: inspections.length > 0,
    };
  });

  const allInspections = groups.flatMap((g) => g.inspections);
  const summary = {
    projectsWithInspections: groups.filter((g) => g.hasInspections && g.hasProjectRecord).length,
    totalProjects: projects.length,
    emptyProjectsCount,
    totalInspections: allInspections.length,
    requestedCount: allInspections.filter((i) => i.status === "Requested").length,
    scheduledCount: allInspections.filter((i) => i.isScheduled).length,
    completedCount: allInspections.filter((i) => i.isCompleted).length,
    totalEstimatedCost: Number(allInspections.reduce((sum, i) => sum + i.estimatedCost, 0).toFixed(2)),
  };

  return { groups, summary };
}

export function inspectionMatchesQuery(si, normalizedTerm) {
  if (!normalizedTerm) return false;
  return [si.id, si.description, si.engineer, si.workRequestsText, si.status]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .includes(normalizedTerm);
}

export function filterAndSortProjectInspections(
  groups,
  { query = "", status = "All statuses", sort = "Project name (A–Z)" } = {},
) {
  const term = query.trim().toLowerCase();

  const filtered = groups
    .map((group) => {
      const statusMatching =
        status === "All statuses"
          ? group.inspections
          : group.inspections.filter((si) => si.status === status);

      if (status !== "All statuses" && statusMatching.length === 0) return null;

      const projectText = [group.name, group.site, group.location, group.engineer, group.status]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      const projectHit = !term || projectText.includes(term);
      const matchedIds = term
        ? statusMatching.filter((si) => inspectionMatchesQuery(si, term)).map((si) => si.id)
        : [];

      if (!projectHit && matchedIds.length === 0) return null;

      const visibleInspections = projectHit
        ? statusMatching
        : statusMatching.filter((si) => matchedIds.includes(si.id));
      const scheduledCount = visibleInspections.filter((i) => i.isScheduled).length;
      const completedCount = visibleInspections.filter((i) => i.isCompleted).length;
      const totalEstimatedCost = Number(visibleInspections.reduce((sum, i) => sum + i.estimatedCost, 0).toFixed(2));
      const nextVisitDate = visibleInspections.find((i) => i.isScheduled && i.date)?.date ?? "";

      return {
        ...group,
        inspections: visibleInspections,
        inspectionCount: visibleInspections.length,
        scheduledCount,
        completedCount,
        totalEstimatedCost,
        nextVisitDate,
        hasInspections: visibleInspections.length > 0,
        matchedIds,
        matchedByChildOnly: Boolean(term) && !projectHit && matchedIds.length > 0,
      };
    })
    .filter(Boolean);

  return [...filtered].sort((a, b) => {
    if (sort === "Next scheduled date") {
      return (a.nextVisitDate || "9999-99-99").localeCompare(b.nextVisitDate || "9999-99-99") || a.name.localeCompare(b.name);
    }
    if (sort === "Most inspections") {
      return b.inspectionCount - a.inspectionCount || a.name.localeCompare(b.name);
    }
    if (sort === "Highest estimated cost") {
      return b.totalEstimatedCost - a.totalEstimatedCost || a.name.localeCompare(b.name);
    }
    return a.name.localeCompare(b.name);
  });
}
