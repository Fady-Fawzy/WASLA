// Shared building blocks for the grouped views (project stock, warehouses, offers, tasks, inspections,
// payments, overview stock balances, engineer site stock): one card per parent record that expands to show
// its rows, a summary strip of headline numbers, and usage bars. Kept in one place so their markup stays
// valid (a button holds only phrasing content, the heading wraps the button) and behaves the same everywhere.
import { useId, useState } from "react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { ChevronDown, ChevronsDownUp, ChevronsUpDown } from "lucide-react";
import { DURATION, enter, leave } from "../utils/motion";

/**
 * A headline number in a summary strip. With `onClick` it is a toggle button that filters the list
 * (`pressed` says whether that filter is on); without it, a plain card.
 */
export function SummaryStat({ icon: Icon, value, label, note, tone, pressed, onClick }) {
  const content = (
    <>
      <span className="ad-pstock-stat-icon" aria-hidden="true">
        <Icon size={18} />
      </span>
      <span className="ad-pstock-stat-copy">
        <strong>{value}</strong>
        <span className="ad-pstock-stat-label">
          {label}
          {note && <small>{note}</small>}
        </span>
      </span>
    </>
  );
  if (onClick) {
    return (
      <button
        type="button"
        className="ad-pstock-stat ad-pstock-stat-action"
        data-tone={tone}
        aria-pressed={Boolean(pressed)}
        onClick={onClick}
      >
        {content}
      </button>
    );
  }
  return (
    <div className="ad-pstock-stat" data-tone={tone}>
      {content}
    </div>
  );
}

/** The strip of headline numbers above a grouped list. */
export function SummaryStrip({ label, children }) {
  return (
    <section className="ad-pstock-summary" aria-label={label}>
      {children}
    </section>
  );
}

// Cards toggled within the same frame. Past a few, they open without the height animation.
let burst = 0;
let burstFrame = 0;
function noteToggle() {
  if (!burstFrame && typeof requestAnimationFrame === "function") {
    burstFrame = requestAnimationFrame(() => {
      burst = 0;
      burstFrame = 0;
    });
  }
  burst += 1;
  return burst;
}
const BULK_TOGGLE = 4;

const clampPct = (pct) => Math.min(100, Math.max(0, Number.isFinite(pct) ? pct : 0));

/** A usage bar with its percentage, announced as a progress bar. */
export function UsageBar({ pct, health = "healthy", label, prefix = "ad-pstock" }) {
  const value = clampPct(pct);
  return (
    <span
      className={`${prefix}-usage`}
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <span className={`${prefix}-track`} aria-hidden="true">
        <span className={`${prefix}-fill`} data-health={String(health).toLowerCase()} style={{ "--fill": value }} />
      </span>
      <span className={`${prefix}-pct`} aria-hidden="true">{value}%</span>
    </span>
  );
}

/** The small usage bar in a card's header ("62% used"). */
export function HeaderUsage({ pct, tone = "healthy", label, text, prefix = "ad-pstock" }) {
  const value = clampPct(pct);
  return (
    <span
      className={`${prefix}-header-usage`}
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <span className={`${prefix}-mini-track`} aria-hidden="true">
        <span className={`${prefix}-fill`} data-health={tone} style={{ "--fill": value }} />
      </span>
      <span aria-hidden="true">{text ?? `${value}% used`}</span>
    </span>
  );
}

/**
 * One parent record shown once, as a heading whose button expands its rows.
 * Everything inside the button is phrasing content (spans only), so the markup stays valid and a screen
 * reader announces "<title>, button, collapsed" from inside the heading.
 *
 * @param prefix        class prefix: "ad-pstock" (admin) or "en-stock" (engineer portal)
 * @param headingLevel  3 by default; 4 inside a section that already uses h3
 * @param emblem        icon component shown in the tinted square; `tone` colours it
 * @param title         the record's name
 * @param tags          reference chips and badges next to the title
 * @param meta          the line under the title (location, people)
 * @param hint          why the record matched a search
 * @param pills         counts and alerts on the right
 * @param children      the expanded body
 */
export function GroupCard({
  prefix = "ad-pstock",
  headingLevel = 3,
  triggerClassName = "",
  emblem: Emblem,
  emblemSize = 18,
  tone,
  title,
  tags,
  meta,
  hint,
  pills,
  expanded,
  onToggle,
  empty = false,
  className = "",
  children,
}) {
  const reduced = useReducedMotion();
  const bodyId = useId();
  // Whether this card opened or closed as part of a burst ("Expand all"), decided when `expanded` changes.
  const [toggle, setToggle] = useState({ expanded, bulk: false });
  if (toggle.expanded !== expanded) setToggle({ expanded, bulk: noteToggle() > BULK_TOGGLE });
  const fadeOnly = reduced || toggle.bulk;
  const Heading = headingLevel === 4 ? "h4" : "h3";
  return (
    <article className={`${prefix}-card ${className}`.trim()} data-open={expanded || undefined} data-empty={empty || undefined}>
      <Heading className={`${prefix}-card-heading`}>
        <button
          type="button"
          className={`${prefix}-trigger ${triggerClassName}`.trim()}
          aria-expanded={expanded}
          aria-controls={expanded ? bodyId : undefined}
          onClick={onToggle}
        >
          <span className={`${prefix}-identity`}>
            {Emblem && (
              <span className={`${prefix}-emblem`} data-tone={tone} aria-hidden="true">
                <Emblem size={emblemSize} />
              </span>
            )}
            <span className={`${prefix}-title-group`}>
              <span className={`${prefix}-heading-row`}>
                <span className={`${prefix}-title`}>{title}</span>
                {tags}
              </span>
              {meta && <span className={`${prefix}-meta`}>{meta}</span>}
              {hint && <span className={`${prefix}-match-hint`}>{hint}</span>}
            </span>
          </span>
          <span className={`${prefix}-summary-pills`}>
            {pills}
            <span className={`${prefix}-chevron`} aria-hidden="true">
              <ChevronDown size={18} />
            </span>
          </span>
        </button>
      </Heading>
      <AnimatePresence initial={false}>
        {expanded && (
          <m.div
            id={bodyId}
            className={`${prefix}-body-motion`}
            initial={fadeOnly ? { opacity: 0 } : { height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1, transition: enter(DURATION.base) }}
            exit={fadeOnly ? { opacity: 0, transition: leave() } : { height: 0, opacity: 0, transition: leave(DURATION.fast) }}
          >
            <div className={`${prefix}-body`}>{children}</div>
          </m.div>
        )}
      </AnimatePresence>
    </article>
  );
}

/** "Matched materials: Steel, Cement" for a card found through one of its rows. */
export function matchHint(names, noun = "material") {
  if (!names.length) return null;
  return `Matched ${noun}${names.length > 1 ? "s" : ""}: ${names.join(", ")}`;
}

/**
 * A grouped table that keeps its table semantics when the container query turns rows into cards on narrow
 * screens (display changes drop the implicit roles, so they are spelled out), and scrolls by keyboard.
 */
export function GroupTable({ label, headers, children, prefix = "ad-pstock" }) {
  return (
    <div className={`ad-table-wrap ${prefix}-table-wrap`} role="region" aria-label={label} tabIndex={0}>
      <table role="table">
        <thead role="rowgroup">
          <tr role="row">
            {headers.map((header) => {
              const [text, numeric] = Array.isArray(header) ? header : [header, false];
              return (
                <th key={text} scope="col" role="columnheader" className={numeric ? `${prefix}-num` : undefined}>
                  {text}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody role="rowgroup">{children}</tbody>
      </table>
    </div>
  );
}

/** One cell of a GroupTable row, labelled for the narrow-screen card layout. */
export function Cell({ label, numeric = false, role: cellRole, className, valueClassName, health, prefix = "ad-pstock", children }) {
  return (
    <td
      role="cell"
      data-role={cellRole}
      className={[numeric ? `${prefix}-num` : "", className ?? ""].filter(Boolean).join(" ") || undefined}
    >
      <span className="ad-cell-label" aria-hidden="true">{label}</span>
      <div className={["ad-cell-value", valueClassName ?? ""].filter(Boolean).join(" ")} data-health={health}>
        {children}
      </div>
    </td>
  );
}

/** The "Expand all / Collapse all" button for a grouped list. */
export function ExpandAllButton({ allExpanded, onClick, className = "ad-pstock-expand-all" }) {
  const Icon = allExpanded ? ChevronsDownUp : ChevronsUpDown;
  return (
    <button type="button" className={`ad-secondary ${className}`} onClick={onClick}>
      <Icon size={15} aria-hidden="true" />
      {allExpanded ? "Collapse all" : "Expand all"}
    </button>
  );
}
