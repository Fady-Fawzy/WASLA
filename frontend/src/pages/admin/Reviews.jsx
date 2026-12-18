// This panel brings the schema-aligned admin approval queues into one review list.
import { useSearchParams } from "react-router";
import { useEffect, useId, useState } from "react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import {
  ArrowLeftRight,
  ArrowRight,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  CreditCard,
  Flag,
  MessageSquareWarning,
  PackageSearch,
  SlidersHorizontal,
  Truck,
  UserCheck,
} from "lucide-react";
import { daysBetweenIsoDates } from "../../utils/dateFormat";
import { day, kinds } from "./demoData";
import { actions, dateText, material, pending, reviewOrder } from "./operations";
import { AllClear, AnimatedNumber, Badge, Select, StepTransition, useAnyDialogOpen } from "../../components/DashboardUI";
import { useJustCleared, useSettlingRows } from "../../hooks/useSettlingRows";
import { DURATION, INSTANT, enter, leave } from "../../utils/motion";

const icons = {
  work: Building2,
  payment: CreditCard,
  transfer: ArrowLeftRight,
  account: UserCheck,
  registration: Truck,
  offer: PackageSearch,
  complaint: MessageSquareWarning,
};

const reviewLabels = {
  transfer: "Review transfer", work: "Review request", payment: "Verify payment",
  account: "Review account", offer: "Review offer", complaint: "Review complaint",
};

export function ReviewQueue({ records, open, compact = false }) {
  const [params, setParams] = useSearchParams();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterId = useId();
  const status = params.get("status") || "Awaiting decision";
  const type = params.get("type") || "All request types";
  const urgent = params.get("priority") === "high";
  const activeFilters =
    Number(urgent) + Number(type !== "All request types") + Number(status !== "Awaiting decision");
  const page = Math.max(0, parseInt(params.get("page") || "1", 10) - 1) || 0;

  function changeFilter(key, value) {
    const next = new URLSearchParams(params);
    next.delete("page");
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { preventScrollReset: true });
  }

  const rows = records.filter(
    (r) =>
      (status === "All statuses" || (status === "Awaiting decision" ? pending(r) : r.status === status)) &&
      (type === "All request types" || kinds[r.kind]?.[0] === type) &&
      (!urgent || r.priority === "High"),
  );
  rows.sort(reviewOrder);
  const limit = compact ? 3 : 4;
  const last = Math.max(0, Math.ceil(rows.length / limit) - 1);
  const current = Math.min(page, last);
  const start = current * limit;
  const reduced = useReducedMotion();
  // Dialogs are only watched while a decided request is being held in place for one.
  const [watchDialogs, setWatchDialogs] = useState(false);
  const dialogOpen = useAnyDialogOpen(watchDialogs);
  // A request decided in the drawer stays in its row, stamped with the decision, until the drawer closes.
  const visible = useSettlingRows(rows.slice(start, start + limit), {
    keyOf: (r) => r.id,
    resolvedOf: (r) => {
      const now = records.find((item) => item.id === r.id);
      return now && pending(r) && !pending(now) ? now : null;
    },
    hold: dialogOpen,
  });
  const queueCleared = useJustCleared(activeFilters ? 1 : visible.length);
  const holding = visible.some((item) => item.settled);
  useEffect(() => {
    setWatchDialogs(holding);
  }, [holding]);
  // Rows measure their position only when the page of requests itself changes.
  const order = reduced ? undefined : visible.map((item) => item.row.id).join("|");

  return (
    <section className="wasla-panel ad-queue" id="decisions" tabIndex={-1}>
      <header className="ad-panel-head">
        <div className="ad-head-label">
          <span className="ad-section-icon">
            <ClipboardCheck size={22} aria-hidden="true" />
          </span>
          <div>
            <h2>Needs your decision</h2>
            <p>Highest priority first, then longest waiting.</p>
          </div>
        </div>
        <span className="ad-count" data-tone="pending">
          <AnimatedNumber value={records.filter(pending).length} /> pending
        </span>
      </header>
      <button
        type="button"
        className="ad-filter-disclosure"
        aria-controls={filterId}
        aria-expanded={filtersOpen}
        onClick={() => setFiltersOpen(!filtersOpen)}
      >
        <SlidersHorizontal size={15} aria-hidden="true" />
        Filter requests{activeFilters > 0 && <b>{activeFilters} active</b>}
      </button>
      <div className="ad-filters" id={filterId} data-expanded={filtersOpen}>
        <Select
          label="Decision status"
          value={status}
          onChange={(s) => changeFilter("status", s === "Awaiting decision" ? null : s)}
          options={["Awaiting decision", "All statuses", ...new Set(records.map((r) => r.status))]}
        />
        <Select
          label="Request type"
          value={type}
          onChange={(v) => changeFilter("type", v === "All request types" ? null : v)}
          options={["All request types", ...new Set(records.map((r) => kinds[r.kind]?.[0]).filter(Boolean))]}
        />
        <button
          type="button"
          className="ad-priority-toggle"
          aria-pressed={urgent}
          onClick={() => changeFilter("priority", urgent ? null : "high")}
        >
          <Flag size={14} aria-hidden="true" /> High priority
        </button>
      </div>
      {!!visible.length && (
        <div className="ad-queue-labels">
          <span>Request / Reference</span>
          <span>Requester or entity</span>
          <span>Submitted</span>
          <span>{status === "Awaiting decision" ? "Priority" : "Priority / status"}</span>
          <span />
        </div>
      )}
      <StepTransition stepKey={"page-" + current} index={current} className="ad-queue-page">
      <AnimatePresence initial={false} mode="popLayout">
      {visible.map(({ row: r, settled }) => {
        // An approved transfer is past its decision: the row says the step left (complete it) and its status.
        const inProgress = r.kind === "transfer" && r.status !== "Pending" && pending(r);
        const actionLabel = inProgress ? actions(r)[0] ?? "View details" : pending(r) ? reviewLabels[r.kind] ?? "Review" : "View details";
        const Icon = icons[r.kind] ?? ClipboardCheck;
        const days = daysBetweenIsoDates(r.date, day());
        return (
          <m.div
            key={r.id}
            layout={reduced ? false : "position"}
            layoutDependency={order}
            className="ad-review-row"
            data-urgent={pending(r) && r.priority === "High"}
            data-settled={settled || undefined}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: reduced ? INSTANT : enter(DURATION.base) }}
            exit={{ opacity: 0, transition: reduced ? INSTANT : leave(settled ? DURATION.slow : DURATION.fast) }}
            transition={reduced ? INSTANT : enter(DURATION.slow)}
          >
            <div className="ad-request">
              <span className={"ad-request-icon " + r.kind}>
                <Icon size={18} aria-hidden="true" />
              </span>
              <div>
                <strong>{r.title}</strong>
                <small>
                  {r.id} · {kinds[r.kind]?.[0]}
                  {r.kind === "transfer" && r.qty != null && ` · ${r.qty}\u00a0${material(r.code)?.unit ?? ""}`.trimEnd()}
                </small>
              </div>
            </div>
            <span>{r.who}</span>
            <span>
              {dateText(r.date)}
              <small>{days ? days + "d ago" : "Today"}</small>
            </span>
            <span>
              <Badge>{pending(r) && !inProgress ? r.priority : r.status}</Badge>
            </span>
            {settled ? (
              <span className="ad-settled-note">
                <Check size={14} aria-hidden="true" /> Decision recorded
              </span>
            ) : (
              <button
                type="button"
                className="ad-review-btn"
                onClick={() =>
                  open(
                    "record",
                    r.id,
                    rows.map((row) => row.id),
                  )
                }
                aria-label={`${actionLabel} · ${r.id}`}
              >
                {actionLabel} <ArrowRight size={14} aria-hidden="true" />
              </button>
            )}
          </m.div>
        );
      })}
      </AnimatePresence>
      </StepTransition>
      {!visible.length && (
        <div className="ad-empty">
          {activeFilters ? (
            <p>No requests match these filters.</p>
          ) : (
            <AllClear cleared={queueCleared} className="">You’re up to date. No requests need your decision.</AllClear>
          )}
          {activeFilters > 0 && (
            <button type="button" className="wasla-link" onClick={() => {
              const next = new URLSearchParams(params);
              for (const key of ["priority", "type", "status", "page"]) next.delete(key);
              setParams(next, { preventScrollReset: true });
            }}>
              Clear filters
            </button>
          )}
        </div>
      )}
      <footer className="ad-queue-foot">
        <span>
          {last === 0
            ? rows.length + (rows.length === 1 ? " request" : " requests")
            : start + 1 + "–" + Math.min(start + limit, rows.length) + " of " + rows.length + " requests"}
        </span>
        {last > 0 && <div>
          <button
            type="button"
            className="ad-pager"
            aria-label="Previous requests"
            disabled={!current}
            onClick={() => changeFilter("page", current > 1 ? String(current) : null)}
          >
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="ad-pager"
            aria-label="Next requests"
            disabled={current >= last}
            onClick={() => changeFilter("page", String(current + 2))}
          >
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>}
      </footer>
    </section>
  );
}
