// Grouped Site Stock view for the Engineer portal: displays each Main Engineer project once as an expandable card.
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Layers,
  MapPin,
  OctagonAlert,
} from "lucide-react";
import { Badge, OpenLink, Select } from "../../components/DashboardUI";
import { Cell, ExpandAllButton, GroupCard, GroupTable, HeaderUsage, matchHint } from "../../components/GroupedCards";
import {
  buildEngineerSiteStockGroups,
  filterEngineerSiteStockGroups,
  formatQty,
} from "./engineerSiteStockModel";

const HEALTH_OPTIONS = ["All stock levels", "Low or depleted", "Healthy stock"];

function StockHealthChip({ health }) {
  const Icon = health === "Depleted" ? OctagonAlert : health === "Low" ? AlertTriangle : CheckCircle2;
  return (
    <span className="en-stock-status" data-health={health.toLowerCase()}>
      <Icon size={13} aria-hidden="true" />
      <span>{health}</span>
    </span>
  );
}

function EngineerProjectStockCard({ group, expanded, onToggle, open }) {
  const matchedSet = useMemo(() => new Set(group.matchedCodes ?? []), [group.matchedCodes]);
  const matchedNames = group.matchedByMaterialOnly
    ? group.items.filter((i) => matchedSet.has(i.code)).map((i) => i.name)
    : [];
  const tone = group.depletedCount > 0 ? "depleted" : group.lowCount > 0 ? "low" : "healthy";

  return (
    <GroupCard
      prefix="en-stock"
      emblem={Building2}
      emblemSize={17}
      tone={tone}
      title={group.name}
      tags={
        <>
          <span className="en-stock-ref">{group.ref}</span>
          {group.status && <Badge>{group.status}</Badge>}
        </>
      }
      meta={
        group.location && (
          <>
            <MapPin size={12} aria-hidden="true" />
            <span>{group.location}</span>
          </>
        )
      }
      hint={matchHint(matchedNames)}
      pills={
        <>
          <span className="en-stock-count-pill">
            <Layers size={13} aria-hidden="true" />
            {group.materialCount} {group.materialCount === 1 ? "material" : "materials"}
          </span>
          {group.depletedCount > 0 && (
            <span className="en-stock-alert-pill" data-tone="depleted">
              <OctagonAlert size={13} aria-hidden="true" />
              {group.depletedCount} depleted
            </span>
          )}
          {group.lowCount > 0 && (
            <span className="en-stock-alert-pill" data-tone="low">
              <AlertTriangle size={13} aria-hidden="true" />
              {group.lowCount} low
            </span>
          )}
          <HeaderUsage
            prefix="en-stock"
            pct={group.avgUsagePct}
            tone={tone}
            label={`Average site consumption ${group.avgUsagePct}%`}
          />
        </>
      }
      expanded={expanded}
      onToggle={onToggle}
    >
      <div className="en-stock-subbar">
        <span>
          {group.materialCount} {group.materialCount === 1 ? "material" : "materials"} allocated
          {!group.active ? " · Read-only project" : ""}
        </span>
        {group.hasProjectRecord && (
          <OpenLink onClick={() => open("projects", group.projectId)}>Project details</OpenLink>
        )}
      </div>

      <GroupTable
        prefix="en-stock"
        label={`Allocated materials at ${group.name}`}
        headers={["Material", ["Allocated", true], ["Consumed", true], ["Remaining", true], "Status", "Action"]}
      >
        {group.items.map((item) => {
          const healthTone = item.health.toLowerCase();
          return (
            <tr key={item.key} role="row" data-match={matchedSet.has(item.code) || undefined}>
              <Cell prefix="en-stock" label="Material">
                <strong>{item.name}</strong>
                <small>{item.code}{item.unit ? ` · ${item.unit}` : ""}</small>
              </Cell>
              <Cell prefix="en-stock" label="Allocated" numeric>{formatQty(item.allocated, item.unit)}</Cell>
              <Cell prefix="en-stock" label="Consumed" numeric>{formatQty(item.consumed, item.unit)}</Cell>
              <Cell prefix="en-stock" label="Remaining" numeric valueClassName="en-stock-remaining" health={healthTone}>
                {formatQty(item.remaining, item.unit)}
              </Cell>
              <Cell prefix="en-stock" label="Status">
                <StockHealthChip health={item.health} />
              </Cell>
              <Cell prefix="en-stock" label="Action" role="action">
                {group.active && item.remaining > 0 ? (
                  <OpenLink onClick={() => open("consumptionForm", `${item.projectId}:${item.code}`)}>Log consumption</OpenLink>
                ) : (
                  <span className="en-muted-cell">{group.active ? "Depleted" : "Read-only"}</span>
                )}
              </Cell>
            </tr>
          );
        })}
      </GroupTable>
    </GroupCard>
  );
}

export default function EngineerSiteStock({ stocks, assignedProjects, materials, open, singleProjectSelected = false }) {
  const [query, setQuery] = useState("");
  const [healthFilter, setHealthFilter] = useState("All stock levels");

  const groups = useMemo(
    () => buildEngineerSiteStockGroups({ stocks, assignedProjects, materials }),
    [stocks, assignedProjects, materials],
  );

  const [expandedIds, setExpandedIds] = useState(() =>
    singleProjectSelected && groups.length === 1 ? new Set([groups[0].projectId]) : new Set(),
  );

  const visibleGroups = useMemo(
    () => filterEngineerSiteStockGroups(groups, { query, health: healthFilter }),
    [groups, query, healthFilter],
  );

  const hasFilters = Boolean(query.trim()) || healthFilter !== "All stock levels";
  const allExpanded =
    visibleGroups.length > 0 && visibleGroups.every((g) => expandedIds.has(g.projectId));

  function handleQueryChange(next) {
    setQuery(next);
    const normalized = next.trim().toLowerCase();
    if (normalized.length < 2) return;
    const matched = groups
      .filter((g) => g.items.some((i) => `${i.name} ${i.code} ${i.unit}`.toLowerCase().includes(normalized)))
      .map((g) => g.projectId);
    if (matched.length > 0 && matched.length <= 5) {
      setExpandedIds((prev) => {
        const copy = new Set(prev);
        for (const id of matched) copy.add(id);
        return copy;
      });
    }
  }

  function toggleProject(id) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (allExpanded) setExpandedIds(new Set());
    else setExpandedIds(new Set(visibleGroups.map((g) => g.projectId)));
  }

  if (groups.length === 0) {
    return <p className="ad-empty">No material stock is allocated to your Main Engineer projects.</p>;
  }

  return (
    <div className="en-stock-wrap">
      <div className="ad-filters en-stock-filters">
        <input
          type="search"
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          name="engineer-site-stock-search"
          aria-label="Search assigned projects or materials"
          placeholder="Search project or material…"
          value={query}
          onChange={(e) => handleQueryChange(e.target.value)}
        />
        <Select
          label="Filter by stock level"
          value={healthFilter}
          onChange={setHealthFilter}
          options={HEALTH_OPTIONS}
        />
        {visibleGroups.length > 1 && (
          <ExpandAllButton className="en-stock-expand-all" allExpanded={allExpanded} onClick={toggleAll} />
        )}
        {hasFilters && (
          <button
            type="button"
            className="wasla-link"
            onClick={() => {
              setQuery("");
              setHealthFilter("All stock levels");
            }}
          >
            Clear filters
          </button>
        )}
      </div>

      {visibleGroups.length === 0 ? (
        <p className="ad-empty">No project stock matches your search or filter.</p>
      ) : (
        <div className="en-stock-list" role="region" aria-label="Grouped site stock">
          {visibleGroups.map((group) => (
            <EngineerProjectStockCard
              key={group.projectId}
              group={group}
              expanded={expandedIds.has(group.projectId)}
              onToggle={() => toggleProject(group.projectId)}
              open={open}
            />
          ))}
        </div>
      )}
    </div>
  );
}
