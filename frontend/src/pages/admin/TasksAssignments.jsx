// Grouped Tasks & Assignments view: displays each project once as an expandable card with its tasks and worker assignments.
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ClipboardList,
  Layers,
  MapPin,
  OctagonAlert,
  UserX,
} from "lucide-react";
import { Badge, DueDate, OpenLink, Panel, Select } from "../../components/DashboardUI";
import { Cell, ExpandAllButton, GroupCard, GroupTable, HeaderUsage, SummaryStat, SummaryStrip } from "../../components/GroupedCards";
import { AssignWorkerDialog } from "./AdminForms";
import { can, dateText } from "./operations";
import {
  buildProjectTaskGroups,
  filterAndSortProjectTasks,
  taskMatchesQuery,
} from "./tasksModel";

const SORT_OPTIONS = [
  "Project name (A–Z)",
  "Most tasks",
  "Most overdue",
  "Earliest deadline",
];

function TaskSummaryStrip({ summary, filter, onToggleFilter }) {
  const overdueActive = filter === "Overdue";
  const unassignedActive = filter === "Unassigned";
  return (
    <SummaryStrip label="Tasks summary">
      <SummaryStat
        icon={Building2}
        value={summary.projectsWithTasks}
        label="Projects with tasks"
        note={summary.totalProjects > summary.projectsWithTasks ? `of ${summary.totalProjects} total projects` : null}
      />
      <SummaryStat
        icon={ClipboardList}
        value={summary.totalTasks}
        label="Total tasks"
        note={`${summary.activeTasks} active · ${summary.completedTasks} completed`}
      />
      {summary.overdueTasks > 0 ? (
        <SummaryStat
          icon={OctagonAlert}
          value={summary.overdueTasks}
          label="Overdue tasks"
          note={overdueActive ? "Showing overdue tasks · select to show all" : "Past deadline · select to filter"}
          tone="danger"
          pressed={overdueActive}
          onClick={() => onToggleFilter("Overdue")}
        />
      ) : (
        <SummaryStat icon={CheckCircle2} value={0} label="Overdue tasks" note="All active tasks on schedule" tone="healthy" />
      )}
      {summary.unassignedTasks > 0 ? (
        <SummaryStat
          icon={UserX}
          value={summary.unassignedTasks}
          label="Unassigned tasks"
          note={unassignedActive ? "Showing unassigned · select to show all" : "Needs worker · select to filter"}
          tone="warning"
          pressed={unassignedActive}
          onClick={() => onToggleFilter("Unassigned")}
        />
      ) : (
        <SummaryStat icon={CheckCircle2} value={0} label="Unassigned tasks" note="Every active task has a worker" tone="healthy" />
      )}
    </SummaryStrip>
  );
}

function ProjectTasksCard({ group, expanded, onToggle, open, canOpenProject }) {
  const matchedSet = useMemo(() => new Set(group.matchedTaskIds ?? []), [group.matchedTaskIds]);
  const metaText = [group.location, group.engineer].filter(Boolean).join(" · ");
  const headerTone = !group.hasTasks
    ? "empty"
    : group.overdueCount > 0
      ? "depleted"
      : group.unassignedCount > 0
        ? "low"
        : "healthy";

  return (
    <GroupCard
      emblem={Building2}
      tone={headerTone}
      empty={!group.hasTasks}
      title={group.name}
      tags={
        <>
          <span className="ad-pstock-ref">{group.site}</span>
          {group.status && <Badge>{group.status}</Badge>}
        </>
      }
      meta={
        metaText && (
          <>
            <MapPin size={12} aria-hidden="true" />
            <span>{metaText}</span>
          </>
        )
      }
      hint={
        group.matchedByTaskOnly && matchedSet.size > 0
          ? `Matched ${matchedSet.size} ${matchedSet.size === 1 ? "task" : "tasks"}`
          : null
      }
      pills={
        <>
          <span className="ad-pstock-count-pill">
            <Layers size={13} aria-hidden="true" />
            {group.taskCount === 0 ? "No tasks" : `${group.taskCount} ${group.taskCount === 1 ? "task" : "tasks"}`}
          </span>
          {group.overdueCount > 0 && (
            <span className="ad-pstock-alert-pill" data-tone="depleted">
              <OctagonAlert size={13} aria-hidden="true" />
              {group.overdueCount} overdue
            </span>
          )}
          {group.unassignedCount > 0 && (
            <span className="ad-pstock-alert-pill" data-tone="low">
              <AlertTriangle size={13} aria-hidden="true" />
              {group.unassignedCount} unassigned
            </span>
          )}
          {group.hasTasks && (
            <HeaderUsage
              pct={group.completionPct}
              label={`Task completion ${group.completionPct}%`}
              text={`${group.completionPct}% done`}
            />
          )}
        </>
      }
      expanded={expanded}
      onToggle={onToggle}
    >
      <div className="ad-pstock-subbar">
        <span className="ad-pstock-breakdown">
          {group.taskCount === 0
            ? "No tasks recorded for this project yet"
            : `${group.taskCount} ${group.taskCount === 1 ? "task" : "tasks"} · ${group.completedCount} completed${group.overdueCount ? ` · ${group.overdueCount} overdue` : ""}${group.unassignedCount ? ` · ${group.unassignedCount} unassigned` : ""}`}
        </span>
        {canOpenProject && group.hasProjectRecord && (
          <OpenLink onClick={() => open("project", group.site)}>Project details</OpenLink>
        )}
      </div>

      {group.tasks.length === 0 ? (
        <p className="ad-pstock-empty-site">No tasks have been created for {group.name} yet.</p>
      ) : (
        <GroupTable
          label={`Tasks at ${group.name}`}
          headers={["Task", "Supervisor", "Worker", "Status", "Assigned", "Deadline"]}
        >
          {group.tasks.map((task) => (
            <tr key={task.id} role="row" data-match={matchedSet.has(task.id) || undefined}>
              <Cell label="Task">
                <strong>{task.name}</strong>
                <small>{task.id}</small>
              </Cell>
              <Cell label="Supervisor">{task.supervisor || "—"}</Cell>
              <Cell label="Worker">
                {task.isUnassigned ? (
                  <span className="ad-pstock-status" data-health="low">Unassigned</span>
                ) : (
                  task.workerText
                )}
              </Cell>
              <Cell label="Status" role="status">
                <Badge>{task.status}</Badge>
              </Cell>
              <Cell label="Assigned" role="date">{task.assigned ? dateText(task.assigned) : "—"}</Cell>
              <Cell label="Deadline" role="date">
                {task.isDone ? dateText(task.due) : task.due ? <DueDate value={task.due} /> : "—"}
              </Cell>
            </tr>
          ))}
        </GroupTable>
      )}
    </GroupCard>
  );
}

export default function TasksAssignments({ db, open, profile, live, command }) {
  const [assigning, setAssigning] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All tasks");
  const [sortBy, setSortBy] = useState("Project name (A–Z)");
  const [includeEmpty, setIncludeEmpty] = useState(false);
  const [expandedSites, setExpandedSites] = useState(() => new Set());

  const { groups, summary } = useMemo(
    () => buildProjectTaskGroups(db, { includeEmptyProjects: includeEmpty }),
    [db, includeEmpty],
  );

  const filterOptions = useMemo(() => {
    const statuses = [...new Set(groups.flatMap((g) => g.tasks.map((t) => t.status)).filter(Boolean))];
    return ["All tasks", "Overdue", "Unassigned", ...statuses];
  }, [groups]);

  const activeFilter = filterOptions.includes(filter) ? filter : "All tasks";

  const visibleGroups = useMemo(
    () => filterAndSortProjectTasks(groups, { query, filter: activeFilter, sort: sortBy }),
    [groups, query, activeFilter, sortBy],
  );

  const canOpenProject = can(profile, "Projects");
  const hasFilters = Boolean(query.trim()) || activeFilter !== "All tasks" || sortBy !== "Project name (A–Z)";
  const allExpanded = visibleGroups.length > 0 && visibleGroups.every((g) => expandedSites.has(g.site));

  function handleQueryChange(next) {
    setQuery(next);
    const normalized = next.trim().toLowerCase();
    if (normalized.length < 2) return;
    const matchedSites = groups
      .filter((g) => g.tasks.some((t) => taskMatchesQuery(t, normalized)))
      .map((g) => g.site);
    if (matchedSites.length > 0 && matchedSites.length <= 5) {
      setExpandedSites((prev) => {
        const copy = new Set(prev);
        for (const site of matchedSites) copy.add(site);
        return copy;
      });
    }
  }

  function toggleSite(site) {
    setExpandedSites((prev) => {
      const next = new Set(prev);
      if (next.has(site)) next.delete(site);
      else next.add(site);
      return next;
    });
  }

  function toggleAll() {
    if (allExpanded) setExpandedSites(new Set());
    else setExpandedSites(new Set(visibleGroups.map((g) => g.site)));
  }

  function clearFilters() {
    setQuery("");
    setFilter("All tasks");
    setSortBy("Project name (A–Z)");
  }

  return (
    <div className="ad-pstock-page">
      <TaskSummaryStrip
        summary={summary}
        filter={activeFilter}
        onToggleFilter={(target) => setFilter((curr) => (curr === target ? "All tasks" : target))}
      />

      <Panel
        title="Tasks & Assignments"
        icon={ClipboardList}
        extra={
          <div className="ad-panel-tools ad-pstock-panel-tools">
            <span className="ad-count" role="status">
              {visibleGroups.length} of {groups.length} {groups.length === 1 ? "project" : "projects"}
            </span>
            {visibleGroups.length > 1 && (
              <ExpandAllButton allExpanded={allExpanded} onClick={toggleAll} />
            )}
            {live && (
              <button type="button" className="wasla-primary" onClick={() => setAssigning(true)}>
                Assign worker
              </button>
            )}
          </div>
        }
      >
        <p className="wasla-note">
          Tasks are grouped by project so each site appears once. Open any project to inspect supervisors, assigned workers, and deadlines.
        </p>

        <div className="ad-filters ad-module-filters ad-pstock-filters">
          <input
            type="search"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            name="tasks-assignments-search"
            aria-label="Search projects, tasks, supervisors, or workers"
            placeholder="Search project, task, supervisor, or worker…"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
          />
          <Select label="Filter tasks" value={activeFilter} onChange={setFilter} options={filterOptions} />
          <Select label="Sort projects" value={sortBy} onChange={setSortBy} options={SORT_OPTIONS} />
        </div>

        {(summary.emptyProjectsCount > 0 || hasFilters) && (
          <div className="ad-pstock-toolbar-meta">
            {summary.emptyProjectsCount > 0 ? (
              <label className="ad-pstock-toggle">
                <input
                  type="checkbox"
                  checked={includeEmpty}
                  onChange={() => setIncludeEmpty((v) => !v)}
                />
                <span>Include projects without tasks ({summary.emptyProjectsCount})</span>
              </label>
            ) : (
              <span>Showing filtered tasks</span>
            )}
            {hasFilters && (
              <button type="button" className="wasla-link" onClick={clearFilters}>
                Clear filters
              </button>
            )}
          </div>
        )}

        {visibleGroups.length === 0 ? (
          <div className="ad-empty ad-pstock-empty">
            <p>
              {groups.length === 0
                ? "No project tasks are recorded yet."
                : "No project tasks match your current search or filter."}
            </p>
            {hasFilters && (
              <div className="ad-pstock-empty-actions">
                <button type="button" className="ad-secondary" onClick={clearFilters}>
                  Clear filters
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="ad-pstock-list" role="region" aria-label="Grouped project tasks">
            {visibleGroups.map((group) => (
              <ProjectTasksCard
                key={group.site}
                group={group}
                expanded={expandedSites.has(group.site)}
                onToggle={() => toggleSite(group.site)}
                open={open}
                canOpenProject={canOpenProject}
              />
            ))}
          </div>
        )}
      </Panel>

      {assigning && <AssignWorkerDialog db={db} command={command} close={() => setAssigning(false)} />}
    </div>
  );
}
