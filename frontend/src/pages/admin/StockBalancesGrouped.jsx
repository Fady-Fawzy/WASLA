// Grouped Stock Balances tab for the Admin Overview Inventory panel.
// Separates Warehouses and Projects into non-duplicated collapsible cards while preserving live AnimatedNumber updates.
import { useMemo, useState } from "react";
import { Link } from "react-router";
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Layers,
  OctagonAlert,
  Warehouse,
} from "lucide-react";
import { AnimatedNumber, Badge, OpenLink, Select } from "../../components/DashboardUI";
import { Cell, ExpandAllButton, GroupCard, GroupTable, HeaderUsage } from "../../components/GroupedCards";
import { adminPath } from "./navigation";
import {
  buildProjectStockGroups,
  formatQty,
  materialMatchesQuery,
} from "./projectStockModel";
import { buildWarehouseGroups } from "./warehouseModel";

const SCOPE_OPTIONS = [
  "All locations",
  "Warehouses only",
  "Projects only",
  "Low or out of stock",
];

function StatusPill({ tone, label }) {
  const Icon = tone === "depleted" ? OctagonAlert : tone === "low" ? AlertTriangle : CheckCircle2;
  return (
    <span className="ad-pstock-status" data-health={tone}>
      <Icon size={13} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

function WarehouseBalanceCard({ group, expanded, onToggle, open, dialogOpen, matchedCodes }) {
  const tone = !group.hasStock ? "empty" : group.outOfStockCount > 0 ? "depleted" : "healthy";
  return (
    <GroupCard
      headingLevel={4}
      className="ad-ovstock-card"
      triggerClassName="ad-ovstock-trigger"
      emblem={Warehouse}
      emblemSize={16}
      tone={tone}
      title={group.name}
      tags={<span className="ad-pstock-ref">{group.displayRef}</span>}
      meta={group.address && <span>{group.address}</span>}
      pills={
        <>
          <span className="ad-pstock-count-pill">
            <Layers size={13} aria-hidden="true" />
            {group.materialCount} {group.materialCount === 1 ? "material" : "materials"}
          </span>
          {group.outOfStockCount > 0 && (
            <span className="ad-pstock-alert-pill" data-tone="depleted">
              <OctagonAlert size={13} aria-hidden="true" />
              {group.outOfStockCount} out
            </span>
          )}
        </>
      }
      expanded={expanded}
      onToggle={onToggle}
    >
      <GroupTable label={`Stock in ${group.name}`} headers={["Material", "Unit", ["Available", true], "Status"]}>
        {group.items.map((item) => {
          const isOut = item.status === "Out of stock";
          return (
            <tr key={item.key} role="row" data-match={matchedCodes.has(item.code) || undefined}>
              <Cell label="Material">
                <OpenLink onClick={() => open("material", item.code)}>{item.name}</OpenLink>
                <small>{item.code}</small>
              </Cell>
              <Cell label="Unit">{item.unit || "—"}</Cell>
              <Cell label="Available" numeric valueClassName="ad-pstock-remaining" health={isOut ? "depleted" : "healthy"}>
                <AnimatedNumber value={item.available} delta unit={item.unit} hold={dialogOpen} />
              </Cell>
              <Cell label="Status">
                <StatusPill tone={isOut ? "depleted" : "healthy"} label={item.status} />
              </Cell>
            </tr>
          );
        })}
      </GroupTable>
    </GroupCard>
  );
}

function ProjectBalanceCard({ group, expanded, onToggle, open, dialogOpen, matchedCodes }) {
  const tone = group.depletedCount > 0 ? "depleted" : group.lowCount > 0 ? "low" : "healthy";
  const metaText = [group.location, group.engineer].filter(Boolean).join(" · ");
  return (
    <GroupCard
      headingLevel={4}
      className="ad-ovstock-card"
      triggerClassName="ad-ovstock-trigger"
      emblem={Building2}
      emblemSize={16}
      tone={tone}
      title={group.name}
      tags={
        <>
          <span className="ad-pstock-ref">{group.site}</span>
          {group.status && <Badge>{group.status}</Badge>}
        </>
      }
      meta={metaText && <span>{metaText}</span>}
      pills={
        <>
          <span className="ad-pstock-count-pill">
            <Layers size={13} aria-hidden="true" />
            {group.materialCount} {group.materialCount === 1 ? "material" : "materials"}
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
          <HeaderUsage pct={group.avgUsagePct} tone={tone} label={`Average consumption ${group.avgUsagePct}%`} />
        </>
      }
      expanded={expanded}
      onToggle={onToggle}
    >
      <GroupTable
        label={`Stock allocated to ${group.name}`}
        headers={["Material", ["Allocated", true], ["Consumed", true], ["Remaining", true], "Status"]}
      >
        {group.items.map((item) => {
          const healthTone = item.health.toLowerCase();
          return (
            <tr key={item.key} role="row" data-match={matchedCodes.has(item.code) || undefined}>
              <Cell label="Material">
                <OpenLink onClick={() => open("material", item.code)}>{item.name}</OpenLink>
                <small>{item.code}{item.unit ? ` · ${item.unit}` : ""}</small>
              </Cell>
              <Cell label="Allocated" numeric>{formatQty(item.allocated, item.unit)}</Cell>
              <Cell label="Consumed" numeric>{formatQty(item.consumed, item.unit)}</Cell>
              <Cell label="Remaining" numeric valueClassName="ad-pstock-remaining" health={healthTone}>
                <AnimatedNumber
                  value={item.remaining}
                  delta
                  unit={item.unit}
                  suffix={item.unit ? ` ${item.unit}` : ""}
                  hold={dialogOpen}
                />
              </Cell>
              <Cell label="Status">
                <StatusPill tone={healthTone} label={item.health} />
              </Cell>
            </tr>
          );
        })}
      </GroupTable>
    </GroupCard>
  );
}

export default function StockBalancesGrouped({ db, open, dialogOpen = false }) {
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState("All locations");
  const [expandedKeys, setExpandedKeys] = useState(() => new Set());

  const warehouseGroups = useMemo(
    () => buildWarehouseGroups(db).groups.filter((g) => g.hasStock),
    [db],
  );
  const projectGroups = useMemo(
    () => buildProjectStockGroups(db).groups.filter((g) => g.hasStock),
    [db],
  );

  const term = query.trim().toLowerCase();

  const filteredWarehouses = useMemo(() => {
    if (scope === "Projects only") return [];
    return warehouseGroups
      .filter((g) => {
        if (scope === "Low or out of stock" && g.outOfStockCount === 0) return false;
        if (!term) return true;
        const headerHit = [g.name, g.displayRef, g.address].filter(Boolean).join(" ").toLowerCase().includes(term);
        return headerHit || g.items.some((item) => materialMatchesQuery(item, term));
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [warehouseGroups, scope, term]);

  const filteredProjects = useMemo(() => {
    if (scope === "Warehouses only") return [];
    return projectGroups
      .filter((g) => {
        if (scope === "Low or out of stock" && g.attentionCount === 0) return false;
        if (!term) return true;
        const headerHit = [g.name, g.site, g.location, g.engineer].filter(Boolean).join(" ").toLowerCase().includes(term);
        return headerHit || g.items.some((item) => materialMatchesQuery(item, term));
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [projectGroups, scope, term]);

  const allVisibleKeys = useMemo(
    () => [
      ...filteredWarehouses.map((g) => `wh:${g.key}`),
      ...filteredProjects.map((g) => `pr:${g.site}`),
    ],
    [filteredWarehouses, filteredProjects],
  );

  const totalLocations = warehouseGroups.length + projectGroups.length;
  const allExpanded = allVisibleKeys.length > 0 && allVisibleKeys.every((k) => expandedKeys.has(k));
  const hasActiveFilters = Boolean(term) || scope !== "All locations";

  function handleQueryChange(nextQuery) {
    setQuery(nextQuery);
    const normalized = nextQuery.trim().toLowerCase();
    if (normalized.length < 2) return;
    const matched = [];
    for (const g of warehouseGroups) {
      if (g.items.some((i) => materialMatchesQuery(i, normalized))) matched.push(`wh:${g.key}`);
    }
    for (const g of projectGroups) {
      if (g.items.some((i) => materialMatchesQuery(i, normalized))) matched.push(`pr:${g.site}`);
    }
    if (matched.length > 0 && matched.length <= 5) {
      setExpandedKeys((prev) => {
        const next = new Set(prev);
        for (const k of matched) next.add(k);
        return next;
      });
    }
  }

  function toggleKey(key) {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleAll() {
    if (allExpanded) setExpandedKeys(new Set());
    else setExpandedKeys(new Set(allVisibleKeys));
  }

  return (
    <div className="ad-ovstock">
      <div className="ad-filters ad-module-filters ad-pstock-filters">
        <input
          type="search"
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          name="overview-stock-search"
          aria-label="Search warehouses, projects, or materials"
          placeholder="Search warehouse, project, or material…"
          value={query}
          onChange={(e) => handleQueryChange(e.target.value)}
        />
        <Select
          label="Filter stock locations"
          value={scope}
          onChange={setScope}
          options={SCOPE_OPTIONS}
        />
        {allVisibleKeys.length > 1 && (
          <ExpandAllButton allExpanded={allExpanded} onClick={toggleAll} />
        )}
        {hasActiveFilters && (
          <button
            type="button"
            className="wasla-link"
            onClick={() => {
              setQuery("");
              setScope("All locations");
            }}
          >
            Clear
          </button>
        )}
      </div>

      {allVisibleKeys.length === 0 ? (
        <div className="ad-empty ad-pstock-empty">
          <p>
            {totalLocations === 0
              ? "No stock balances are recorded yet."
              : "No stock locations match your current search or filter."}
          </p>
        </div>
      ) : (
        <div className="ad-ovstock-groups">
          {filteredWarehouses.length > 0 && (
            <section className="ad-ovstock-section" aria-label="Warehouse stock balances">
              <div className="ad-ovstock-section-head">
                <h3>
                  <Warehouse size={15} aria-hidden="true" />
                  Warehouses
                  <span className="ad-count">{filteredWarehouses.length}</span>
                </h3>
                <Link className="wasla-link ad-ovstock-more" to={adminPath("Warehouses")}>
                  Open Warehouses
                  <ArrowUpRight size={14} aria-hidden="true" />
                </Link>
              </div>
              <div className="ad-ovstock-cards">
                {filteredWarehouses.map((group) => {
                  const key = `wh:${group.key}`;
                  const matchedCodes = new Set(
                    term ? group.items.filter((i) => materialMatchesQuery(i, term)).map((i) => i.code) : [],
                  );
                  return (
                    <WarehouseBalanceCard
                      key={key}
                      group={group}
                      expanded={expandedKeys.has(key)}
                      onToggle={() => toggleKey(key)}
                      open={open}
                      dialogOpen={dialogOpen}
                      matchedCodes={matchedCodes}
                    />
                  );
                })}
              </div>
            </section>
          )}

          {filteredProjects.length > 0 && (
            <section className="ad-ovstock-section" aria-label="Project stock balances">
              <div className="ad-ovstock-section-head">
                <h3>
                  <Building2 size={15} aria-hidden="true" />
                  Projects
                  <span className="ad-count">{filteredProjects.length}</span>
                </h3>
                <Link className="wasla-link ad-ovstock-more" to={adminPath("Project Stock")}>
                  Open Project Stock
                  <ArrowUpRight size={14} aria-hidden="true" />
                </Link>
              </div>
              <div className="ad-ovstock-cards">
                {filteredProjects.map((group) => {
                  const key = `pr:${group.site}`;
                  const matchedCodes = new Set(
                    term ? group.items.filter((i) => materialMatchesQuery(i, term)).map((i) => i.code) : [],
                  );
                  return (
                    <ProjectBalanceCard
                      key={key}
                      group={group}
                      expanded={expandedKeys.has(key)}
                      onToggle={() => toggleKey(key)}
                      open={open}
                      dialogOpen={dialogOpen}
                      matchedCodes={matchedCodes}
                    />
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
