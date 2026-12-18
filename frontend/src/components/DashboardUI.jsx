// These small controls keep the dashboard panels and lists consistent.
import { isValidElement, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { Check, CheckCircle2, ChevronDown, ChevronRight, X } from "lucide-react";
import { DURATION, EASE_OUT, INSTANT, enter, leave } from "../utils/motion";
import { useFreshKeys, useSettlingRows } from "../hooks/useSettlingRows";
import { daysBetweenIsoDates, formatDate, formatDateTime, localIsoDate, upcomingDayText } from "../utils/dateFormat";
import { contactHref, contactKindOf } from "../utils/contact";
import "./DashboardUI.css";

/** A reload failed while the workspace was already on screen: the page stays, this says so and offers a retry. */
export function ReloadErrorBanner({ message, retry, busy = false }) {
  return (
    <div className="ws-reload-error" role="alert">
      <span>
        <b>Couldn’t refresh the latest data.</b> {message ? <small>{message}</small> : null}
      </span>
      <button type="button" className="ad-secondary" onClick={() => retry()} disabled={busy}>
        {busy ? "Retrying…" : "Retry"}
      </button>
    </div>
  );
}

/** How long a "saved" notice stays: the same in the admin toast and the portal banner. */
export const NOTICE_MS = 5000;

export function PortalNotice({ message, onDismiss }) {
  const reduced = useReducedMotion();
  // Parents pass a fresh onDismiss each render; keep the latest in a ref so a re-render does not
  // restart the countdown. Only a new message does.
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  const dismissible = Boolean(onDismiss);
  useEffect(() => {
    if (!message || !dismissible) return undefined;
    const timer = window.setTimeout(() => dismissRef.current?.(), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [message, dismissible]);

  return (
    <div role="status" aria-live="polite">
      <AnimatePresence initial={false}>
        {message && (
          // The outer layer opens and closes the space, so the page below glides instead of jumping.
          // One banner whose text changes: keying it by message made a new notice open while the old
          // one was still closing, so two stacked for a moment.
          <m.div
            key="notice"
            className="ws-notice-slot"
            initial={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto", transition: enter(DURATION.slow) }}
            exit={reduced ? { opacity: 0, transition: leave() } : { opacity: 0, height: 0, transition: leave(DURATION.base) }}
          >
            <m.div
              className="ws-notice-banner"
              initial={reduced ? false : { y: 8, scale: 0.985 }}
              animate={{ y: 0, scale: 1, transition: enter(DURATION.slow) }}
              exit={reduced ? undefined : { y: -6, transition: leave() }}
            >
              <span className="ws-notice-copy">
                <CheckCircle2 size={16} aria-hidden="true" />
                <span>{message}</span>
              </span>
              {onDismiss && (
                <button type="button" className="ws-notice-close" aria-label="Dismiss notice" onClick={onDismiss}>
                  <X size={15} aria-hidden="true" />
                </button>
              )}
            </m.div>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Empty state for a work queue. When `cleared` (the person just emptied it), a check draws itself once:
 * the only acknowledgement that the last item is done, never shown for a queue that was empty on arrival.
 */
export function AllClear({ cleared, children, as: Tag = "p", className = "ad-empty" }) {
  return (
    <Tag className={className + " ws-all-clear"} data-cleared={cleared || undefined}>
      {cleared && (
        <svg className="ws-all-clear-check" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="10" pathLength="1" />
          <path d="M7.5 12.5l3 3 6-6.5" pathLength="1" />
        </svg>
      )}
      {children}
    </Tag>
  );
}

/** Placeholder rows shaped like a table while its data loads. */
export function SkeletonRows({ rows = 4, label = "Loading" }) {
  return (
    <div className="ws-skeleton-list" role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="ws-skeleton-row" aria-hidden="true">
          <span className="ws-skeleton" />
          <span className="ws-skeleton" />
          <span className="ws-skeleton" />
        </div>
      ))}
    </div>
  );
}

function displayValue(value) {
  return value == null || (typeof value === "string" && !value.trim()) ? "—" : value;
}

export function TabButton({ active, layoutId, variant = "underline", onClick, children, className = "" }) {
  const reduced = useReducedMotion();
  return (
    <button
      type="button"
      className={`ws-tab-btn${className ? " " + className : ""}`}
      aria-pressed={active}
      onClick={onClick}
    >
      {active && (
        <m.span
          layout="position"
          layoutId={layoutId}
          aria-hidden="true"
          className={variant === "pill" ? "ws-tab-pill" : "ws-tab-underline"}
          transition={reduced ? INSTANT : enter(DURATION.base)}
        />
      )}
      <span className="ws-tab-label">{children}</span>
    </button>
  );
}

export function Panel({ id, title, icon: Icon, extra, children, className = "" }) {
  return (
    <section id={id} tabIndex={id ? -1 : undefined} className={"wasla-panel " + className}>
      <header className="ad-panel-head">
        <h2>
          {Icon && <Icon size={19} aria-hidden="true" />}
          {title}
        </h2>
        {extra}
      </header>
      {children}
    </section>
  );
}
export function Badge({ children, stamp = false }) {
  // A badge that changes value in place (Pending → Approved) is re-stamped so the change is seen;
  // `stamp` does the same for a badge that appears because something was just decided.
  const firstValue = useRef(children);
  const changed = stamp || firstValue.current !== children;
  // Work under way is blue, so it never looks the same as work that is finished (green).
  const tone = ["Rejected", "Cancelled", "Inactive", "Urgent", "Overdue", "Expired", "Depleted", "Out of stock", "Shortage"].includes(children)
    ? "red"
    : ["High", "On hold", "Open", "Pending", "Requested", "Scheduled", "Submitted", "Dispatched", "Low", "Awaiting you", "Awaiting approval"].includes(children)
      ? "amber"
      : ["In progress", "Assigned", "Confirmed", "Shipped", "In transit"].includes(children)
        ? "info"
        : [
            "Verified",
            "Resolved",
            "Approved",
            "Accepted",
            "Delivered",
            "Received",
            "Completed",
            "Selected",
            "Active",
            "Available",
            "Healthy",
            "In stock",
          ].includes(children)
          ? "green"
          : "gray";
  return (
    <span key={changed ? String(children) : "initial"} className={"ad-badge " + tone} data-changed={changed || undefined}>
      {children}
    </span>
  );
}
export function Select({
  id,
  name,
  label,
  value,
  defaultValue,
  onChange,
  options,
  placeholder,
  required = false,
  disabled = false,
  className = "",
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [menuStyle, setMenuStyle] = useState(null);
  const [portalTarget, setPortalTarget] = useState(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const listId = useId();

  const normalized = (options ?? []).map((opt) =>
    typeof opt === "string" || typeof opt === "number"
      ? { value: String(opt), label: String(opt) }
      : { value: String(opt.value), label: String(opt.label) },
  );

  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState(() =>
    defaultValue !== undefined ? String(defaultValue) : (placeholder ? "" : (normalized[0]?.value ?? "")),
  );
  const rawValue = isControlled ? String(value ?? "") : internalValue;
  const matchedIndex = normalized.findIndex((o) => o.value === rawValue);
  const currentValue =
    matchedIndex >= 0
      ? rawValue
      : placeholder && rawValue === ""
        ? ""
        : (normalized[0]?.value ?? "");
  const selectedIndex = normalized.findIndex((o) => o.value === currentValue);
  const selectedOption = selectedIndex >= 0 ? normalized[selectedIndex] : null;
  const displayLabel = selectedOption ? selectedOption.label : (placeholder || "No options available");
  const isPlaceholder = !selectedOption;
  const isDisabled = disabled || normalized.length === 0;
  const initialActiveIndex = selectedIndex >= 0 ? selectedIndex : 0;

  useEffect(() => {
    if (isControlled) return undefined;
    const form = triggerRef.current?.form;
    if (!form) return undefined;
    const handleReset = () => {
      setInternalValue(
        defaultValue !== undefined ? String(defaultValue) : (placeholder ? "" : (normalized[0]?.value ?? "")),
      );
    };
    form.addEventListener("reset", handleReset);
    return () => form.removeEventListener("reset", handleReset);
  }, [isControlled, defaultValue, placeholder]);

  function closeMenu(restoreFocus = false) {
    setOpen(false);
    setActiveIndex(-1);
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
  }

  function choose(nextValue) {
    if (!isControlled) setInternalValue(nextValue);
    // A choice clears the "fill this in" mark reportBlankFields put on an empty required Select.
    if (triggerRef.current?.hasAttribute("data-blank-field")) {
      triggerRef.current.removeAttribute("data-blank-field");
      if (ariaInvalid === undefined) triggerRef.current.removeAttribute("aria-invalid");
    }
    closeMenu(true);
    onChange?.(nextValue);
  }

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return undefined;
    const trigger = triggerRef.current;
    const container =
      trigger.closest("dialog[open]") ||
      trigger.closest(".ad-app, .ws-app, .signin-page") ||
      document.body;
    setPortalTarget(container);

    const openRect = trigger.getBoundingClientRect();
    const openedAt = performance.now();

    function position() {
      const rect = trigger.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const shortViewport = vh <= 490;
      const margin = shortViewport ? 8 : 12;
      const gap = shortViewport ? 4 : 6;
      const maxWidth = Math.max(140, vw - margin * 2);
      const width = Math.min(Math.max(rect.width, 168), maxWidth);
      const isRtl = getComputedStyle(trigger).direction === "rtl";
      let left = isRtl ? rect.right - width : rect.left;
      if (isRtl) {
        if (left < margin) left = Math.min(rect.left, vw - margin - width);
        if (left + width > vw - margin) left = vw - margin - width;
      } else {
        if (left + width > vw - margin) {
          left = Math.max(margin, rect.right - width);
        }
      }
      if (left < margin) left = margin;

      const itemHeight = vw <= 740 ? (shortViewport ? 40 : 44) : 38;
      const estimatedHeight = Math.min(280, normalized.length * itemHeight + (shortViewport ? 12 : 16));
      const measuredHeight = menuRef.current
        ? Math.min(280, Math.ceil(menuRef.current.scrollHeight + 2))
        : estimatedHeight;
      const neededHeight = Math.max(measuredHeight, estimatedHeight);
      const spaceBelow = vh - rect.bottom - margin - gap;
      const spaceAbove = rect.top - margin - gap;
      const openUp = spaceBelow < neededHeight && spaceAbove > spaceBelow;
      const availableSpace = Math.max(44, openUp ? spaceAbove : spaceBelow);
      const maxHeight = Math.min(280, availableSpace);

      const nextStyle = openUp
        ? { left: `${Math.round(left)}px`, bottom: `${Math.round(vh - rect.top + gap)}px`, width: `${Math.round(width)}px`, maxHeight: `${Math.round(maxHeight)}px` }
        : { left: `${Math.round(left)}px`, top: `${Math.round(rect.bottom + gap)}px`, width: `${Math.round(width)}px`, maxHeight: `${Math.round(maxHeight)}px` };

      setMenuStyle((prev) =>
        prev &&
        prev.left === nextStyle.left &&
        prev.top === nextStyle.top &&
        prev.bottom === nextStyle.bottom &&
        prev.width === nextStyle.width &&
        prev.maxHeight === nextStyle.maxHeight
          ? prev
          : nextStyle,
      );
    }

    position();
    window.addEventListener("resize", position);
    const onScroll = (event) => {
      if (menuRef.current && event.target instanceof Node && menuRef.current.contains(event.target)) return;
      const rect = trigger.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) {
        closeMenu(false);
        return;
      }
      if (event.target instanceof Element && event.target !== document.documentElement && event.target.contains(trigger)) {
        const scrollerRect = event.target.getBoundingClientRect();
        if (rect.bottom < scrollerRect.top || rect.top > scrollerRect.bottom) {
          closeMenu(false);
          return;
        }
      }
      if (performance.now() - openedAt > 180 && Math.abs(rect.top - openRect.top) > 24) {
        closeMenu(false);
        return;
      }
      position();
    };
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, normalized.length]);

  useLayoutEffect(() => {
    if (!open || !portalTarget || !menuRef.current || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const vh = window.innerHeight;
    const shortViewport = vh <= 490;
    const margin = shortViewport ? 8 : 12;
    const gap = shortViewport ? 4 : 6;
    const actualHeight = Math.min(280, Math.ceil(menuRef.current.scrollHeight + 2));
    const spaceBelow = vh - rect.bottom - margin - gap;
    const spaceAbove = rect.top - margin - gap;
    const openUp = spaceBelow < actualHeight && spaceAbove > spaceBelow;
    const availableSpace = Math.max(44, openUp ? spaceAbove : spaceBelow);
    const maxHeight = Math.min(280, availableSpace);
    setMenuStyle((prev) => {
      if (!prev) return prev;
      const next = {
        left: prev.left,
        width: prev.width,
        maxHeight: `${Math.round(maxHeight)}px`,
        ...(openUp
          ? { bottom: `${Math.round(vh - rect.top + gap)}px` }
          : { top: `${Math.round(rect.bottom + gap)}px` }),
      };
      if (
        prev.left === next.left &&
        prev.top === next.top &&
        prev.bottom === next.bottom &&
        prev.width === next.width &&
        prev.maxHeight === next.maxHeight
      ) {
        return prev;
      }
      return next;
    });
  }, [open, portalTarget, normalized.length, menuStyle?.width]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      const target = event.target;
      const labels = triggerRef.current?.labels ? [...triggerRef.current.labels] : [];
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target) ||
        labels.some((labelEl) => labelEl.contains(target))
      ) {
        return;
      }
      closeMenu(false);
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeMenu(true);
      }
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  const menuReady = Boolean(open && portalTarget && menuStyle);

  useEffect(() => {
    if (!menuReady || activeIndex < 0) return;
    const menu = menuRef.current;
    const btn = menu?.querySelectorAll('[role="option"]')?.[activeIndex];
    if (btn instanceof HTMLElement) {
      btn.focus({ preventScroll: true });
      if (menu) {
        const top = btn.offsetTop;
        const bottom = top + btn.offsetHeight;
        if (top < menu.scrollTop) menu.scrollTop = top;
        else if (bottom > menu.scrollTop + menu.clientHeight) menu.scrollTop = bottom - menu.clientHeight;
      }
    }
  }, [menuReady, activeIndex]);

  function onTriggerKeyDown(event) {
    if (isDisabled) return;
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(initialActiveIndex);
      } else if (normalized.length) {
        if (event.key === "ArrowDown") {
          setActiveIndex((i) => ((i < 0 ? initialActiveIndex : i) + 1) % normalized.length);
        } else if (event.key === "ArrowUp") {
          setActiveIndex((i) => ((i < 0 ? initialActiveIndex : i) - 1 + normalized.length) % normalized.length);
        }
      }
    }
  }

  function onMenuKeyDown(event) {
    if (!normalized.length) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((i) => (i + 1) % normalized.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((i) => (i - 1 + normalized.length) % normalized.length);
    } else if (event.key === "Home") {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setActiveIndex(normalized.length - 1);
    } else if ((event.key === "Enter" || event.key === " ") && activeIndex >= 0 && normalized[activeIndex]) {
      event.preventDefault();
      choose(normalized[activeIndex].value);
    } else if (event.key === "Tab") {
      if (menuRef.current) menuRef.current.inert = true;
      triggerRef.current?.focus({ preventScroll: true });
      closeMenu(false);
    }
  }

  const listboxLabel = label || triggerRef.current?.labels?.[0]?.textContent?.trim() || undefined;

  return (
    <div className={"ws-select" + (className ? " " + className : "")} data-open={open}>
      {name && (
        <input
          type="hidden"
          name={name}
          value={currentValue}
          disabled={disabled}
          data-required={required ? "true" : undefined}
          data-label={label || undefined}
        />
      )}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        className="ws-select-trigger"
        disabled={isDisabled}
        data-placeholder={isPlaceholder ? "true" : undefined}
        aria-label={label || undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-required={required || undefined}
        aria-describedby={ariaDescribedBy}
        aria-invalid={ariaInvalid}
        onClick={() => {
          if (isDisabled) return;
          if (open) closeMenu(false);
          else {
            setOpen(true);
            setActiveIndex(initialActiveIndex);
          }
        }}
        onKeyDown={onTriggerKeyDown}
      >
        <span className="ws-select-value">{displayLabel}</span>
        <ChevronDown size={15} className="ws-select-arrow" aria-hidden="true" />
      </button>
      {open && portalTarget && menuStyle && createPortal(
        <ul
          ref={menuRef}
          id={listId}
          role="listbox"
          aria-label={listboxLabel}
          className="ws-select-menu"
          style={menuStyle}
          onKeyDown={onMenuKeyDown}
        >
          {normalized.map((opt, idx) => {
            const isSelected = selectedOption !== null && opt.value === currentValue;
            return (
              <li key={opt.value} role="presentation">
                <button
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className="ws-select-option"
                  tabIndex={idx === activeIndex ? 0 : -1}
                  onClick={() => choose(opt.value)}
                >
                  <span>{opt.label}</span>
                  {isSelected && <Check size={15} aria-hidden="true" />}
                </button>
              </li>
            );
          })}
        </ul>,
        portalTarget,
      )}
    </div>
  );
}
// Consumers can provide durable domain IDs; legacy cell-array consumers retain their existing API.
// With rowKeys, rows created from a form are pointed at once the form closes. With `settle`, a row that
// leaves because it was acted on stays, showing its new state, until the person can see it go:
//   settle = { rowOf(key) → cells for the record's current state, or null if it left for another reason,
//              note: text shown in place of the last cell while it settles }
/**
 * Reads what a form shows as filled in, as [label, value] pairs, so a confirm step can show exactly what is
 * about to be saved. Pick lists report the option's label, not its id; empty optional fields are left out.
 */
export function readFormSummary(form) {
  const pairs = [];
  for (const label of form.querySelectorAll("label")) {
    if (label.closest("[data-summary-skip]")) continue;
    const select = label.querySelector(".ws-select-value");
    const control = label.querySelector("input:not([type=hidden]):not([type=range]):not([type=checkbox]):not([type=radio]), textarea");
    let value = select ? select.textContent : control ? control.value : "";
    if (control?.type === "date" && value) value = formatDate(value);
    if (control?.type === "datetime-local" && value) value = formatDateTime(value);
    // Amounts are read back the way the rest of the app shows them ("EGP 15,000", not "15000").
    if (control?.type === "number" && value !== "" && Number.isFinite(Number(value))) {
      const grouped = Number(value).toLocaleString("en-GB", { maximumFractionDigits: 2 });
      value = control.dataset.currency ? `${control.dataset.currency} ${grouped}` : grouped;
    }
    value = String(value ?? "").trim();
    if (!value) continue;
    const name = [...label.childNodes]
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent)
      .join("")
      .trim()
      // Notes meant for filling in ("(optional)", "(Main engineer only)") aren't needed when reviewing.
      .replace(/\s*\([^)]*\b(?:only|optional)\b[^)]*\)\s*$/i, "");
    if (name) pairs.push([name, value]);
  }
  return pairs;
}

/** A field's visible name: the text written directly in its <label>, without notes like "(optional)". */
function fieldLabelText(field) {
  const label = field.closest("label") ?? field.labels?.[0];
  if (!label) return field.dataset?.label || field.getAttribute("aria-label") || field.name;
  const text = [...label.childNodes]
    .filter((node) => node.nodeType === Node.TEXT_NODE)
    .map((node) => node.textContent)
    .join("")
    .trim()
    .replace(/\s*\([^)]*\)\s*$/, "");
  return text || field.dataset?.label || field.name;
}

/**
 * Required fields left empty or holding only spaces, which the browser lets through: a whitespace-only
 * entry passes `required`, and a `Select` submits through a hidden input the browser never checks.
 * Marks each one invalid, moves focus to the first and returns the message that names them
 * ("Fill in Subject and Project."), or "" when nothing is missing.
 */
export function reportBlankFields(form, { optional = [] } = {}) {
  const skip = new Set(optional);
  for (const marked of form.querySelectorAll("[data-blank-field]")) {
    marked.removeAttribute("aria-invalid");
    marked.removeAttribute("data-blank-field");
  }
  const blank = [];
  for (const field of form.elements) {
    if (!field.name || field.disabled || skip.has(field.name)) continue;
    const selectInput = field.type === "hidden" && field.dataset.required === "true";
    const required = selectInput || (field.required && ["INPUT", "TEXTAREA"].includes(field.tagName) && field.type !== "hidden");
    if (!required || field.type === "checkbox" || field.type === "radio" || field.type === "file") continue;
    if (String(field.value ?? "").trim()) continue;
    const target = selectInput ? field.parentElement?.querySelector(".ws-select-trigger") : field;
    if (!target) continue;
    blank.push({ target, label: fieldLabelText(selectInput ? target : field) });
  }
  if (!blank.length) return "";
  for (const { target } of blank) {
    target.setAttribute("aria-invalid", "true");
    target.setAttribute("data-blank-field", "");
    const clear = () => {
      target.removeAttribute("aria-invalid");
      target.removeAttribute("data-blank-field");
    };
    target.addEventListener("input", clear, { once: true });
  }
  blank[0].target.focus();
  nudgeInvalidField(blank[0].target);
  const names = [...new Set(blank.map((item) => item.label))];
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `Fill in ${list}.`;
}

/**
 * A form with a review step hides the button that had focus each time it switches, which drops focus
 * to the page. Going to review moves focus to `reviewRef` (give it tabIndex={-1}); coming back moves it
 * to the form's submit button, unless something visible already took it (an "Edit this line" link).
 */
export function useReviewStepFocus(reviewing, formRef, reviewRef) {
  const was = useRef(reviewing);
  useEffect(() => {
    if (reviewing === was.current) return;
    was.current = reviewing;
    const active = document.activeElement;
    const kept = active && active !== document.body && active.isConnected && isShown(active);
    if (reviewing) reviewRef.current?.focus();
    else if (!kept) formRef.current?.querySelector("button[type=submit]")?.focus();
  }, [reviewing, formRef, reviewRef]);
}

/** An empty list says why it is empty; when a search or filter emptied it, it offers the way back. */
export function EmptyRecords({ filtered, onClear, children }) {
  if (!filtered) return children;
  return (
    <>
      No records match your search or filters.{" "}
      <button type="button" className="wasla-link ws-clear-filters" onClick={onClear}>Clear search and filters</button>
    </>
  );
}

/** The confirm step's list of what will be saved. */
export function ReviewSummary({ items }) {
  if (!items?.length) return null;
  return (
    <dl className="ad-facts ws-review-summary">
      {items.map(([label, value], i) => (
        <div key={label + i} className="ad-fact-text">
          <dt>{label}</dt>
          <dd dir="auto">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

// What a column is for, so the layout can treat it accordingly: on phones the status rides in the card's
// corner and the action becomes the card's button; dates never break across lines.
function cellRole(header, value) {
  if (/status|decision/i.test(header) && isValidElement(value) && value.type === Badge) return "status";
  if (/^(([a-z]+ )?actions?|next step|compare)$/i.test(header)) return "action";
  if (/date|issued|closing|submitted|deadline|due|valid until|scheduled|needed by/i.test(header)) return "date";
  if (/^(summary|notes?|description|scope|materials?.*)$/i.test(header) || (isValidElement(value) && value.type === CellLines)) return "text";
  return undefined;
}

/** Several short lines in one cell (materials with prices, for example), one per line instead of a run-on sentence. */
export function CellLines({ lines }) {
  return (
    <ul className="ws-cell-lines">
      {lines.map(([main, detail], i) => (
        <li key={i}>
          <span>{main}</span>
          {detail && <small>{detail}</small>}
        </li>
      ))}
    </ul>
  );
}

/** A deadline-type date, with how soon it is underneath when it is near ("in 3 days"); the last couple of
    days are toned as a warning. A date already gone on something still open says so in the danger tone
    ("Overdue · 2 days"); `done` shows the date plainly, and `pastLabel` names a lapse ("Expired"). */
export function DueDate({ value, done = false, pastLabel = "Overdue" }) {
  const today = localIsoDate();
  if (done || !value) return formatDate(value);
  const days = daysBetweenIsoDates(today, value);
  if (days < 0) {
    const late = -days;
    return (
      <>
        {formatDate(value)}
        <small className="ws-due" data-late>{pastLabel} · {late === 1 ? "1 day" : `${late} days`}</small>
      </>
    );
  }
  const soon = upcomingDayText(value, today);
  return (
    <>
      {formatDate(value)}
      {soon && <small className="ws-due" data-near={days <= 2 || undefined}>{soon}</small>}
    </>
  );
}

export function DataTable({ headers, rows, rowKeys, empty = "No matching records.", settle }) {
  const reduced = useReducedMotion();
  // A table only listens for dialogs opening and closing while it is holding a row back for one;
  // otherwise every table on the page would re-render (and re-measure each row) on every open and close.
  const [watchDialogs, setWatchDialogs] = useState(false);
  const dialogOpen = useAnyDialogOpen(watchDialogs);
  const keyed = Boolean(rowKeys);
  const items = rows.map((cells, i) => ({ key: rowKeys?.[i] ?? i, cells }));
  const visible = useSettlingRows(items, {
    keyOf: (item) => item.key,
    resolvedOf: (item) => {
      if (!keyed || !settle) return null;
      const cells = settle.rowOf(item.key);
      return cells ? { key: item.key, cells } : null;
    },
    hold: dialogOpen,
  });
  const fresh = useFreshKeys(
    items.map((item) => item.key),
    { enabled: keyed, hold: dialogOpen },
  );
  const holding = fresh.size > 0 || visible.some((item) => item.settled);
  useEffect(() => {
    setWatchDialogs(holding);
  }, [holding]);

  // Rows measure their position only when the order or membership changes (or a removed row finishes
  // leaving), not on every parent render; long tables skip the slide, where it costs more than it shows.
  const [exits, setExits] = useState(0);
  const animateLayout = keyed && !reduced && visible.length <= 40;
  const order = animateLayout ? visible.map((item) => item.row.key).join("|") + "#" + exits : undefined;

  // The wrapper is a tab stop only while the table is wider than it, so keyboard users can scroll it;
  // a table that fits adds no extra stop on the way to its links.
  const wrapRef = useRef(null);
  const [scrolls, setScrolls] = useState(false);
  const hasRows = visible.length > 0;
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver !== "function") return undefined;
    const check = () => setScrolls(el.scrollWidth > el.clientWidth + 1);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [hasRows]);

  if (!hasRows) return <p className="ad-empty">{empty}</p>;
  return (
    <div ref={wrapRef} className="ad-table-wrap" role="region" aria-label={headers.join(", ")} tabIndex={scrolls ? 0 : undefined}>
      <table role="table">
        <thead role="rowgroup">
          <tr role="row">
            {headers.map((h) => (
              <th key={h} scope="col" role="columnheader">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          <AnimatePresence initial={false} onExitComplete={animateLayout ? () => setExits((n) => n + 1) : undefined}>
            {visible.map(({ row: item, settled }) => (
              <m.tr
                key={item.key}
                role="row"
                layout={animateLayout ? "position" : false}
                layoutDependency={order}
                data-settled={settled || undefined}
                data-fresh={fresh.has(item.key) || undefined}
                inert={settled || undefined}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: reduced ? INSTANT : enter(DURATION.base) }}
                // A row a filter hides leaves at once, so the rest glide up without a fade-then-jump; only a
                // row that settled after an action fades out, as the acknowledgement it was handled.
                exit={{ opacity: 0, transition: settled && keyed && !reduced ? leave(DURATION.slow) : INSTANT }}
                transition={reduced ? INSTANT : enter(DURATION.slow)}
              >
                {item.cells.map((value, j) => (
                  <td key={j} role="cell" data-role={cellRole(headers[j], value)}>
                    <span className="ad-cell-label" aria-hidden="true">{headers[j]}</span>
                    <div className="ad-cell-value">
                      {settled && settle?.note && j === item.cells.length - 1 ? (
                        <span className="ws-settled-note">
                          <Check size={14} aria-hidden="true" /> {settle.note}
                        </span>
                      ) : (
                        displayValue(value)
                      )}
                    </div>
                  </td>
                ))}
              </m.tr>
            ))}
          </AnimatePresence>
        </tbody>
      </table>
    </div>
  );
}
export function OpenLink({ children, onClick }) {
  return (
    <button type="button" className="wasla-link" onClick={onClick}>
      {/* The chevron sits in the same line box as the text, glued to the last word by a no-break space,
          so a title that wraps keeps it at its end instead of beside the whole block. It opens a drawer
          in the page, not a new tab: a chevron, not the external-link arrow. */}
      <span className="ws-open-link-text">
        {children}{" "}<ChevronRight size={14} aria-hidden="true" />
      </span>
    </button>
  );
}
export function DetailText({ title, children, className = "" }) {
  const headingId = useId();
  return (
    <section className="ws-detail-section" aria-labelledby={headingId}>
      <h3 id={headingId}>{title}</h3>
      <p className={"ws-detail-copy " + className} dir="auto">{displayValue(children)}</p>
    </section>
  );
}

export function DrawerSummary({ status, extraBadges, title, meta }) {
  return (
    <div className="ws-drawer-summary">
      {(status || extraBadges) && (
        <div className="ws-drawer-summary-tags">
          {status && <Badge>{status}</Badge>}
          {extraBadges}
        </div>
      )}
      {title && <h3>{title}</h3>}
      {meta && <p className="ws-drawer-summary-meta">{meta}</p>}
    </div>
  );
}

/** An email address or phone number that a phone can act on: tap to write or call. Anything else stays text. */
export function ContactLink({ kind, value }) {
  const href = contactHref(kind, value);
  if (!href) return displayValue(value);
  // A long address wraps after the "@" (name / domain) rather than in the middle of a word.
  const at = kind === "email" ? value.indexOf("@") : -1;
  return (
    <a className="ws-contact-link" href={href}>
      {at > 0 ? <>{value.slice(0, at + 1)}<wbr />{value.slice(at + 1)}</> : value}
    </a>
  );
}

export function Facts({ values, textKeys = [] }) {
  return (
    <dl className="ad-facts">
      {Object.entries(values).map(([k, v]) => {
        const kind = contactKindOf(k);
        return (
          <div key={k} className={textKeys.includes(k) ? "ad-fact-text" : undefined}>
            <dt>{k}</dt>
            <dd>{kind ? <ContactLink kind={kind} value={v} /> : displayValue(v)}</dd>
          </div>
        );
      })}
    </dl>
  );
}
const decimalsOf = (n) => (String(n).split(".")[1] ?? "").length;

// Numbers arrive settled; they only count when the value actually changes, and briefly show which way it went.
// delta: also show the amount that moved ("−12 t") next to the number while it settles.
// hold:  keep showing the old value while true (a drawer is open over it), then count once it is visible again.
export function AnimatedNumber({ value, delta = false, unit = "", suffix = "", hold = false }) {
  const reduced = useReducedMotion();
  const isNumeric = typeof value === "number" && Number.isFinite(value);
  const [display, setDisplay] = useState(value);
  const [trend, setTrend] = useState(null);
  const prevRef = useRef(value);

  useEffect(() => {
    if (hold) return undefined;
    if (!isNumeric || typeof prevRef.current !== "number") {
      prevRef.current = value;
      setDisplay(value);
      return undefined;
    }
    const startValue = prevRef.current;
    const endValue = value;
    prevRef.current = endValue;
    if (startValue === endValue) {
      setDisplay(endValue);
      return undefined;
    }
    const places = Math.min(3, Math.max(decimalsOf(startValue), decimalsOf(endValue)));
    setTrend({ dir: endValue > startValue ? "up" : "down", by: Number((endValue - startValue).toFixed(places)) });
    if (reduced) {
      setDisplay(endValue);
      return undefined;
    }
    const duration = Math.min(520, Math.max(240, Math.abs(endValue - startValue) * 32));
    const startTime = performance.now();
    let frameId = 0;
    const tick = (now) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(progress < 1 ? Number((startValue + (endValue - startValue) * eased).toFixed(places)) : endValue);
      if (progress < 1) frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [value, isNumeric, reduced, hold]);

  useEffect(() => {
    if (!trend) return undefined;
    const timer = window.setTimeout(() => setTrend(null), delta ? 2400 : 1400);
    return () => window.clearTimeout(timer);
  }, [trend, delta]);

  if (!isNumeric) return <>{value}{suffix}</>;
  return (
    <>
      <span className="ws-number" data-trend={trend?.dir}>
        {display}
      </span>
      {suffix}
      {delta && trend && (
        <span className="ws-number-delta" data-trend={trend.dir} key={trend.by + ":" + value}>
          {(trend.by > 0 ? "+" : "−") + Math.abs(trend.by) + (unit ? " " + unit : "")}
        </span>
      )}
    </>
  );
}

// Bars load settled. When progress is recorded, the new stretch of work is marked until it is read,
// and reaching 100% plays the one completion moment in the product.
export function Progress({ value, label = "Project completion", instant = false }) {
  const reduced = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, Number(value) || 0));
  const prevRef = useRef(clamped);
  // A live preview (instant) keeps marking the change against the saved value until the form is sent.
  const baselineRef = useRef(clamped);
  const [gain, setGain] = useState(null);
  const [toppedOut, setToppedOut] = useState(false);

  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = clamped;
    if (prev === clamped) return;
    setGain((current) => {
      const from = instant ? baselineRef.current : current ? Math.min(current.from, prev) : prev;
      return clamped > from ? { from, to: clamped, held: instant } : null;
    });
    // Celebrate the recorded value only, never a preview that has not been saved yet.
    if (clamped >= 100 && prev < 100 && !instant) setToppedOut(true);
    else if (clamped < 100) setToppedOut(false);
  }, [clamped, instant]);

  useEffect(() => {
    if (!gain || gain.held) return undefined;
    const timer = window.setTimeout(() => setGain(null), 1800);
    return () => window.clearTimeout(timer);
  }, [gain]);

  useEffect(() => {
    if (!toppedOut) return undefined;
    const timer = window.setTimeout(() => setToppedOut(false), 1600);
    return () => window.clearTimeout(timer);
  }, [toppedOut]);

  return (
    <div className="ad-progress" data-topped-out={toppedOut || undefined}>
      <div
        className="ws-progress-track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped}
      >
        <m.div
          className="ws-progress-fill"
          data-complete={clamped >= 100}
          // The fill is full width and slides in from the start edge: a transform the compositor runs
          // alone, where animating width re-lays out the row every frame. The track clips and rounds it.
          initial={false}
          animate={{ x: `${(document.documentElement.dir === "rtl" ? 100 - clamped : clamped - 100)}%` }}
          transition={
            reduced
              ? INSTANT
              : instant
                ? { duration: 0.08, ease: "linear" }
                : enter(DURATION.emphasis)
          }
        />
        <AnimatePresence>
          {gain && (
            <m.span
              key="gain"
              className="ws-progress-gain"
              aria-hidden="true"
              style={{ insetInlineStart: `${gain.from}%`, width: `${gain.to - gain.from}%` }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: reduced ? INSTANT : enter(DURATION.slow, instant ? 0 : 0.25) }}
              exit={{ opacity: 0, transition: reduced ? INSTANT : leave(DURATION.page) }}
            />
          )}
        </AnimatePresence>
      </div>
      <span>
        {clamped}%
        {gain && <small className="ws-progress-gain-label">+{Math.round((gain.to - gain.from) * 10) / 10}</small>}
      </span>
    </div>
  );
}
const dialogStack = [];
const dialogListeners = new Set();
function notifyDialogs() {
  for (const listener of dialogListeners) listener();
}
function subscribeDialogs(listener) {
  dialogListeners.add(listener);
  return () => dialogListeners.delete(listener);
}

// While any dialog is open, one extra history entry stands in for it, so the phone's back gesture
// (iPhone edge swipe, Android back, browser Back) closes the top dialog instead of leaving the page.
// The entry keeps the router's own state, so the router sees the same location throughout.
const sheetHistory = { pushed: false, ignoreNextPop: false, listening: false };
const SHEET_MARK = "wsSheet";

const isTouchSheetViewport = () =>
  typeof window !== "undefined" &&
  Boolean(window.matchMedia?.("(pointer: coarse), (max-width: 760px)").matches);

function holdSheetEntry() {
  if (typeof window === "undefined" || sheetHistory.pushed || !dialogStack.length) return;
  if (!isTouchSheetViewport()) return;
  window.history.pushState({ ...(window.history.state ?? {}), [SHEET_MARK]: true }, "");
  sheetHistory.pushed = true;
}

function releaseSheetEntry() {
  if (typeof window === "undefined") return;
  if (dialogStack.length) {
    holdSheetEntry();
    return;
  }
  if (!sheetHistory.pushed) return;
  sheetHistory.pushed = false;
  // Only step back over our own entry; if a link inside the dialog navigated, the page has moved on.
  if (window.history.state?.[SHEET_MARK]) {
    sheetHistory.ignoreNextPop = true;
    window.history.back();
  }
}

function listenForSheetBack() {
  if (typeof window === "undefined" || sheetHistory.listening) return;
  sheetHistory.listening = true;
  window.addEventListener("popstate", () => {
    if (sheetHistory.ignoreNextPop) {
      sheetHistory.ignoreNextPop = false;
      return;
    }
    if (!sheetHistory.pushed || window.history.state?.[SHEET_MARK]) return;
    sheetHistory.pushed = false;
    const top = dialogStack.at(-1);
    if (!top) return;
    top.requestCloseRef.current(0, { fromBack: true });
    // If the dialog stayed (it asked before discarding typed text), stand the entry back up so the
    // next back gesture asks again rather than leaving the page.
    setTimeout(() => {
      if (dialogStack.includes(top) && !top.closingRef.current) holdSheetEntry();
    }, 0);
  });
}

/** True while any WASLA dialog or drawer covers the page, so lists can hold changes until they are visible. */
export function useAnyDialogOpen(watch = true) {
  // With `watch` off the value is still current on each render, but opening or closing a dialog does
  // not re-render the caller.
  return useSyncExternalStore(watch ? subscribeDialogs : ignoreDialogs, anyDialogOpen, () => false);
}
const anyDialogOpen = () => dialogStack.length > 0;
const ignoreDialogs = () => () => {};

const prefersReducedMotion = () => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

/** +1 when a drawer leaves toward the physical right, -1 toward the left (navigation drawers and RTL flip it). */
function drawerSide(el) {
  const rtl = getComputedStyle(el).direction === "rtl";
  const isNav = Boolean(el.querySelector(":scope > .ws-portal-mobile-nav, :scope > .cl-mobile-nav, :scope > .ad-mobile-nav"));
  return (isNav ? -1 : 1) * (rtl ? -1 : 1);
}

// Exit animation for drawers and modals: transform and opacity only, so it runs on the compositor.
// Closed with a button, Escape or a tap outside, a drawer leaves the way it came in, mirrored: a short
// move toward its edge while it fades, together with the backdrop. Sending a 500px panel across the
// whole screen in a quarter of a second made any dropped frame show as a jump. Swiped away, it keeps
// going under the finger all the way out. A modal sinks and fades.
const DRAWER_EXIT_SHIFT = 40;
function playDialogExit(el, fromX = 0) {
  if (prefersReducedMotion() || typeof el.animate !== "function") return null;
  const isDrawer = el.classList.contains("ad-drawer");
  // Read layout before writing anything, so starting the exit forces no extra style/layout pass.
  const side = isDrawer ? drawerSide(el) : 1;
  const rect = isDrawer ? el.getBoundingClientRect() : null;
  // Mark closing so entrance CSS animations never compete or re-trigger and clicks don't queue mid-exit.
  el.dataset.closing = "true";
  // Far enough to clear the viewport edge, the panel's margin and its shadow, measured from where the
  // panel rests (a swipe has already moved it by fromX).
  const distance = isDrawer
    ? side > 0
      ? window.innerWidth - (rect.left - fromX) + 48
      : rect.right - fromX + 48
    : 0;
  const swiped = isDrawer && fromX !== 0;
  const frames = swiped
    ? [
        { transform: `translate3d(${fromX}px, 0, 0)` },
        { transform: `translate3d(${side * distance}px, 0, 0)` },
      ]
    : isDrawer
      ? [
          { transform: "translate3d(0, 0, 0)", opacity: 1 },
          { transform: `translate3d(${side * DRAWER_EXIT_SHIFT}px, 0, 0)`, opacity: 0 },
        ]
      : [
        { transform: "translate3d(0, 0, 0) scale(1)", opacity: 1 },
        { transform: "translate3d(0, 8px, 0) scale(0.98)", opacity: 0 },
      ];
  // A swipe already carries the panel part of the way, so it finishes in proportionally less time.
  const remaining = swiped ? Math.max(0.4, 1 - Math.abs(fromX) / distance) : 1;
  const duration = swiped ? 250 * remaining : isDrawer ? DURATION.base * 1000 : DURATION.fast * 1000;
  const timing = {
    duration,
    // Accelerate out: leaves from where it is at once, then picks up speed to get out of the way.
    easing: "cubic-bezier(0.4, 0, 1, 1)",
    fill: "forwards",
  };
  try {
    el.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing: "linear", fill: "forwards", pseudoElement: "::backdrop" });
  } catch {
    // Older engines cannot animate ::backdrop; the panel still animates cleanly.
  }
  return el.animate(frames, timing);
}

/**
 * True when focus sits on a real control outside `closing` (a dialog on its way out): the person has
 * moved on, so a closing dialog must not pull focus back to the button that opened it.
 */
export function focusIsElsewhere(closing) {
  const active = document.activeElement;
  if (!active || active === document.body || active === document.documentElement || !active.isConnected) return false;
  return !(closing instanceof Element && closing.contains(active));
}

const fieldValue = (field) => (field.type === "checkbox" || field.type === "radio" ? String(field.checked) : field.value);
const isShown = (el) => (typeof el.checkVisibility === "function" ? el.checkVisibility() : el.offsetParent !== null);

// The browser refuses an invalid form field by moving focus to it; a short side-to-side shake says "not this".
export function nudgeInvalidField(field) {
  if (prefersReducedMotion() || typeof field.animate !== "function") return;
  const target = field.closest("label") ?? field;
  target.animate(
    [
      { transform: "none" },
      { transform: "translateX(-5px)" },
      { transform: "translateX(4px)" },
      { transform: "translateX(-2px)" },
      { transform: "none" },
    ],
    { duration: 320, easing: "ease-out" },
  );
}

/**
 * Sliding marker for the current page in a sidebar. Render it inside the active link only; with one id per
 * sidebar it glides from the page you left to the page you opened.
 */
export function NavMarker({ id }) {
  const reduced = useReducedMotion();
  return (
    <m.span
      layoutId={id}
      className="ws-nav-marker"
      aria-hidden="true"
      transition={reduced ? INSTANT : enter(DURATION.slow)}
    />
  );
}

/**
 * Content that steps through a sequence (next / previous record, page 2 → 3). The old step leaves the way you
 * came from and the new one arrives from the direction you moved, so you always know which way you went.
 */
export function StepTransition({ stepKey, index, children, className }) {
  const reduced = useReducedMotion();
  const [step, setStep] = useState({ key: stepKey, index, direction: 0 });
  let direction = step.direction;
  if (step.key !== stepKey) {
    direction = index > step.index ? 1 : index < step.index ? -1 : 0;
    setStep({ key: stepKey, index, direction });
  }
  const rtl = typeof document !== "undefined" && document.documentElement.dir === "rtl";
  const distance = (rtl ? -1 : 1) * 28;
  return (
    <AnimatePresence mode="wait" initial={false} custom={direction}>
      <m.div
        key={stepKey}
        className={className}
        custom={direction}
        variants={{
          enter: (dir) => ({ opacity: 0, x: reduced ? 0 : dir * distance }),
          center: { opacity: 1, x: 0 },
          exit: (dir) => ({ opacity: 0, x: reduced ? 0 : dir * -distance }),
        }}
        initial="enter"
        animate="center"
        exit="exit"
        transition={reduced ? INSTANT : { duration: DURATION.base, ease: EASE_OUT }}
      >
        {children}
      </m.div>
    </AnimatePresence>
  );
}

/**
 * Closes the dialog that holds `from` (an event, or an element inside it) the same way its own X does:
 * the exit plays first, then the dialog's `close` runs. Cancel buttons, links in a navigation drawer and
 * a successful submit use it, so every way out of a dialog looks the same. Outside a dialog, or when the
 * dialog is already on its way out, it calls `fallback` instead (if there is one).
 */
export function dismissDialog(from, fallback) {
  const node = from?.currentTarget ?? from?.target ?? from;
  const el = node instanceof Element ? node.closest("dialog") : null;
  const entry = el ? dialogStack.findLast((item) => item.el === el) : dialogStack.at(-1);
  if (entry && !entry.closingRef.current) {
    entry.requestCloseRef.current(0, { discard: true });
    return;
  }
  if (!entry) fallback?.();
}

/** True while a dialog is playing its exit, so a route change does not unmount it halfway through. */
export function dialogIsClosing() {
  return dialogStack.some((item) => item.closingRef.current);
}

export function Dialog({ title, close, children, drawer = false, compact = false, customHeader = false }) {
  const ref = useRef(null);
  const closeRef = useRef(close);
  closeRef.current = close;
  const closingRef = useRef(false);
  const handedOffRef = useRef(false);
  const [closePending, startCloseTransition] = useTransition();
  // Something typed into a form here that has not been submitted yet. A stray tap outside, Escape or a
  // swipe then asks before throwing it away instead of closing.
  const draftRef = useRef(false);
  // Forms sent from here, with what each field held when it was sent. Sending is not saving: a form
  // that comes back (Go back from a review step, or a refused save that shows its error) still holds
  // unsaved text, so the guard covers it again.
  const sentFormsRef = useRef(new Map());
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const keepEditingRef = useRef(null);
  const lastFieldRef = useRef(null);
  const navigate = useNavigate();

  // A link followed from inside a dialog takes the place of the dialog's history entry, so Back from the
  // page it opens returns to the page underneath in one step rather than two.
  function followLinkInPlace(event) {
    const link = event.target.closest?.("a[href]");
    if (!link || event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (link.target && link.target !== "_self") return;
    if (link.hasAttribute("download") || !window.history.state?.[SHEET_MARK]) return;
    const url = new URL(link.href, window.location.href);
    if (url.origin !== window.location.origin) return;
    event.preventDefault();
    sheetHistory.pushed = false;
    navigate(url.pathname + url.search + url.hash, { replace: true });
  }

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const onEdit = (event) => {
      const field = event.target;
      // Searches and list filters (inside [data-not-draft]) only narrow what's shown: nothing to lose.
      if (!(field instanceof HTMLElement) || !field.form || field.type === "search" || field.closest("[data-not-draft]")) return;
      if (!field.form.querySelector('[type="submit"]')) return;
      draftRef.current = true;
      lastFieldRef.current = field;
    };
    const onSubmit = (event) => {
      const form = event.target;
      if (form instanceof HTMLFormElement && (draftRef.current || sentFormsRef.current.has(form))) {
        const entry = { values: new Map(), reviewed: false };
        for (const field of form.elements) {
          if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) continue;
          if (["hidden", "submit", "button", "file", "search"].includes(field.type) || field.closest("[data-not-draft]")) continue;
          entry.values.set(field, fieldValue(field));
        }
        sentFormsRef.current.set(form, entry);
        // A form hidden right after it was sent has moved on to its review step.
        setTimeout(() => {
          if (form.hidden) entry.reviewed = true;
        }, 0);
      }
      draftRef.current = false;
    };
    el.addEventListener("input", onEdit, true);
    el.addEventListener("submit", onSubmit, true);
    return () => {
      el.removeEventListener("input", onEdit, true);
      el.removeEventListener("submit", onSubmit, true);
    };
  }, []);

  useEffect(() => {
    if (confirmingDiscard) keepEditingRef.current?.focus({ preventScroll: true });
  }, [confirmingDiscard]);

  /**
   * Whether closing now would throw away something typed: an edit since the last send, or a sent form
   * that is back on screen with its text untouched (it went back from review, or its save was refused
   * and says why). A sent form the page cleared, or one that stays open after a save that succeeded, is
   * not a draft.
   */
  function hasDraft() {
    if (draftRef.current) return true;
    const dialog = ref.current;
    const refused = Boolean(dialog) && [...dialog.querySelectorAll('[role="alert"]')].some(
      (alert) => !alert.closest(".ws-discard-bar") && alert.textContent.trim() && isShown(alert),
    );
    for (const [form, entry] of sentFormsRef.current) {
      if (!form.isConnected) {
        sentFormsRef.current.delete(form);
        continue;
      }
      if (form.hidden) {
        entry.reviewed = true;
        continue;
      }
      if (!isShown(form) || !(entry.reviewed || refused)) continue;
      const fields = [...entry.values];
      const untouched = fields.every(([field, value]) => field.isConnected && fieldValue(field) === value);
      if (untouched && fields.some(([, value]) => value.trim())) return true;
    }
    return false;
  }

  function keepEditing() {
    setConfirmingDiscard(false);
    const field = lastFieldRef.current;
    if (field?.isConnected) requestAnimationFrame(() => field.focus({ preventScroll: false }));
  }

  // Every person-initiated close (X, Escape, backdrop) plays the exit first, then hands over to the parent.
  function requestClose(fromX = 0, { discard = false, fromBack = false } = {}) {
    const el = ref.current;
    if (closingRef.current) return;
    if (!discard && hasDraft()) {
      // A drawer dragged toward the edge goes back to where it was while the person decides.
      if (el?.style.transform) {
        const from = el.style.transform;
        el.style.transform = "";
        if (!prefersReducedMotion()) {
          el.animate([{ transform: from }, { transform: "translateX(0)" }], { duration: DURATION.base * 1000, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
        }
      }
      // Back always asks; a second tap outside or Escape takes the question away again.
      setConfirmingDiscard((showing) => fromBack || !showing);
      return;
    }
    setConfirmingDiscard(false);
    const exit = el ? playDialogExit(el, typeof fromX === "number" ? fromX : 0) : null;
    if (el) el.style.transform = "";
    if (!exit) {
      closeRef.current?.();
      return;
    }
    closingRef.current = true;
    // A hidden tab draws no frames, so the exit may never finish; the close must not wait on it.
    const fallback = new Promise((resolve) => setTimeout(resolve, 450));
    Promise.race([exit.finished.catch(() => {}), fallback])
      .then(() => {
        // Leave the top layer on the frame the panel is out of sight, so the page is usable at once.
        if (el.isConnected && el.open) el.close();
        // The parent's re-render after a close can be large (a whole page of tables). As a transition React
        // renders it in slices between frames instead of freezing the page in one long task.
        handedOffRef.current = true;
        startCloseTransition(() => {
          closeRef.current?.();
        });
      });
  }
  // Runs once the parent's close has committed and this dialog is still mounted: the parent chose to keep
  // it (it asked a question first, say), so it comes back exactly as it was.
  useEffect(() => {
    if (closePending || !handedOffRef.current) return;
    handedOffRef.current = false;
    closingRef.current = false;
    const el = ref.current;
    if (!el?.isConnected) return;
    delete el.dataset.closing;
    el.getAnimations({ subtree: true })
      .filter((animation) => animation.effect?.target === el)
      .forEach((animation) => animation.cancel());
    if (!el.open && dialogStack.some((item) => item.el === el)) el.showModal();
  }, [closePending]);
  const requestCloseRef = useRef(requestClose);
  requestCloseRef.current = requestClose;
  const hasDraftRef = useRef(hasDraft);
  hasDraftRef.current = hasDraft;

  // A refused submit shakes each field the browser flagged, inside this dialog only.
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const onInvalid = (event) => nudgeInvalidField(event.target);
    el.addEventListener("invalid", onInvalid, true);
    return () => el.removeEventListener("invalid", onInvalid, true);
  }, []);

  // On touch screens a drawer follows the finger toward the edge it came from; let go past a third of its
  // width (or flick) and it leaves, otherwise it settles back. Vertical scrolling and inner scrollers win.
  useEffect(() => {
    const el = ref.current;
    if (!el || !drawer) return undefined;
    let start = null;
    let tracking = false;
    let dx = 0;
    let side = 1;
    let last = { x: 0, t: 0 };
    let velocity = 0;

    const reset = () => {
      start = null;
      tracking = false;
      dx = 0;
      velocity = 0;
    };
    const onDown = (event) => {
      if (event.pointerType !== "touch" || closingRef.current || dialogStack.at(-1)?.el !== el) return;
      if (event.target.closest?.("input, textarea, select, .ad-table-wrap, [data-no-swipe]")) return;
      start = { x: event.clientX, y: event.clientY };
      last = { x: event.clientX, t: event.timeStamp };
      side = drawerSide(el);
    };
    const onMove = (event) => {
      if (!start) return;
      const mx = event.clientX - start.x;
      const my = event.clientY - start.y;
      if (!tracking) {
        if (Math.abs(mx) < 10 && Math.abs(my) < 10) return;
        if (Math.abs(my) > Math.abs(mx) || Math.sign(mx) !== side) {
          reset();
          return;
        }
        tracking = true;
      }
      dx = side > 0 ? Math.max(0, mx) : Math.min(0, mx);
      const dt = Math.max(1, event.timeStamp - last.t);
      velocity = (event.clientX - last.x) / dt;
      last = { x: event.clientX, t: event.timeStamp };
      el.style.transform = `translateX(${dx}px)`;
    };
    const onEnd = (event) => {
      if (!start) return;
      const wasTracking = tracking;
      const travelled = dx;
      const flick = velocity * side > 0.5 && Math.abs(travelled) > 40;
      reset();
      if (!wasTracking) return;
      if (event.type !== "pointercancel" && (Math.abs(travelled) > el.offsetWidth / 3 || flick)) {
        requestCloseRef.current(travelled);
        return;
      }
      el.style.transform = "";
      if (!prefersReducedMotion() && typeof el.animate === "function") {
        el.animate([{ transform: `translateX(${travelled}px)` }, { transform: "none" }], {
          duration: DURATION.slow * 1000,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        });
      }
    };

    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onEnd);
    el.addEventListener("pointercancel", onEnd);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onEnd);
      el.removeEventListener("pointercancel", onEnd);
    };
  }, [drawer]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const activeBeforeOpen = document.activeElement;
    const previousFocus =
      activeBeforeOpen instanceof HTMLElement &&
      activeBeforeOpen !== document.body &&
      activeBeforeOpen !== document.documentElement
        ? activeBeforeOpen
        : null;
    const entry = { el, closeRef, requestCloseRef, closingRef };
    let closingFromEffect = false;
    dialogStack.push(entry);
    notifyDialogs();
    listenForSheetBack();
    holdSheetEntry();

    if (!el.open) el.showModal();
    if (document.activeElement === el) {
      const initialTarget = el.querySelector(".ad-nav-close, .ad-dialog-head .wasla-icon");
      if (initialTarget instanceof HTMLElement) initialTarget.focus({ preventScroll: true });
    }
    document.documentElement.classList.add("ws-dialog-open");

    let cancelHandled = false;
    const handleNativeCancel = (event) => {
      event.preventDefault();
      if (dialogStack.at(-1)?.el !== el) return;
      cancelHandled = true;
      requestCloseRef.current();
      requestAnimationFrame(() => {
        cancelHandled = false;
      });
    };
    const handleNativeClose = () => {
      // Ignore stale async "close" events queued by StrictMode cleanup or our own exit close.
      if (closingFromEffect || closingRef.current || el.open) return;
      if (cancelHandled) {
        cancelHandled = false;
      } else if (hasDraftRef.current()) {
        // The browser closed it on its own (a repeated Escape can no longer be refused): what was typed
        // stays, the dialog comes straight back and asks before anything is thrown away.
        el.showModal();
        setConfirmingDiscard(true);
        return;
      } else {
        closeRef.current?.();
      }
      requestAnimationFrame(() => {
        if (el.isConnected && !el.open && dialogStack.includes(entry)) {
          el.showModal();
        }
      });
    };
    el.addEventListener("cancel", handleNativeCancel);
    el.addEventListener("close", handleNativeClose);

    return () => {
      closingFromEffect = true;
      el.removeEventListener("cancel", handleNativeCancel);
      el.removeEventListener("close", handleNativeClose);
      const idx = dialogStack.lastIndexOf(entry);
      if (idx >= 0) dialogStack.splice(idx, 1);
      notifyDialogs();
      // Deferred so a dialog that replaces this one (next record) keeps the same history entry.
      setTimeout(releaseSheetEntry, 0);
      if (el.open) el.close();
      if (!document.querySelector("dialog[open]")) {
        document.documentElement.classList.remove("ws-dialog-open");
      }
      requestAnimationFrame(() => {
        const topEntry = dialogStack.at(-1);
        if (topEntry?.el?.isConnected && topEntry.el.open) {
          if (previousFocus?.isConnected && topEntry.el.contains(previousFocus)) {
            previousFocus.focus({ preventScroll: true });
          } else {
            const closeBtn = topEntry.el.querySelector(".ad-nav-close, .ad-dialog-head .wasla-icon");
            (closeBtn instanceof HTMLElement ? closeBtn : topEntry.el).focus({ preventScroll: true });
          }
          return;
        }
        // The dialog left the screen before it unmounted, so the person may already be somewhere else
        // (typing in a search box, say). Focus goes back only if nothing else has it.
        if (focusIsElsewhere(el)) return;
        if (previousFocus?.isConnected) {
          previousFocus.focus({ preventScroll: true });
          return;
        }
        const active = document.activeElement;
        if (!active || active === document.body) {
          const main = document.querySelector("main[tabindex]");
          if (main instanceof HTMLElement) main.focus({ preventScroll: true });
        }
      });
    };
  }, []);

  const dialogClass = drawer ? "ad-drawer" : compact ? "ad-modal ad-modal--compact" : "ad-modal";

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-label={title}
      className={dialogClass}
      onClickCapture={followLinkInPlace}
      onClick={(e) => {
        if (dialogStack.at(-1)?.el !== ref.current) return;
        if (e.target === e.currentTarget) {
          const b = e.currentTarget.getBoundingClientRect();
          if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) {
            e.stopPropagation();
            requestClose(0);
          }
        }
      }}
    >
      {!customHeader && (
        <header className="ad-dialog-head">
          <h2>{title}</h2>
          <button type="button" className="wasla-icon" aria-label="Close dialog" onClick={() => requestClose(0)}>
            <X size={20} aria-hidden="true" />
          </button>
        </header>
      )}
      {confirmingDiscard && (
        <div className="ws-discard-bar" role="alertdialog" aria-label="Discard what you entered?">
          <p>Discard what you’ve entered?</p>
          <button type="button" className="ad-secondary" ref={keepEditingRef} onClick={keepEditing}>
            Keep editing
          </button>
          <button
            type="button"
            className="wasla-primary"
            onClick={() => {
              draftRef.current = false;
              sentFormsRef.current.clear();
              requestClose(0, { discard: true });
            }}
          >
            Discard
          </button>
        </div>
      )}
      {children}
    </dialog>
  );
}
