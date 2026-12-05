// Pure grouping, filtering, and sorting helpers for the admin Tasks & Assignments view.
import { tasks as defaultTasks } from "./demoData.js";
import { overdue, siteName } from "./operations.js";

function workerNamesOf(task) {
  if (Array.isArray(task.workers) && task.workers.length > 0) return task.workers.filter(Boolean);
  if (task.worker) return [task.worker];
  return [];
}

/**
 * Groups tasks by project so each project appears once with its task roster,
 * overdue count, unassigned count, and completion ratio.
 */
export function buildProjectTaskGroups(db, { includeEmptyProjects = false } = {}) {
  const projects = db?.projects ?? [];
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const rawTasks = db?.tasks ?? defaultTasks;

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
      tasks: [],
    };
    grouped.set(siteKey, entry);
    return entry;
  };

  for (const task of rawTasks) {
    const siteKey = task.project ?? "Unassigned";
    const group = ensureGroup(siteKey);
    const workers = workerNamesOf(task);
    const isDone = task.status === "Completed" || Boolean(task.done);
    const isOverdue = !isDone && overdue(task);
    const isUnassigned = !isDone && workers.length === 0;

    group.tasks.push({
      ...task,
      workers,
      workerText: workers.length ? workers.join(", ") : "Unassigned",
      isDone,
      isOverdue,
      isUnassigned,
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
    // Surface overdue tasks first, then active/pending by earliest deadline, then completed.
    const tasks = [...group.tasks].sort((a, b) => {
      const rank = (t) => (t.isOverdue ? 0 : !t.isDone ? 1 : 2);
      return rank(a) - rank(b) || (a.due || "9999-99-99").localeCompare(b.due || "9999-99-99") || String(a.id).localeCompare(String(b.id));
    });
    const completedCount = tasks.filter((t) => t.isDone).length;
    const overdueCount = tasks.filter((t) => t.isOverdue).length;
    const unassignedCount = tasks.filter((t) => t.isUnassigned).length;
    const activeCount = tasks.length - completedCount;
    const completionPct = tasks.length ? Math.round((completedCount / tasks.length) * 100) : 0;
    const nextDue = tasks.find((t) => !t.isDone && t.due)?.due ?? "";

    return {
      ...group,
      tasks,
      taskCount: tasks.length,
      completedCount,
      activeCount,
      overdueCount,
      unassignedCount,
      completionPct,
      nextDue,
      hasTasks: tasks.length > 0,
    };
  });

  const allTasks = groups.flatMap((g) => g.tasks);
  const summary = {
    projectsWithTasks: groups.filter((g) => g.hasTasks).length,
    totalProjects: projects.length,
    emptyProjectsCount,
    totalTasks: allTasks.length,
    completedTasks: allTasks.filter((t) => t.isDone).length,
    activeTasks: allTasks.filter((t) => !t.isDone).length,
    overdueTasks: allTasks.filter((t) => t.isOverdue).length,
    unassignedTasks: allTasks.filter((t) => t.isUnassigned).length,
  };

  return { groups, summary };
}

export function taskMatchesQuery(task, normalizedTerm) {
  if (!normalizedTerm) return false;
  return [task.id, task.name, task.supervisor, task.workerText, task.status]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .includes(normalizedTerm);
}

export function filterAndSortProjectTasks(
  groups,
  { query = "", filter = "All tasks", sort = "Project name (A–Z)" } = {},
) {
  const term = query.trim().toLowerCase();

  const filtered = groups
    .map((group) => {
      const filteredTasks = group.tasks.filter((task) => {
        if (filter === "Overdue") return task.isOverdue;
        if (filter === "Unassigned") return task.isUnassigned;
        if (filter === "All tasks") return true;
        return task.status === filter;
      });

      if (filter !== "All tasks" && filteredTasks.length === 0) return null;

      const projectText = [group.name, group.site, group.location, group.engineer, group.status]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      const projectHit = !term || projectText.includes(term);
      const matchedTaskIds = term
        ? filteredTasks.filter((t) => taskMatchesQuery(t, term)).map((t) => t.id)
        : [];

      if (!projectHit && matchedTaskIds.length === 0) return null;

      const visibleTasks = projectHit ? filteredTasks : filteredTasks.filter((t) => matchedTaskIds.includes(t.id));
      const completedCount = visibleTasks.filter((t) => t.isDone).length;
      const activeCount = visibleTasks.length - completedCount;
      const overdueCount = visibleTasks.filter((t) => t.isOverdue).length;
      const unassignedCount = visibleTasks.filter((t) => t.isUnassigned).length;
      const completionPct = visibleTasks.length ? Math.round((completedCount / visibleTasks.length) * 100) : 0;
      const nextDue = visibleTasks.find((t) => !t.isDone && t.due)?.due ?? "";

      return {
        ...group,
        tasks: visibleTasks,
        taskCount: visibleTasks.length,
        completedCount,
        activeCount,
        overdueCount,
        unassignedCount,
        completionPct,
        nextDue,
        hasTasks: visibleTasks.length > 0,
        matchedTaskIds,
        matchedByTaskOnly: Boolean(term) && !projectHit && matchedTaskIds.length > 0,
      };
    })
    .filter(Boolean);

  return [...filtered].sort((a, b) => {
    if (sort === "Most tasks") {
      return b.taskCount - a.taskCount || a.name.localeCompare(b.name);
    }
    if (sort === "Most overdue") {
      return b.overdueCount - a.overdueCount || b.taskCount - a.taskCount || a.name.localeCompare(b.name);
    }
    if (sort === "Earliest deadline") {
      return (a.nextDue || "9999-99-99").localeCompare(b.nextDue || "9999-99-99") || a.name.localeCompare(b.name);
    }
    return a.name.localeCompare(b.name);
  });
}
