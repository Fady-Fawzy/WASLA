// Grouped Supplier Offers view: consolidates multi-line offers and groups them by Company Request or Supplier.
import { useId, useMemo, useState } from "react";
import {
  Building2,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Layers,
  Scale,
  ShoppingCart,
  Users,
  Warehouse,
} from "lucide-react";
import { Badge, OpenLink, Panel, Select, TabButton } from "../../components/DashboardUI";
import { Cell, ExpandAllButton, GroupCard, GroupTable, SummaryStat, SummaryStrip } from "../../components/GroupedCards";
import { dateText, money } from "./operations";
import { OfferComparison } from "./OverviewPanels";
import {
  buildSupplierOfferGroups,
  filterAndSortOfferGroups,
  formatQty,
} from "./supplierOffersModel";

const SORT_OPTIONS = [
  "Newest first",
  "Most offers",
  "Lowest total price",
  "Reference / Name (A–Z)",
];

function OfferSummaryStrip({ summary, statusFilter, onTogglePending }) {
  const pendingActive = statusFilter === "Awaiting review";
  return (
    <SummaryStrip label="Supplier offers summary">
      <SummaryStat
        icon={FileSpreadsheet}
        value={summary.totalOffers}
        label="Supplier offers"
        note={`Across ${summary.requestsWithOffers} ${summary.requestsWithOffers === 1 ? "request" : "requests"}${
          summary.totalLineItems > summary.totalOffers ? ` · ${summary.totalLineItems} material lines` : ""
        }`}
      />
      {summary.pendingOffers > 0 ? (
        <SummaryStat
          icon={Clock}
          value={summary.pendingOffers}
          label="Awaiting review"
          note={pendingActive ? "Showing pending offers · select to show all" : "Ready for evaluation · select to filter"}
          tone="warning"
          pressed={pendingActive}
          onClick={onTogglePending}
        />
      ) : (
        <SummaryStat icon={CheckCircle2} value={0} label="Awaiting review" note="All submitted offers reviewed" tone="healthy" />
      )}
      <SummaryStat
        icon={CheckCircle2}
        value={summary.acceptedOffers}
        label="Accepted / Selected"
        note="Winning procurement offers"
        tone={summary.acceptedOffers > 0 ? "healthy" : undefined}
      />
      <SummaryStat icon={Users} value={summary.supplierCount} label="Suppliers" note="Participating vendors" />
    </SummaryStrip>
  );
}

function OfferLinesList({ items, open }) {
  return (
    <ul className="ad-so-lines">
      {items.map((line) => (
        <li key={line.rowId}>
          <div className="ad-so-line-main">
            <OpenLink onClick={() => open("material", line.code)}>{line.materialName}</OpenLink>
            <span className="ad-so-line-code">{line.code}</span>
          </div>
          <small>
            {formatQty(line.qty, line.unit)} × {money(line.unitPrice)}
            {items.length > 1 ? ` = ${money(line.lineTotal)}` : ""}
          </small>
        </li>
      ))}
    </ul>
  );
}

function OfferGroupCard({ group, expanded, onToggle, open }) {
  const [comparing, setComparing] = useState(false);
  const compareId = useId();
  const isRequest = group.kind === "request";
  const matchedSet = useMemo(() => new Set(group.matchedOfferRefs ?? []), [group.matchedOfferRefs]);

  const headerTone = !group.hasOffers
    ? "empty"
    : group.acceptedCount > 0
      ? "healthy"
      : group.pendingCount > 0
        ? "low"
        : "healthy";

  const requestedSummary = isRequest && group.requestedMaterials?.length
    ? group.requestedMaterials.map((m) => m.name).join(", ")
    : "";

  const canCompare = isRequest && group.requestRecord && group.offers.length >= 2 && (group.rawOffers?.length ?? 0) >= 2;
  const showComparison = comparing && canCompare;

  return (
    <GroupCard
      emblem={isRequest ? ShoppingCart : Building2}
      tone={headerTone}
      empty={!group.hasOffers}
      title={group.title}
      tags={
        <>
          {isRequest && group.status && <Badge>{group.status}</Badge>}
          {isRequest && group.closingDate && (
            <span className="ad-wh-capacity-tag">Closes {dateText(group.closingDate)}</span>
          )}
          {!isRequest && (
            <span className="ad-wh-capacity-tag">
              {group.requestCount} {group.requestCount === 1 ? "request" : "requests"}
            </span>
          )}
        </>
      }
      meta={
        isRequest && (group.warehouse || requestedSummary) && (
          <>
            <Warehouse size={12} aria-hidden="true" />
            <span>{[group.warehouse, requestedSummary].filter(Boolean).join(" · ")}</span>
          </>
        )
      }
      hint={
        group.matchedByChildOnly && matchedSet.size > 0
          ? `Matched ${matchedSet.size} ${matchedSet.size === 1 ? "offer" : "offers"}`
          : null
      }
      pills={
        <>
          <span className="ad-pstock-count-pill">
            <Layers size={13} aria-hidden="true" />
            {group.offerCount === 0
              ? "No offers"
              : `${group.offerCount} ${group.offerCount === 1 ? "offer" : "offers"}`}
          </span>
          {group.pendingCount > 0 && (
            <span className="ad-pstock-alert-pill" data-tone="low">
              <Clock size={13} aria-hidden="true" />
              {group.pendingCount} pending
            </span>
          )}
          {group.acceptedCount > 0 && (
            <span className="ad-pstock-status" data-health="healthy">
              <CheckCircle2 size={13} aria-hidden="true" />
              {group.acceptedCount} accepted
            </span>
          )}
          {group.lowestOfferValue != null && (
            <span className="ad-so-price-pill">From {money(group.lowestOfferValue)}</span>
          )}
        </>
      }
      expanded={expanded}
      onToggle={onToggle}
    >
      <div className="ad-pstock-subbar ad-wh-subbar">
        <span className="ad-pstock-breakdown">
          {group.offerCount === 0
            ? "No supplier offers submitted for this request yet"
            : `${group.offerCount} consolidated ${group.offerCount === 1 ? "offer" : "offers"}${group.pendingCount ? ` · ${group.pendingCount} awaiting review` : ""}${group.acceptedCount ? ` · ${group.acceptedCount} accepted` : ""}`}
        </span>
        <div className="ad-wh-subbar-meta">
          {canCompare && (
            <button
              type="button"
              className="ad-secondary ad-so-compare-btn"
              aria-expanded={comparing}
              aria-controls={showComparison ? compareId : undefined}
              onClick={() => setComparing((v) => !v)}
            >
              <Scale size={14} aria-hidden="true" />
              {comparing ? "Hide comparison" : "Compare side-by-side"}
            </button>
          )}
          {isRequest && group.requestRecord && (
            <OpenLink onClick={() => open("companyRequest", group.id)}>Request details</OpenLink>
          )}
          {isRequest && group.reviewId && (
            <OpenLink onClick={() => open("record", group.reviewId)}>Review offers</OpenLink>
          )}
        </div>
      </div>

      {group.offers.length === 0 ? (
        <p className="ad-pstock-empty-site">Waiting for suppliers to submit offers against {group.title}.</p>
      ) : (
        <>
          <GroupTable
            label={`Offers for ${group.title}`}
            headers={["Offer", isRequest ? "Supplier" : "Company request", "Materials & pricing", ["Total value", true], "Valid until", "Status"]}
          >
            {group.offers.map((offer) => {
              const isBest =
                isRequest &&
                group.offers.length > 1 &&
                !offer.isExpired &&
                offer.status !== "Rejected" &&
                group.lowestOfferValue != null &&
                offer.totalValue === group.lowestOfferValue;
              return (
                <tr key={offer.key} role="row" data-match={matchedSet.has(offer.offerRef) || undefined}>
                  <Cell label="Offer">
                    <OpenLink onClick={() => open("supplierOffer", offer.primaryLineId)}>{offer.offerRef}</OpenLink>
                    <small>
                      {offer.materialCount} {offer.materialCount === 1 ? "material" : "materials"}
                      {offer.issued ? ` · ${dateText(offer.issued)}` : ""}
                    </small>
                  </Cell>
                  <Cell label={isRequest ? "Supplier" : "Company request"}>
                    {isRequest ? (
                      offer.supplier || "—"
                    ) : (
                      <OpenLink onClick={() => open("companyRequest", offer.requestId)}>{offer.requestId}</OpenLink>
                    )}
                  </Cell>
                  <Cell label="Materials & pricing" className="ad-so-lines-cell">
                    <OfferLinesList items={offer.items} open={open} />
                  </Cell>
                  <Cell label="Total value" numeric valueClassName="ad-so-total">
                    <strong>{money(offer.totalValue)}</strong>
                    {isBest && <small className="ad-so-lowest">Lowest total</small>}
                  </Cell>
                  <Cell label="Valid until" role="date">
                    {dateText(offer.valid)}
                    {offer.isExpired && <small className="ad-so-expired">Expired</small>}
                  </Cell>
                  <Cell label="Status" role="status">
                    <Badge>{offer.status}</Badge>
                  </Cell>
                </tr>
              );
            })}
          </GroupTable>

          {showComparison && (
            <div className="ad-so-compare-drawer" id={compareId}>
              <OfferComparison request={group.requestRecord} offers={group.rawOffers} selected={group.selectedOfferId} />
            </div>
          )}
        </>
      )}
    </GroupCard>
  );
}

export default function SupplierOffers({ db, open }) {
  const baseId = useId();
  const [groupBy, setGroupBy] = useState("request");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [sortBy, setSortBy] = useState("Newest first");
  const [includeEmptyRequests, setIncludeEmptyRequests] = useState(false);
  const [expandedKeys, setExpandedKeys] = useState(() => new Set());

  const { requestGroups, supplierGroups, summary } = useMemo(
    () => buildSupplierOfferGroups(db, { includeEmptyRequests }),
    [db, includeEmptyRequests],
  );

  const activeGroups = groupBy === "request" ? requestGroups : supplierGroups;

  const statusOptions = useMemo(() => {
    const raw = new Set();
    for (const g of activeGroups) {
      for (const o of g.offers) {
        if (o.status) raw.add(o.status);
      }
    }
    return ["All statuses", "Awaiting review", "Accepted / Selected", ...[...raw].filter((s) => !["Pending", "Submitted", "Accepted", "Selected"].includes(s))];
  }, [activeGroups]);

  const activeStatus = statusOptions.includes(statusFilter) ? statusFilter : "All statuses";

  const visibleGroups = useMemo(
    () =>
      filterAndSortOfferGroups(activeGroups, {
        query,
        status: activeStatus,
        sort: sortBy,
      }),
    [activeGroups, query, activeStatus, sortBy],
  );

  const hasActiveFilters =
    Boolean(query.trim()) ||
    activeStatus !== "All statuses" ||
    sortBy !== "Newest first";

  const allExpanded =
    visibleGroups.length > 0 && visibleGroups.every((g) => expandedKeys.has(g.key));

  function handleQueryChange(nextQuery) {
    setQuery(nextQuery);
    const normalized = nextQuery.trim().toLowerCase();
    if (normalized.length < 2) return;
    const matchedKeys = activeGroups
      .filter((g) =>
        g.offers.some((o) =>
          [o.offerRef, o.supplier, o.requestId, ...o.items.flatMap((l) => [l.code, l.materialName])]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(normalized),
        ),
      )
      .map((g) => g.key);
    if (matchedKeys.length > 0 && matchedKeys.length <= 5) {
      setExpandedKeys((prev) => {
        const next = new Set(prev);
        for (const key of matchedKeys) next.add(key);
        return next;
      });
    }
  }

  function toggleGroup(key) {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleAllVisible() {
    if (allExpanded) setExpandedKeys(new Set());
    else setExpandedKeys(new Set(visibleGroups.map((g) => g.key)));
  }

  function switchGroupBy(nextMode) {
    setGroupBy(nextMode);
    setExpandedKeys(new Set());
  }

  function clearFilters() {
    setQuery("");
    setStatusFilter("All statuses");
    setSortBy("Newest first");
  }

  const unitLabel = groupBy === "request" ? "request" : "supplier";
  const unitLabelPlural = groupBy === "request" ? "requests" : "suppliers";

  return (
    <div className="ad-pstock-page">
      <OfferSummaryStrip
        summary={summary}
        statusFilter={activeStatus}
        onTogglePending={() =>
          setStatusFilter((curr) => (curr === "Awaiting review" ? "All statuses" : "Awaiting review"))
        }
      />

      <Panel
        title="Supplier submissions"
        icon={ShoppingCart}
        extra={
          <div className="ad-panel-tools ad-pstock-panel-tools">
            <div className="ad-view-switch" role="group" aria-label="Group supplier offers by">
              {[
                ["request", "By request"],
                ["supplier", "By supplier"],
              ].map(([mode, label]) => (
                <TabButton
                  key={mode}
                  active={groupBy === mode}
                  layoutId={`admin-offers-group-${baseId}`}
                  variant="pill"
                  onClick={() => switchGroupBy(mode)}
                >
                  {label}
                </TabButton>
              ))}
            </div>
            <span className="ad-count" role="status">
              {visibleGroups.length} of {activeGroups.length} {activeGroups.length === 1 ? unitLabel : unitLabelPlural}
            </span>
            {visibleGroups.length > 1 && (
              <ExpandAllButton allExpanded={allExpanded} onClick={toggleAllVisible} />
            )}
          </div>
        }
      >
        <p className="ad-note">
          Multi-material offers are consolidated into one row per offer. Open any {unitLabel} to inspect bids, line items, and side-by-side comparisons.
        </p>

        <div className="ad-filters ad-module-filters ad-pstock-filters">
          <input
            type="search"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            name="supplier-offers-search"
            aria-label="Search requests, suppliers, offers, or materials"
            placeholder="Search request, supplier, offer ref, or material…"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
          />
          <Select
            label="Filter offer status"
            value={activeStatus}
            onChange={setStatusFilter}
            options={statusOptions}
          />
          <Select
            label="Sort groups"
            value={sortBy}
            onChange={setSortBy}
            options={SORT_OPTIONS}
          />
        </div>

        {((groupBy === "request" && summary.emptyRequestsCount > 0) || hasActiveFilters) && (
          <div className="ad-pstock-toolbar-meta">
            {groupBy === "request" && summary.emptyRequestsCount > 0 ? (
              <label className="ad-pstock-toggle">
                <input
                  type="checkbox"
                  checked={includeEmptyRequests}
                  onChange={() => setIncludeEmptyRequests((v) => !v)}
                />
                <span>Include requests without offers ({summary.emptyRequestsCount})</span>
              </label>
            ) : (
              <span>Showing filtered offers</span>
            )}
            {hasActiveFilters && (
              <button type="button" className="ad-link" onClick={clearFilters}>
                Clear filters
              </button>
            )}
          </div>
        )}

        {visibleGroups.length === 0 ? (
          <div className="ad-empty ad-pstock-empty">
            <p>
              {activeGroups.length === 0
                ? "No supplier offers have been submitted yet."
                : "No supplier offers match your current search or filters."}
            </p>
            <div className="ad-pstock-empty-actions">
              {hasActiveFilters && (
                <button type="button" className="ad-secondary" onClick={clearFilters}>
                  Clear filters
                </button>
              )}
              {groupBy === "request" && activeGroups.length === 0 && summary.emptyRequestsCount > 0 && !includeEmptyRequests && (
                <button type="button" className="ad-secondary" onClick={() => setIncludeEmptyRequests(true)}>
                  Show open requests ({summary.emptyRequestsCount})
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="ad-pstock-list" role="region" aria-label="Grouped supplier offers">
            {visibleGroups.map((group) => (
              <OfferGroupCard
                key={group.key}
                group={group}
                expanded={expandedKeys.has(group.key)}
                onToggle={() => toggleGroup(group.key)}
                open={open}
              />
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
