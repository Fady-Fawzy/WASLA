// Grouped Payments view used inside Finance overview and the dedicated Payments page.
import { useMemo, useState } from "react";
import {
  Building2,
  CheckCircle2,
  CircleDollarSign,
  Clock,
  Layers,
  Receipt,
  Users,
} from "lucide-react";
import { Badge, OpenLink, Select } from "../../components/DashboardUI";
import { Cell, ExpandAllButton, GroupCard, GroupTable, SummaryStat, SummaryStrip } from "../../components/GroupedCards";
import { can, dateText, money } from "./operations";
import {
  buildPaymentGroups,
  filterAndSortPaymentGroups,
  paymentMatchesQuery,
} from "./paymentsModel";

const SORT_OPTIONS = [
  "Pending first",
  "Highest total",
  "Newest payment",
  "Name (A–Z)",
];

function PaymentSummaryStrip({ summary, kind, statusFilter, onTogglePending }) {
  const isClient = kind === "client";
  const pendingActive = statusFilter === "Pending";
  return (
    <SummaryStrip label="Payments summary">
      <SummaryStat
        icon={isClient ? Building2 : Users}
        value={summary.groupCount}
        label={isClient ? "Projects billed" : "Suppliers paid"}
        note={`${summary.totalPayments} ${summary.totalPayments === 1 ? "payment" : "payments"} total`}
      />
      {summary.pendingCount > 0 ? (
        <SummaryStat
          icon={Clock}
          value={summary.pendingCount}
          label="Awaiting verification"
          note={pendingActive ? "Showing pending · click to clear" : `Waiting for ${isClient ? "admin" : "supplier"} · click to filter`}
          tone="warning"
          pressed={pendingActive}
          onClick={onTogglePending}
        />
      ) : (
        <SummaryStat icon={CheckCircle2} value={0} label="Awaiting verification" note="All payments verified" tone="healthy" />
      )}
      <SummaryStat
        icon={CheckCircle2}
        value={money(summary.verifiedAmount)}
        label="Verified total"
        note={`${summary.verifiedCount} verified ${summary.verifiedCount === 1 ? "payment" : "payments"}`}
        tone="healthy"
      />
      <SummaryStat
        icon={CircleDollarSign}
        value={money(summary.totalAmount)}
        label="Total recorded"
        note={`Combined ${isClient ? "client" : "supplier"} volume`}
      />
    </SummaryStrip>
  );
}

function PaymentGroupCard({ group, expanded, onToggle, open, canOpenProject }) {
  const isClient = group.kind === "client";
  const matchedSet = useMemo(() => new Set(group.matchedIds ?? []), [group.matchedIds]);
  const tone = group.pendingCount > 0 ? "low" : "healthy";
  const meta = isClient
    ? group.subtitle && `Client: ${group.subtitle}`
    : group.offerCount > 0 && `Across ${group.offerCount} supplier ${group.offerCount === 1 ? "offer" : "offers"}`;

  return (
    <GroupCard
      emblem={isClient ? Building2 : Receipt}
      tone={tone}
      title={group.title}
      tags={
        <>
          {group.ref && <span className="ad-pstock-ref">{group.ref}</span>}
          {group.status && <Badge>{group.status}</Badge>}
        </>
      }
      meta={meta && <span>{meta}</span>}
      hint={
        group.matchedByChildOnly && matchedSet.size > 0
          ? `Matched ${matchedSet.size} ${matchedSet.size === 1 ? "payment" : "payments"}`
          : null
      }
      pills={
        <>
          <span className="ad-pstock-count-pill">
            <Layers size={13} aria-hidden="true" />
            {group.paymentCount} {group.paymentCount === 1 ? "payment" : "payments"}
          </span>
          {group.pendingCount > 0 && (
            <span className="ad-pstock-alert-pill" data-tone="low">
              <Clock size={13} aria-hidden="true" />
              {group.pendingCount} pending
            </span>
          )}
          <span className="ad-so-price-pill">{money(group.totalAmount)}</span>
        </>
      }
      expanded={expanded}
      onToggle={onToggle}
    >
      <div className="ad-pstock-subbar">
        <span className="ad-pstock-breakdown">
          Verified: {money(group.verifiedAmount)}
          {group.pendingAmount > 0 ? ` · Pending: ${money(group.pendingAmount)}` : ""}
        </span>
        {isClient && canOpenProject && group.hasProjectRecord && (
          <OpenLink onClick={() => open("project", group.ref)}>Project details</OpenLink>
        )}
      </div>

      {isClient ? (
        <GroupTable
          label={`Payments for ${group.title}`}
          headers={["Payment ref.", "Client", ["Amount", true], "Payment date", "Status", "Verified by"]}
        >
          {group.payments.map((p) => (
            <tr key={p.id} role="row" data-match={matchedSet.has(p.id) || undefined}>
              <Cell label="Payment ref.">
                <OpenLink onClick={() => open("record", p.id)}>{p.txRef}</OpenLink>
              </Cell>
              <Cell label="Client">{p.who || "—"}</Cell>
              <Cell label="Amount" numeric><strong>{money(p.amount)}</strong></Cell>
              <Cell label="Payment date" role="date">{dateText(p.date)}</Cell>
              <Cell label="Status" role="status"><Badge>{p.status}</Badge></Cell>
              <Cell label="Verified by">{p.reviewer}</Cell>
            </tr>
          ))}
        </GroupTable>
      ) : (
        <GroupTable
          label={`Payments to ${group.title}`}
          headers={["Payment ref.", "Supplier offer", "Linked project", "Recorded by", ["Amount", true], "Payment date", "Status", "Verified by"]}
        >
          {group.payments.map((p) => (
            <tr key={p.id} role="row" data-match={matchedSet.has(p.id) || undefined}>
              <Cell label="Payment ref.">
                <OpenLink onClick={() => open("record", p.id)}>{p.txRef}</OpenLink>
              </Cell>
              <Cell label="Supplier offer">{p.offerRef || "—"}</Cell>
              <Cell label="Linked project">{p.projectName || "Not linked"}</Cell>
              <Cell label="Recorded by">{p.recordedBy || "—"}</Cell>
              <Cell label="Amount" numeric><strong>{money(p.amount)}</strong></Cell>
              <Cell label="Payment date" role="date">{dateText(p.date)}</Cell>
              <Cell label="Status" role="status"><Badge>{p.status}</Badge></Cell>
              <Cell label="Verified by">{p.reviewer}</Cell>
            </tr>
          ))}
        </GroupTable>
      )}
    </GroupCard>
  );
}

export default function PaymentsGrouped({ db, rows, kind, open, profile, showSummary = false }) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [sortBy, setSortBy] = useState("Pending first");
  const [expandedKeys, setExpandedKeys] = useState(() => new Set());

  const { groups, summary } = useMemo(
    () => buildPaymentGroups(db, rows, { kind }),
    [db, rows, kind],
  );

  const statusOptions = useMemo(() => {
    const unique = [...new Set(groups.flatMap((g) => g.payments.map((p) => p.status)).filter(Boolean))];
    return ["All statuses", ...unique];
  }, [groups]);

  const activeStatus = statusOptions.includes(statusFilter) ? statusFilter : "All statuses";

  const visibleGroups = useMemo(
    () => filterAndSortPaymentGroups(groups, { query, status: activeStatus, sort: sortBy }),
    [groups, query, activeStatus, sortBy],
  );

  const canOpenProject = profile ? can(profile, "Projects") : true;
  const hasFilters = Boolean(query.trim()) || activeStatus !== "All statuses" || sortBy !== "Pending first";
  const allExpanded = visibleGroups.length > 0 && visibleGroups.every((g) => expandedKeys.has(g.key));

  function handleQueryChange(next) {
    setQuery(next);
    const normalized = next.trim().toLowerCase();
    if (normalized.length < 2) return;
    const matchedKeys = groups
      .filter((g) => g.payments.some((p) => paymentMatchesQuery(p, normalized)))
      .map((g) => g.key);
    if (matchedKeys.length > 0 && matchedKeys.length <= 5) {
      setExpandedKeys((prev) => {
        const copy = new Set(prev);
        for (const k of matchedKeys) copy.add(k);
        return copy;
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

  function toggleAll() {
    if (allExpanded) setExpandedKeys(new Set());
    else setExpandedKeys(new Set(visibleGroups.map((g) => g.key)));
  }

  function clearFilters() {
    setQuery("");
    setStatusFilter("All statuses");
    setSortBy("Pending first");
  }

  const isClient = kind === "client";

  return (
    <div className="ad-pay-wrap">
      {showSummary && (
        <div className="ad-pay-summary-pad">
          <PaymentSummaryStrip
            summary={summary}
            kind={kind}
            statusFilter={activeStatus}
            onTogglePending={() =>
              setStatusFilter((curr) => (curr === "Pending" ? "All statuses" : "Pending"))
            }
          />
        </div>
      )}

      <div className="ad-filters ad-module-filters ad-pstock-filters">
        <input
          type="search"
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          name={`payments-search-${kind}`}
          aria-label={isClient ? "Search projects, clients, or payment references" : "Search suppliers, offers, projects, or payment references"}
          placeholder={
            isClient
              ? "Search project, client, or payment ref…"
              : "Search supplier, offer, project, or payment ref…"
          }
          value={query}
          onChange={(e) => handleQueryChange(e.target.value)}
        />
        <Select label="Filter payment status" value={activeStatus} onChange={setStatusFilter} options={statusOptions} />
        <Select label="Sort payment groups" value={sortBy} onChange={setSortBy} options={SORT_OPTIONS} />
        {visibleGroups.length > 1 && (
          <ExpandAllButton allExpanded={allExpanded} onClick={toggleAll} />
        )}
        {hasFilters && (
          <button type="button" className="ad-link" onClick={clearFilters}>
            Clear
          </button>
        )}
      </div>

      {visibleGroups.length === 0 ? (
        <p className="ad-empty">
          {rows.length === 0
            ? isClient
              ? "No client payments recorded yet."
              : "No supplier payments recorded yet."
            : "No payments match your current search or filter."}
        </p>
      ) : (
        <div className="ad-pstock-list" role="region" aria-label={isClient ? "Grouped client payments" : "Grouped supplier payments"}>
          {visibleGroups.map((group) => (
            <PaymentGroupCard
              key={group.key}
              group={group}
              expanded={expandedKeys.has(group.key)}
              onToggle={() => toggleGroup(group.key)}
              open={open}
              canOpenProject={canOpenProject}
            />
          ))}
        </div>
      )}
    </div>
  );
}
