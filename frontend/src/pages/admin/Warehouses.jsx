// Grouped Warehouses view: unifies each warehouse's metadata and its available material stock under one expandable card.
import { useMemo, useState } from "react";
import { Boxes, CheckCircle2, HardDrive, Layers, MapPin, OctagonAlert, Phone, Plus, Warehouse } from "lucide-react";
import { ContactLink, OpenLink, Panel, Select } from "../../components/DashboardUI";
import { AddWarehouseDialog } from "./AdminForms";
import { Cell, ExpandAllButton, GroupCard, GroupTable, SummaryStat, SummaryStrip, matchHint } from "../../components/GroupedCards";
import { materialMatchesQuery } from "./projectStockModel";
import { buildWarehouseGroups, filterAndSortWarehouses, formatQty } from "./warehouseModel";

const STOCK_FILTER_OPTIONS = [
  "All warehouses",
  "Has stock",
  "Out of stock",
  "Empty warehouses",
];

const SORT_OPTIONS = [
  "Warehouse name (A–Z)",
  "Most materials",
  "Highest capacity",
  "Out of stock first",
];

function AvailabilityChip({ status }) {
  const isOut = status === "Out of stock";
  const Icon = isOut ? OctagonAlert : CheckCircle2;
  return (
    <span className="ad-pstock-status" data-health={isOut ? "depleted" : "healthy"}>
      <Icon size={13} aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}

function WarehouseSummaryStrip({ summary, stockFilter, onToggleOutOfStock }) {
  const outActive = stockFilter === "Out of stock";
  return (
    <SummaryStrip label="Warehouse inventory summary">
      <SummaryStat
        icon={Warehouse}
        value={summary.totalWarehouses}
        label="Warehouses"
        note={`${summary.stockedWarehouses} with stock${summary.emptyWarehouses > 0 ? ` · ${summary.emptyWarehouses} empty` : ""}`}
      />
      <SummaryStat icon={Boxes} value={summary.totalMaterialLines} label="Material lines" note="Stored across all warehouses" />
      {summary.outOfStockLines > 0 ? (
        <SummaryStat
          icon={OctagonAlert}
          value={summary.outOfStockLines}
          label="Out of stock"
          note={outActive ? "Showing affected warehouses · select to show all" : "Needs replenishment · select to filter"}
          tone="danger"
          pressed={outActive}
          onClick={onToggleOutOfStock}
        />
      ) : (
        <SummaryStat icon={CheckCircle2} value={0} label="Out of stock" note="All stocked materials available" tone="healthy" />
      )}
      <SummaryStat
        icon={HardDrive}
        value={summary.totalCapacity > 0 ? summary.totalCapacity.toLocaleString("en-GB") : "—"}
        label="Total capacity"
        note="Combined storage capacity"
      />
    </SummaryStrip>
  );
}

function WarehouseCard({ group, expanded, onToggle, open }) {
  const matchedSet = useMemo(() => new Set(group.matchedMaterialCodes ?? []), [group.matchedMaterialCodes]);
  const matchedNames = group.matchedByMaterialOnly
    ? group.items.filter((i) => matchedSet.has(i.code)).map((i) => i.name)
    : [];
  const headerTone = !group.hasStock ? "empty" : group.outOfStockCount > 0 ? "depleted" : "healthy";

  const breakdownParts = [];
  if (group.materialCount === 0) {
    breakdownParts.push("No materials currently stocked");
  } else {
    breakdownParts.push(`${group.materialCount} ${group.materialCount === 1 ? "material" : "materials"}`);
    if (group.inStockCount > 0) breakdownParts.push(`${group.inStockCount} in stock`);
    if (group.outOfStockCount > 0) breakdownParts.push(`${group.outOfStockCount} out of stock`);
  }

  return (
    <GroupCard
      emblem={Warehouse}
      tone={headerTone}
      empty={!group.hasStock}
      title={group.name}
      tags={
        <>
          <span className="ad-pstock-ref">{group.displayRef}</span>
          {group.capacity != null && (
            <span className="ad-wh-capacity-tag">Capacity {group.capacity.toLocaleString("en-GB")}</span>
          )}
        </>
      }
      meta={
        (group.address || group.phone) && (
          <>
            {group.address && (
              <span className="ad-pstock-meta-item">
                <MapPin size={12} aria-hidden="true" />
                <span>{group.address}</span>
              </span>
            )}
            {group.address && group.phone && <span aria-hidden="true">·</span>}
            {group.phone && (
              <span className="ad-pstock-meta-item">
                <Phone size={12} aria-hidden="true" />
                <span dir="ltr">{group.phone}</span>
              </span>
            )}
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
          {group.outOfStockCount > 0 && (
            <span className="ad-pstock-alert-pill" data-tone="depleted">
              <OctagonAlert size={13} aria-hidden="true" />
              {group.outOfStockCount} out of stock
            </span>
          )}
        </>
      }
      expanded={expanded}
      onToggle={onToggle}
    >
      <div className="ad-pstock-subbar ad-wh-subbar">
        <span className="ad-pstock-breakdown">{breakdownParts.join(" · ")}</span>
        <div className="ad-wh-subbar-meta">
          {group.capacity != null && (
            <span>Capacity: <strong>{group.capacity.toLocaleString("en-GB")}</strong></span>
          )}
          {group.phone && (
            <span className="ad-wh-phone">
              Phone: <ContactLink kind="phone" value={group.phone} />
            </span>
          )}
        </div>
      </div>

      {group.items.length === 0 ? (
        <p className="ad-pstock-empty-site">No material balances are currently recorded in {group.name}.</p>
      ) : (
        <GroupTable
          label={`Materials stored in ${group.name}`}
          headers={["Material", "Unit", ["Available quantity", true], "Status"]}
        >
          {group.items.map((item) => {
            const isOut = item.status === "Out of stock";
            return (
              <tr key={item.key} role="row" data-match={matchedSet.has(item.code) || undefined}>
                <Cell label="Material">
                  <OpenLink onClick={() => open("material", item.code)}>{item.name}</OpenLink>
                  <small>{item.code}</small>
                </Cell>
                <Cell label="Unit">{item.unit || "—"}</Cell>
                <Cell label="Available quantity" numeric valueClassName="ad-pstock-remaining" health={isOut ? "depleted" : "healthy"}>
                  {formatQty(item.available, item.unit)}
                </Cell>
                <Cell label="Status">
                  <AvailabilityChip status={item.status} />
                </Cell>
              </tr>
            );
          })}
        </GroupTable>
      )}
    </GroupCard>
  );
}

/** `command` is passed only when the viewer may add warehouses (the Super Admin, signed in live). */
export default function Warehouses({ db, open, command }) {
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const [stockFilter, setStockFilter] = useState("All warehouses");
  const [sortBy, setSortBy] = useState("Warehouse name (A–Z)");
  const [expandedKeys, setExpandedKeys] = useState(() => new Set());

  const { groups, summary } = useMemo(() => buildWarehouseGroups(db), [db]);

  const visibleGroups = useMemo(
    () =>
      filterAndSortWarehouses(groups, {
        query,
        stockFilter,
        sort: sortBy,
      }),
    [groups, query, stockFilter, sortBy],
  );

  const hasActiveFilters =
    Boolean(query.trim()) ||
    stockFilter !== "All warehouses" ||
    sortBy !== "Warehouse name (A–Z)";

  const allExpanded =
    visibleGroups.length > 0 && visibleGroups.every((group) => expandedKeys.has(group.key));

  function handleQueryChange(nextQuery) {
    setQuery(nextQuery);
    const normalized = nextQuery.trim().toLowerCase();
    if (normalized.length < 2) return;
    const matchedKeys = groups
      .filter((g) => g.items.some((item) => materialMatchesQuery(item, normalized)))
      .map((g) => g.key);
    if (matchedKeys.length > 0 && matchedKeys.length <= 5) {
      setExpandedKeys((prev) => {
        const next = new Set(prev);
        for (const key of matchedKeys) next.add(key);
        return next;
      });
    }
  }

  function toggleWarehouse(key) {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleAllVisible() {
    if (allExpanded) {
      setExpandedKeys(new Set());
    } else {
      setExpandedKeys(new Set(visibleGroups.map((g) => g.key)));
    }
  }

  function clearFilters() {
    setQuery("");
    setStockFilter("All warehouses");
    setSortBy("Warehouse name (A–Z)");
  }

  return (
    <div className="ad-pstock-page">
      <WarehouseSummaryStrip
        summary={summary}
        stockFilter={stockFilter}
        onToggleOutOfStock={() =>
          setStockFilter((curr) => (curr === "Out of stock" ? "All warehouses" : "Out of stock"))
        }
      />

      <Panel
        title="Warehouses & available stock"
        icon={Warehouse}
        extra={
          <div className="ad-panel-tools ad-pstock-panel-tools">
            <span className="ad-count" role="status">
              {visibleGroups.length} of {groups.length} {groups.length === 1 ? "warehouse" : "warehouses"}
            </span>
            {visibleGroups.length > 1 && (
              <ExpandAllButton allExpanded={allExpanded} onClick={toggleAllVisible} />
            )}
            {command && (
              <button type="button" className="wasla-primary" onClick={() => setAdding(true)}>
                <Plus size={15} aria-hidden="true" /> Add warehouse
              </button>
            )}
          </div>
        }
      >
        <p className="wasla-note">
          Each warehouse appears once with its storage details. Open any warehouse to inspect its available material balances.
        </p>

        <div className="ad-filters ad-module-filters ad-pstock-filters">
          <input
            type="search"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            name="warehouse-stock-search"
            aria-label="Search warehouses or materials"
            placeholder="Search warehouse, reference, address, phone, or material…"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
          />
          <Select
            label="Filter warehouses"
            value={stockFilter}
            onChange={setStockFilter}
            options={STOCK_FILTER_OPTIONS}
          />
          <Select
            label="Sort warehouses"
            value={sortBy}
            onChange={setSortBy}
            options={SORT_OPTIONS}
          />
        </div>

        {hasActiveFilters && (
          <div className="ad-pstock-toolbar-meta">
            <span>Showing filtered warehouses</span>
            <button type="button" className="wasla-link" onClick={clearFilters}>
              Clear filters
            </button>
          </div>
        )}

        {visibleGroups.length === 0 ? (
          <div className="ad-empty ad-pstock-empty">
            <p>
              {groups.length === 0
                ? "No warehouses are recorded yet."
                : "No warehouses match your current search or filter."}
            </p>
            {hasActiveFilters && (
              <div className="ad-pstock-empty-actions">
                <button type="button" className="ad-secondary" onClick={clearFilters}>
                  Clear filters
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="ad-pstock-list" role="region" aria-label="Grouped warehouse stock">
            {visibleGroups.map((group) => (
              <WarehouseCard
                key={group.key}
                group={group}
                expanded={expandedKeys.has(group.key)}
                onToggle={() => toggleWarehouse(group.key)}
                open={open}
              />
            ))}
          </div>
        )}
      </Panel>
      {adding && <AddWarehouseDialog command={command} close={() => setAdding(false)} />}
    </div>
  );
}
