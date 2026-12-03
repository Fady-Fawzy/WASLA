// These small controls keep the dashboard panels and lists consistent.
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, Check, CheckCircle2, ChevronDown, X } from "lucide-react";
import { DURATION, INSTANT, enter, leave } from "../utils/motion";
import "./DashboardUI.css";

export function PortalNotice({ message, onDismiss }) {
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!message || !onDismiss) return undefined;
    const timer = window.setTimeout(onDismiss, 4500);
    return () => window.clearTimeout(timer);
  }, [message, onDismiss]);

  return (
    <div role="status" aria-live="polite">
      <AnimatePresence initial={false}>
        {message && (
          // The outer layer opens and closes the space, so the page below glides instead of jumping.
          <motion.div
            key={message}
            className="ws-notice-slot"
            initial={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto", transition: enter(DURATION.slow) }}
            exit={reduced ? { opacity: 0, transition: leave() } : { opacity: 0, height: 0, transition: leave(DURATION.base) }}
          >
            <motion.div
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
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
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
        <motion.span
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
    <section id={id} tabIndex={id ? -1 : undefined} className={"ad-panel " + className}>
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
export function Badge({ children }) {
  const tone = ["Rejected", "Cancelled", "Inactive", "Urgent"].includes(children)
    ? "red"
    : ["High", "On hold", "Open", "Pending", "Scheduled", "Submitted", "Dispatched"].includes(children)
      ? "amber"
      : [
          "Verified",
          "Resolved",
          "Approved",
          "Accepted",
          "Received",
          "Completed",
          "In progress",
          "Selected",
          "Active",
          "Available",
        ].includes(children)
        ? "green"
        : "gray";
  return <span className={"ad-badge " + tone}>{children}</span>;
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
export function DataTable({ headers, rows, rowKeys, empty = "No matching records." }) {
  if (!rows.length) return <p className="ad-empty">{empty}</p>;
  return (
    <div className="ad-table-wrap" role="region" aria-label={headers.join(", ")} tabIndex={0}>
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
          {rows.map((row, i) => (
            <tr key={rowKeys?.[i] ?? i} role="row">
              {row.map((value, j) => (
                <td key={j} role="cell">
                  <span className="ad-cell-label" aria-hidden="true">{headers[j]}</span>
                  <div className="ad-cell-value">{displayValue(value)}</div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function OpenLink({ children, onClick }) {
  return (
    <button type="button" className="ad-link" onClick={onClick}>
      {children}
      <ArrowUpRight size={14} aria-hidden="true" />
    </button>
  );
}
export function DetailText({ title, children, className = "" }) {
  const headingId = useId();
  return (
    <section className="ws-detail-section" aria-labelledby={headingId}>
      <h3 id={headingId}>{title}</h3>
      <p className={"ws-detail-copy " + className}>{displayValue(children)}</p>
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

export function Facts({ values, textKeys = [] }) {
  return (
    <dl className="ad-facts">
      {Object.entries(values).map(([k, v]) => (
        <div key={k} className={textKeys.includes(k) ? "ad-fact-text" : undefined}>
          <dt>{k}</dt>
          <dd>{displayValue(v)}</dd>
        </div>
      ))}
    </dl>
  );
}
export function AnimatedNumber({ value }) {
  const reduced = useReducedMotion();
  const isNumeric = typeof value === "number" && Number.isFinite(value);
  const [display, setDisplay] = useState(() => (isNumeric && !reduced ? 0 : value));
  const prevRef = useRef(isNumeric && !reduced ? 0 : value);

  useEffect(() => {
    if (!isNumeric || reduced) {
      prevRef.current = value;
      setDisplay(value);
      return undefined;
    }
    const startValue = typeof prevRef.current === "number" ? prevRef.current : 0;
    const endValue = value;
    prevRef.current = endValue;
    if (startValue === endValue) {
      setDisplay(endValue);
      return undefined;
    }
    const duration = Math.min(520, Math.max(240, Math.abs(endValue - startValue) * 32));
    const startTime = performance.now();
    let frameId = 0;
    const tick = (now) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(startValue + (endValue - startValue) * eased));
      if (progress < 1) frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [value, isNumeric, reduced]);

  return <>{isNumeric ? display : value}</>;
}

export function Progress({ value, label = "Project completion", instant = false }) {
  const reduced = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className="ad-progress">
      <div
        className="ws-progress-track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped}
      >
        <motion.div
          className="ws-progress-fill"
          data-complete={clamped >= 100}
          initial={reduced || instant ? false : { width: 0 }}
          animate={{ width: `${clamped}%` }}
          transition={
            reduced
              ? INSTANT
              : instant
                ? { duration: 0.08, ease: "linear" }
                : enter(DURATION.emphasis)
          }
        />
      </div>
      <span>{clamped}%</span>
    </div>
  );
}
const dialogStack = [];

export function Dialog({ title, close, children, drawer = false, compact = false, customHeader = false }) {
  const ref = useRef(null);
  const closeRef = useRef(close);
  closeRef.current = close;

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
    const entry = { el, closeRef };
    let closingFromEffect = false;
    dialogStack.push(entry);

    if (!el.open) el.showModal();
    if (document.activeElement === el) {
      const initialTarget = el.querySelector(".ad-nav-close, .ad-dialog-head .ad-icon");
      if (initialTarget instanceof HTMLElement) initialTarget.focus({ preventScroll: true });
    }
    document.documentElement.classList.add("ws-dialog-open");

    let cancelHandled = false;
    const handleNativeCancel = (event) => {
      event.preventDefault();
      if (dialogStack.at(-1)?.el !== el) return;
      cancelHandled = true;
      closeRef.current?.();
      requestAnimationFrame(() => {
        cancelHandled = false;
      });
    };
    const handleNativeClose = () => {
      // Ignore stale async "close" events queued by React StrictMode cleanup before re-opening.
      if (closingFromEffect || el.open) return;
      if (cancelHandled) {
        cancelHandled = false;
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
            const closeBtn = topEntry.el.querySelector(".ad-nav-close, .ad-dialog-head .ad-icon");
            (closeBtn instanceof HTMLElement ? closeBtn : topEntry.el).focus({ preventScroll: true });
          }
          return;
        }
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
      onClick={(e) => {
        if (dialogStack.at(-1)?.el !== ref.current) return;
        if (e.target === e.currentTarget) {
          const b = e.currentTarget.getBoundingClientRect();
          if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) {
            e.stopPropagation();
            closeRef.current?.();
          }
        }
      }}
    >
      {!customHeader && (
        <header className="ad-dialog-head">
          <h2>{title}</h2>
          <button type="button" className="ad-icon" aria-label="Close dialog" onClick={() => closeRef.current?.()}>
            <X size={20} aria-hidden="true" />
          </button>
        </header>
      )}
      {children}
    </dialog>
  );
}
