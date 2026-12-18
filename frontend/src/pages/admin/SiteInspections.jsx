// Grouped Site Inspections view: displays each project once as an expandable card with its scheduled and completed inspections.
import { useMemo, useState } from "react";
import {
  Building2,
  CalendarDays,
  CheckCircle2,
  CircleDollarSign,
  ClipboardCheck,
  Clock,
  Layers,
  MapPin,
} from "lucide-react";
import { Badge, OpenLink, Panel, Select } from "../../components/DashboardUI";
import { Cell, ExpandAllButton, GroupCard, GroupTable, SummaryStat, SummaryStrip } from "../../components/GroupedCards";
import { formatDateTime } from "../../utils/dateFormat";
import { AssignInspectionEngineerDialog, ScheduleInspectionDialog } from "./AdminForms";
import { can, dateText, money } from "./operations";
import {
  buildProjectInspectionGroups,
  filterAndSortProjectInspections,
  inspectionMatchesQuery,
} from "./inspectionsModel";

const SORT_OPTIONS = [
  "Project name (A–Z)",
  "Next scheduled date",
  "Most inspections",
  "Highest estimated cost",
];

function InspectionSummaryStrip({ summary, statusFilter, onToggleScheduled }) {
  const scheduledActive = statusFilter === "Scheduled";
  return (
    <SummaryStrip label="Site inspections summary">
      <SummaryStat
        icon={Building2}
        value={summary.projectsWithInspections}
        label="Projects with visits"
        note={summary.totalProjects > summary.projectsWithInspections ? `of ${summary.totalProjects} total projects` : null}
      />
      <SummaryStat
        icon={ClipboardCheck}
        value={summary.totalInspections}
        label="Total inspections"
        note={`${summary.completedCount} completed`}
      />
      {summary.scheduledCount > 0 ? (
        <SummaryStat
          icon={CalendarDays}
          value={summary.scheduledCount}
          label="Scheduled visits"
          note={scheduledActive ? "Showing scheduled · select to show all" : "Upcoming audits · select to filter"}
          tone="warning"
          pressed={scheduledActive}
          onClick={onToggleScheduled}
        />
      ) : (
        <SummaryStat icon={CheckCircle2} value={0} label="Scheduled visits" note="No pending inspections" tone="healthy" />
      )}
      <SummaryStat
        icon={CircleDollarSign}
        value={money(summary.totalEstimatedCost)}
        label="Estimated total"
        note="Combined inspection estimates"
      />
    </SummaryStrip>
  );
}

function ProjectInspectionsCard({ group, expanded, onToggle, open, canOpenProject, onAssign }) {
  const matchedSet = useMemo(() => new Set(group.matchedIds ?? []), [group.matchedIds]);
  const dateHeading = group.inspections.some((si) => si.status === "Requested") ? "Preferred / scheduled" : "Scheduled";
  const metaText = [group.location, group.engineer].filter(Boolean).join(" · ");
  const headerTone = !group.hasInspections ? "empty" : group.scheduledCount > 0 ? "low" : "healthy";

  return (
    <GroupCard
      emblem={Building2}
      tone={headerTone}
      empty={!group.hasInspections}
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
        group.matchedByChildOnly && matchedSet.size > 0
          ? `Matched ${matchedSet.size} ${matchedSet.size === 1 ? "inspection" : "inspections"}`
          : null
      }
      pills={
        <>
          <span className="ad-pstock-count-pill">
            <Layers size={13} aria-hidden="true" />
            {group.inspectionCount === 0
              ? "No visits"
              : `${group.inspectionCount} ${group.inspectionCount === 1 ? "visit" : "visits"}`}
          </span>
          {group.scheduledCount > 0 && (
            <span className="ad-pstock-alert-pill" data-tone="low">
              <Clock size={13} aria-hidden="true" />
              {group.scheduledCount} scheduled
            </span>
          )}
          {group.nextVisitDate && <span className="ad-wh-capacity-tag">Next {dateText(group.nextVisitDate)}</span>}
          {group.inspections.some((si) => si.estimatedCost != null) && <span className="ad-so-price-pill">{money(group.totalEstimatedCost)}</span>}
        </>
      }
      expanded={expanded}
      onToggle={onToggle}
    >
      <div className="ad-pstock-subbar">
        <span className="ad-pstock-breakdown">
          {group.inspectionCount === 0
            ? "No site inspections scheduled for this project"
            : `${group.inspectionCount} ${group.inspectionCount === 1 ? "inspection" : "inspections"}${group.scheduledCount ? ` · ${group.scheduledCount} scheduled` : ""}${group.completedCount ? ` · ${group.completedCount} completed` : ""}`}
        </span>
        {canOpenProject && group.hasProjectRecord && (
          <OpenLink onClick={() => open("project", group.site)}>Project details</OpenLink>
        )}
      </div>

      {group.inspections.length === 0 ? (
        <p className="ad-pstock-empty-site">No site inspections have been recorded for {group.name} yet.</p>
      ) : (
        <GroupTable
          label={`Site inspections at ${group.name}`}
          headers={["Inspection", "Work requests", "Engineer", dateHeading, ["Estimated cost", true], "Status"]}
        >
          {group.inspections.map((si) => (
            <tr key={si.id} role="row" data-match={matchedSet.has(si.id) || undefined}>
              <Cell label="Inspection">
                <strong>{si.description || si.id}</strong>
                <small>{si.id}</small>
              </Cell>
              <Cell label="Work requests">{si.workRequestsText}</Cell>
              <Cell label="Engineer">{si.engineer || "—"}</Cell>
              <Cell label={si.status === "Requested" ? "Preferred date" : "Scheduled"} role="date">{si.dateTime ? formatDateTime(si.dateTime) : dateText(si.date)}</Cell>
              <Cell label="Estimated cost" numeric>{money(si.estimatedCost)}</Cell>
              <Cell label="Status" role="status">
                <Badge>{si.status}</Badge>
                {onAssign && si.status === "Requested" && si.numericId != null && (
                  <button type="button" className="ad-secondary" onClick={() => onAssign(si)}>Assign engineer</button>
                )}
              </Cell>
            </tr>
          ))}
        </GroupTable>
      )}
    </GroupCard>
  );
}

export default function SiteInspections({ db, open, profile, live, command }) {
  const [assigning, setAssigning] = useState(null);
  const [scheduling, setScheduling] = useState(false);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState(() => db.inspections?.some((si) => si.status === "Requested") ? "Requested" : "All statuses");
  const [sortBy, setSortBy] = useState("Project name (A–Z)");
  const [includeEmpty, setIncludeEmpty] = useState(false);
  const [expandedSites, setExpandedSites] = useState(() => new Set());

  const { groups, summary } = useMemo(
    () => buildProjectInspectionGroups(db, { includeEmptyProjects: includeEmpty }),
    [db, includeEmpty],
  );

  const statusOptions = useMemo(() => {
    const unique = [...new Set(groups.flatMap((g) => g.inspections.map((i) => i.status)).filter(Boolean))];
    return ["All statuses", ...unique];
  }, [groups]);

  const activeStatus = statusOptions.includes(statusFilter) ? statusFilter : "All statuses";

  const visibleGroups = useMemo(
    () => filterAndSortProjectInspections(groups, { query, status: activeStatus, sort: sortBy }),
    [groups, query, activeStatus, sortBy],
  );

  const canOpenProject = can(profile, "Projects");
  const hasFilters = Boolean(query.trim()) || activeStatus !== "All statuses" || sortBy !== "Project name (A–Z)";
  const allExpanded = visibleGroups.length > 0 && visibleGroups.every((g) => expandedSites.has(g.site));

  function handleQueryChange(next) {
    setQuery(next);
    const normalized = next.trim().toLowerCase();
    if (normalized.length < 2) return;
    const matchedSites = groups
      .filter((g) => g.inspections.some((si) => inspectionMatchesQuery(si, normalized)))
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
    setStatusFilter("All statuses");
    setSortBy("Project name (A–Z)");
  }

  return (
    <div className="ad-pstock-page">
      <InspectionSummaryStrip
        summary={summary}
        statusFilter={activeStatus}
        onToggleScheduled={() =>
          setStatusFilter((curr) => (curr === "Scheduled" ? "All statuses" : "Scheduled"))
        }
      />

      <Panel
        title="Site Inspections"
        icon={CalendarDays}
        extra={
          <div className="ad-panel-tools ad-pstock-panel-tools">
            <span className="ad-count" role="status">
              {visibleGroups.length} of {groups.length} {groups.length === 1 ? "project" : "projects"}
            </span>
            {visibleGroups.length > 1 && (
              <ExpandAllButton allExpanded={allExpanded} onClick={toggleAll} />
            )}
            {live && (
              <button type="button" className="wasla-primary" onClick={() => setScheduling(true)}>
                Schedule inspection
              </button>
            )}
          </div>
        }
      >
        <p className="wasla-note">
          {summary.requestedCount > 0 && <>{summary.requestedCount} client {summary.requestedCount === 1 ? "booking is" : "bookings are"} awaiting an engineer. </>}
          Inspections are grouped by project so each site appears once. Open any project to inspect scheduled visits, conductors, linked work requests, and cost estimates.
        </p>

        <div className="ad-filters ad-module-filters ad-pstock-filters">
          <input
            type="search"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            name="site-inspections-search"
            aria-label="Search projects, inspections, conductors, or work requests"
            placeholder="Search project, description, conductor, or work request…"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
          />
          <Select label="Filter inspection status" value={activeStatus} onChange={setStatusFilter} options={statusOptions} />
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
                <span>Include projects without inspections ({summary.emptyProjectsCount})</span>
              </label>
            ) : (
              <span>Showing filtered inspections</span>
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
                ? "No site inspections are recorded yet."
                : "No site inspections match your current search or filter."}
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
          <div className="ad-pstock-list" role="region" aria-label="Grouped site inspections">
            {visibleGroups.map((group) => (
              <ProjectInspectionsCard
                key={group.site}
                group={group}
                expanded={expandedSites.has(group.site)}
                onToggle={() => toggleSite(group.site)}
                open={open}
                canOpenProject={canOpenProject}
                onAssign={live && ["general", "super"].includes(profile.type) ? setAssigning : undefined}
              />
            ))}
          </div>
        )}
      </Panel>

      {assigning && <AssignInspectionEngineerDialog db={db} inspection={assigning} command={command} close={() => setAssigning(null)} />}
      {scheduling && <ScheduleInspectionDialog db={db} command={command} close={() => setScheduling(false)} />}
    </div>
  );
}
