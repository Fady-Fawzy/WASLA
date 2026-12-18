// Grouped Project Stock view: displays each project once as an expandable card with its allocated materials.
import { useMemo, useState } from "react";
import { AlertTriangle, Boxes, Building2, CheckCircle2, Layers, MapPin, OctagonAlert, TrendingUp } from "lucide-react";
import { Badge, OpenLink, Panel, Select } from "../../components/DashboardUI";
import { can } from "./operations";
import {
  Cell,
  ExpandAllButton,
  GroupCard,
  GroupTable,
  HeaderUsage,
  SummaryStat,
  SummaryStrip,
  UsageBar,
  matchHint,
} from "../../components/GroupedCards";
import {
  buildProjectStockGroups,
  filterAndSortProjectStock,
  formatQty,
  materialMatchesQuery,
} from "./projectStockModel";

const HEALTH_OPTIONS = [
  "All stock levels",
  "Low or depleted",
  "Depleted only",
  "Healthy stock",
];

const SORT_OPTIONS = [
  "Project name (A–Z)",
  "Most materials",
  "Lowest remaining %",
  "Highest consumption",
];

function HealthChip({ health }) {
  const Icon = health === "Depleted" ? OctagonAlert : health === "Low" ? AlertTriangle : CheckCircle2;
  return (
    <span className="ad-pstock-status" data-health={health.toLowerCase()}>
      <Icon size={13} aria-hidden="true" />
      <span>{health}</span>
    </span>
  );
}

function StockSummaryStrip({ summary, healthFilter, onToggleAttention }) {
  const attentionActive = healthFilter === "Low or depleted";
  const attentionNote = [
    summary.depletedLines ? `${summary.depletedLines} depleted` : "",
    summary.lowLines ? `${summary.lowLines} low` : "",
  ].filter(Boolean).join(" · ");

  return (
    <SummaryStrip label="Project stock summary">
      <SummaryStat
        icon={Building2}
        value={summary.stockedProjects}
        label="Projects with stock"
        note={summary.totalProjects > summary.stockedProjects ? `of ${summary.totalProjects} total projects` : null}
      />
      <SummaryStat icon={Boxes} value={summary.totalMaterialLines} label="Material allocations" note="Across active site balances" />
      {summary.attentionLines > 0 ? (
        <SummaryStat
          icon={AlertTriangle}
          value={summary.attentionLines}
          label="Low or depleted"
          note={attentionActive ? "Showing attention items · select to show all" : `${attentionNote} · select to filter`}
          tone={summary.depletedLines > 0 ? "danger" : "warning"}
          pressed={attentionActive}
          onClick={onToggleAttention}
        />
      ) : (
        <SummaryStat icon={CheckCircle2} value={0} label="Low or depleted" note="All project balances healthy" tone="healthy" />
      )}
      <SummaryStat icon={TrendingUp} value={`${summary.avgUsagePct}%`} label="Average utilization" note="Consumed vs. allocated" />
    </SummaryStrip>
  );
}

function ProjectStockCard({ group, expanded, onToggle, open, canOpenProject }) {
  const matchedSet = useMemo(() => new Set(group.matchedMaterialCodes ?? []), [group.matchedMaterialCodes]);
  const matchedNames = group.matchedByMaterialOnly
    ? group.items.filter((i) => matchedSet.has(i.code)).map((i) => i.name)
    : [];
  const metaText = [group.location, group.engineer].filter(Boolean).join(" · ");
  const headerTone = group.depletedCount > 0 ? "depleted" : group.lowCount > 0 ? "low" : "healthy";

  const breakdownParts = [];
  if (group.materialCount === 0) {
    breakdownParts.push("No materials allocated yet");
  } else {
    breakdownParts.push(`${group.materialCount} ${group.materialCount === 1 ? "material" : "materials"} allocated`);
    if (group.depletedCount > 0) breakdownParts.push(`${group.depletedCount} depleted`);
    if (group.lowCount > 0) breakdownParts.push(`${group.lowCount} low`);
    if (group.healthyCount > 0 && group.attentionCount > 0) breakdownParts.push(`${group.healthyCount} healthy`);
  }

  return (
    <GroupCard
      emblem={Building2}
      tone={group.hasStock ? headerTone : "empty"}
      empty={!group.hasStock}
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
      hint={matchHint(matchedNames)}
      pills={
        <>
          <span className="ad-pstock-count-pill">
            <Layers size={13} aria-hidden="true" />
            {group.materialCount === 0
              ? "No stock"
              : `${group.materialCount} ${group.materialCount === 1 ? "material" : "materials"}`}
          </span>
          {group.depletedCount > 0 && (
            <span className="ad-pstock-alert-pill" data-tone="depleted">
              <OctagonAlert size={13} aria-hidden="true" />
              {group.depletedCount} depleted
            </span>
          )}
          {group.lowCount > 0 && (
            <span className="ad-pstock-alert-pill" data-tone="low">
              <AlertTriangle size={13} aria-hidden="true" />
              {group.lowCount} low
            </span>
          )}
          {group.hasStock && (
            <HeaderUsage pct={group.avgUsagePct} tone={headerTone} label={`Average site consumption ${group.avgUsagePct}%`} />
          )}
        </>
      }
      expanded={expanded}
      onToggle={onToggle}
    >
      <div className="ad-pstock-subbar">
        <span className="ad-pstock-breakdown">{breakdownParts.join(" · ")}</span>
        {canOpenProject && group.hasProjectRecord && (
          <OpenLink onClick={() => open("project", group.site)}>Project details</OpenLink>
        )}
      </div>

      {group.items.length === 0 ? (
        <p className="ad-pstock-empty-site">No material balances have been allocated to {group.name} yet.</p>
      ) : (
        <GroupTable
          label={`Allocated materials at ${group.name}`}
          headers={["Material", ["Allocated", true], ["Consumed", true], ["Remaining", true], "Usage", "Status"]}
        >
          {group.items.map((item) => (
            <tr key={item.key} role="row" data-match={matchedSet.has(item.code) || undefined}>
              <Cell label="Material">
                <OpenLink onClick={() => open("material", item.code)}>{item.name}</OpenLink>
                <small>{item.code}{item.unit ? ` · ${item.unit}` : ""}</small>
              </Cell>
              <Cell label="Allocated" numeric>{formatQty(item.allocated, item.unit)}</Cell>
              <Cell label="Consumed" numeric>{formatQty(item.consumed, item.unit)}</Cell>
              <Cell label="Remaining" numeric valueClassName="ad-pstock-remaining" health={item.health.toLowerCase()}>
                {formatQty(item.remaining, item.unit)}
              </Cell>
              <Cell label="Usage">
                <UsageBar pct={item.usagePct} health={item.health} label={`${item.name}: ${item.usagePct}% consumed`} />
              </Cell>
              <Cell label="Status">
                <HealthChip health={item.health} />
              </Cell>
            </tr>
          ))}
        </GroupTable>
      )}
    </GroupCard>
  );
}

export default function ProjectStock({ db, open, profile }) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [healthFilter, setHealthFilter] = useState("All stock levels");
  const [sortBy, setSortBy] = useState("Project name (A–Z)");
  const [showEmptyProjects, setShowEmptyProjects] = useState(false);
  const [expandedSites, setExpandedSites] = useState(() => new Set());

  const { groups, summary } = useMemo(
    () => buildProjectStockGroups(db, { includeEmptyProjects: showEmptyProjects }),
    [db, showEmptyProjects],
  );

  const statusOptions = useMemo(() => {
    const unique = [...new Set(groups.map((g) => g.status).filter(Boolean))];
    return ["All statuses", ...unique];
  }, [groups]);

  const healthOptions = useMemo(
    () => (showEmptyProjects ? [...HEALTH_OPTIONS, "No stock allocated"] : HEALTH_OPTIONS),
    [showEmptyProjects],
  );

  const activeStatus = statusOptions.includes(statusFilter) ? statusFilter : "All statuses";
  const activeHealth = healthOptions.includes(healthFilter) ? healthFilter : "All stock levels";

  const visibleGroups = useMemo(
    () =>
      filterAndSortProjectStock(groups, {
        query,
        status: activeStatus,
        health: activeHealth,
        sort: sortBy,
      }),
    [groups, query, activeStatus, activeHealth, sortBy],
  );

  const canOpenProject = can(profile, "Projects");
  const hasActiveFilters =
    Boolean(query.trim()) ||
    activeStatus !== "All statuses" ||
    activeHealth !== "All stock levels" ||
    sortBy !== "Project name (A–Z)";

  const allExpanded =
    visibleGroups.length > 0 && visibleGroups.every((group) => expandedSites.has(group.site));

  function handleQueryChange(nextQuery) {
    setQuery(nextQuery);
    const normalized = nextQuery.trim().toLowerCase();
    if (normalized.length < 2) return;
    // Auto-expand focused project matches when searching materials without opening dozens on broad queries.
    const matchedSites = groups
      .filter((g) => g.items.some((item) => materialMatchesQuery(item, normalized)))
      .map((g) => g.site);
    if (matchedSites.length > 0 && matchedSites.length <= 5) {
      setExpandedSites((prev) => {
        const next = new Set(prev);
        for (const site of matchedSites) next.add(site);
        return next;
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

  function toggleAllVisible() {
    if (allExpanded) {
      setExpandedSites(new Set());
    } else {
      setExpandedSites(new Set(visibleGroups.map((g) => g.site)));
    }
  }

  function clearFilters() {
    setQuery("");
    setStatusFilter("All statuses");
    setHealthFilter("All stock levels");
    setSortBy("Project name (A–Z)");
  }

  function toggleEmptyProjects() {
    const next = !showEmptyProjects;
    setShowEmptyProjects(next);
    if (!next && healthFilter === "No stock allocated") {
      setHealthFilter("All stock levels");
    }
  }

  return (
    <div className="ad-pstock-page">
      <StockSummaryStrip
        summary={summary}
        healthFilter={activeHealth}
        onToggleAttention={() =>
          setHealthFilter((curr) => (curr === "Low or depleted" ? "All stock levels" : "Low or depleted"))
        }
      />

      <Panel
        title="Projects & allocated stock"
        icon={Boxes}
        extra={
          <div className="ad-panel-tools ad-pstock-panel-tools">
            <span className="ad-count" role="status">
              {visibleGroups.length} of {groups.length} {groups.length === 1 ? "project" : "projects"}
            </span>
            {visibleGroups.length > 1 && (
              <ExpandAllButton allExpanded={allExpanded} onClick={toggleAllVisible} />
            )}
          </div>
        }
      >
        <p className="wasla-note">
          Each project appears once. Select any project to inspect its allocated materials, consumption progress, and remaining site balance.
        </p>

        <div className="ad-filters ad-module-filters ad-pstock-filters">
          <input
            type="search"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            name="project-stock-search"
            aria-label="Search projects or materials"
            placeholder="Search project, reference, location, or material…"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
          />
          <Select
            label="Project status"
            value={activeStatus}
            onChange={setStatusFilter}
            options={statusOptions}
          />
          <Select
            label="Stock level"
            value={activeHealth}
            onChange={setHealthFilter}
            options={healthOptions}
          />
          <Select
            label="Sort projects"
            value={sortBy}
            onChange={setSortBy}
            options={SORT_OPTIONS}
          />
        </div>

        {(summary.emptyProjectsCount > 0 || hasActiveFilters) && (
          <div className="ad-pstock-toolbar-meta">
            {summary.emptyProjectsCount > 0 && (
              <label className="ad-pstock-toggle">
                <input
                  type="checkbox"
                  checked={showEmptyProjects}
                  onChange={toggleEmptyProjects}
                />
                <span>
                  Include projects without stock ({summary.emptyProjectsCount})
                </span>
              </label>
            )}
            {hasActiveFilters && (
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
                ? "No materials are currently allocated to any project."
                : "No projects match your current search or filters."}
            </p>
            <div className="ad-pstock-empty-actions">
              {hasActiveFilters && (
                <button type="button" className="ad-secondary" onClick={clearFilters}>
                  Clear filters
                </button>
              )}
              {groups.length === 0 && summary.emptyProjectsCount > 0 && !showEmptyProjects && (
                <button type="button" className="ad-secondary" onClick={toggleEmptyProjects}>
                  Show projects without stock ({summary.emptyProjectsCount})
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="ad-pstock-list" role="region" aria-label="Grouped project stock">
            {visibleGroups.map((group) => (
              <ProjectStockCard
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
    </div>
  );
}
