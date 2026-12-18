import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Link, useNavigate } from "react-router";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { EASE_OUT } from "../utils/motion";
import { Bell, ChevronDown, ChevronRight, Mail, Menu, Moon, Search, Sun, X } from "lucide-react";
import { useAccountExit } from "../hooks/useAccountExit";
import { getTheme, setTheme, subscribeTheme, themeOrigin } from "../utils/theme";
import logo from "../assets/wasla-auth-logo.webp";
import logoDark from "../assets/wasla-auth-logo-dark.webp";
import { dismissDialog } from "./DashboardUI";
import "./DashboardHeader.css";

function QuickThemeToggle() {
  const theme = useSyncExternalStore(subscribeTheme, getTheme, getTheme);
  const reduced = useReducedMotion();
  const isDark = theme === "dark";
  return (
    <button
      type="button"
      className="wasla-icon ws-theme-toggle"
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
      aria-pressed={isDark}
      onClick={(event) => setTheme(isDark ? "light" : "dark", themeOrigin(event.currentTarget))}
    >
      <AnimatePresence mode="wait" initial={false}>
        <m.span
          key={theme}
          className="ws-theme-toggle-icon"
          initial={reduced ? false : { opacity: 0, rotate: isDark ? -40 : 40, scale: 0.7 }}
          animate={{ opacity: 1, rotate: 0, scale: 1 }}
          exit={reduced ? undefined : { opacity: 0, rotate: isDark ? 40 : -40, scale: 0.7 }}
          transition={{ duration: 0.18, ease: EASE_OUT }}
        >
          {isDark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
        </m.span>
      </AnimatePresence>
    </button>
  );
}

// What each kind of result is, for portals whose rows don't name it themselves.
const resultKinds = {
  projects: "Project", tasks: "Task", inspections: "Site inspection", quotes: "Quotation", requests: "Request",
  conversations: "Conversation", complaints: "Complaint", materialRequests: "Material request", transfers: "Transfer",
  offers: "Offer", payments: "Payment",
};

/** The part of a result that matched what was typed is marked, so the eye finds why it was listed. */
function Highlight({ text, term }) {
  const value = String(text ?? "");
  const at = term ? value.toLowerCase().indexOf(term) : -1;
  if (at < 0) return value;
  return (
    <>
      {value.slice(0, at)}
      <mark>{value.slice(at, at + term.length)}</mark>
      {value.slice(at + term.length)}
    </>
  );
}

function WorkspaceSearch({ getRows, source, open, limit }) {
  const [query, setQuery] = useState(""),
    [focus, setFocus] = useState(false);
  const searchId = useId();
  const resultsId = useId();
  const searchRef = useRef(null);
  const phoneSearchButton = useRef(null);
  const [phoneSearchOpen, setPhoneSearchOpen] = useState(false);
  useEffect(() => {
    if (phoneSearchOpen) searchRef.current?.focus();
  }, [phoneSearchOpen]);
  useEffect(() => {
    function shortcut(e) {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        setFocus(true);
        if (window.matchMedia("(max-width: 650px)").matches) setPhoneSearchOpen(true);
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  const searchTerm = query.trim().toLowerCase();
  // The searchable text is built when a search starts and again when the records change (source), not
  // for every row on every key.
  const getRowsRef = useRef(getRows);
  getRowsRef.current = getRows;
  const searching = Boolean(searchTerm);
  const index = useMemo(
    () => (searching ? getRowsRef.current().map((row) => [row, row.slice(1).join(" ").toLowerCase()]) : []),
    [searching, source],
  );
  const results = [];
  for (const [row, text] of index) {
    if (results.length >= limit) break;
    if (text.includes(searchTerm)) results.push(row);
  }
  function choose(row) {
    // A result button disappears on selection. Give the dialog a stable return target.
    const returnTarget = phoneSearchOpen && window.matchMedia("(max-width: 650px)").matches
      ? phoneSearchButton.current : searchRef.current;
    returnTarget.focus({ preventScroll: true });
    open(row[0], row[1]);
    setQuery("");
    setFocus(false);
    setPhoneSearchOpen(false);
  }
  function closePhoneSearch() {
    setPhoneSearchOpen(false);
    setFocus(false);
    phoneSearchButton.current?.focus();
  }
  return (
    <>
      <button type="button" ref={phoneSearchButton} className="wasla-icon ws-phone-search"
        aria-label="Search workspace" aria-expanded={phoneSearchOpen} aria-controls={searchId}
        onClick={() => phoneSearchOpen ? closePhoneSearch() : setPhoneSearchOpen(true)}>
        {phoneSearchOpen ? <X size={19} aria-hidden="true" /> : <Search size={19} aria-hidden="true" />}
      </button>
      <div
        className="ad-search"
        id={searchId}
        data-expanded={phoneSearchOpen}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            if (phoneSearchOpen && window.matchMedia("(max-width: 650px)").matches) {
              closePhoneSearch();
              return;
            }
            searchRef.current.focus();
            setFocus(false);
            return;
          }
          if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
          if (!focus && searchTerm && e.key === "ArrowDown") {
            e.preventDefault();
            setFocus(true);
            return;
          }
          const buttons = [...e.currentTarget.querySelectorAll(".ad-search-results button")];
          if (!buttons.length) return;
          e.preventDefault();
          const index = buttons.indexOf(document.activeElement);
          if (e.key === "ArrowUp" && index <= 0) searchRef.current.focus();
          else buttons[Math.min(buttons.length - 1, index + (e.key === "ArrowDown" ? 1 : -1))].focus();
        }}
        onBlur={(e) => {
          if (e.currentTarget.contains(e.relatedTarget)) return;
          setFocus(false);
          if (e.relatedTarget && e.relatedTarget !== phoneSearchButton.current) setPhoneSearchOpen(false);
        }}
      >
        <Search size={16} aria-hidden="true" />
        <input
          aria-label="Search workspace"
          aria-controls={focus && searchTerm ? resultsId : undefined}
          name="workspace-search"
          enterKeyHint="search"
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          ref={searchRef}
          placeholder="Search workspace…"
          value={query}
          onFocus={() => setFocus(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setFocus(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && focus && searchTerm && results[0]) {
              e.preventDefault();
              choose(results[0]);
            }
          }}
        />
        <kbd aria-hidden="true">Ctrl K</kbd>
        <span className="ad-sr" role="status" aria-live="polite">
          {focus && searchTerm
            ? results.length
              ? `${results.length} ${results.length === 1 ? "result" : "results"}. Press the down arrow to go through them.`
              : "No results."
            : ""}
        </span>
        {focus && searchTerm && (
          <div className="ad-search-results" id={resultsId} role="group" aria-label="Search results">
            {results.length ? (
              results.map((r) => (
                <button key={r[0] + ":" + r[1]} type="button" onClick={() => choose(r)}>
                  <span className="ws-search-result-head">
                    <strong><Highlight text={r[3] ?? r[1]} term={searchTerm} /></strong>
                    {(r[4] ?? resultKinds[r[0]]) && <span className="ws-search-kind">{r[4] ?? resultKinds[r[0]]}</span>}
                  </span>
                  <small><Highlight text={r[2]} term={searchTerm} /></small>
                </button>
              ))
            ) : (
              <p>Nothing matches “{query.trim()}”. Try a reference number, a name or a word from the title.</p>
            )}
          </div>
        )}
      </div>
    </>
  );
}

export function WorkspaceBrand({ role, home, close }) {
  const theme = useSyncExternalStore(subscribeTheme, getTheme, () => "light");
  return (
    <header className="ad-brand">
      <Link to={home} onClick={close ? (event) => dismissDialog(event, close) : undefined} aria-label={role + " workspace, WASLA overview"}>
        <img src={theme === "dark" ? logoDark : logo} width="108" height="72" alt="" />
        <span>{role}<br />workspace</span>
      </Link>
      {close && <button type="button" className="ad-nav-close" onClick={(event) => dismissDialog(event, close)} aria-label="Close navigation"><X size={19} aria-hidden="true" /></button>}
    </header>
  );
}

export function PortalAccountMenu({ pathFor, accounts, currentId, onSwitch, onSignOut }) {
  const navigate = useNavigate();
  const requestExit = useAccountExit();
  function closeMenu(event) {
    event.currentTarget.closest("details").open = false;
  }
  return (
    <>
      <Link to={pathFor("profile")} onClick={closeMenu}>My profile</Link>
      <Link to={pathFor("settings")} onClick={closeMenu}>Settings</Link>
      {onSwitch && <>
        <small>Switch account (dev)</small>
        {accounts.map((item) => (
          <button type="button" key={item.userId} aria-pressed={item.userId === currentId}
            onClick={(event) => { closeMenu(event); if (item.userId !== currentId) requestExit(() => onSwitch(item.userId)); }}>
            {item.displayRef} · {item.name}
          </button>
        ))}
      </>}
      {onSignOut && <button type="button" onClick={(event) => {
        closeMenu(event);
        requestExit(async () => { await onSignOut(); navigate("/", { replace: true }); });
      }}>Sign out</button>}
    </>
  );
}

export default function DashboardHeader({ workspace, home, title, getRows, searchSource, open, searchLimit = 10,
  onNavigation, messagesTo, activityLabel, onActivity, hasActivity, profile, profileLabel, profileRef, children }) {
  const theme = useSyncExternalStore(subscribeTheme, getTheme, () => "light");
  return (
    <header className="wasla-top">
      <img className="ws-phone-logo" src={theme === "dark" ? logoDark : logo} alt="WASLA" width="46" height="38" />
      <button type="button" className="wasla-icon ad-menu" aria-label="Open navigation" onClick={onNavigation}>
        <Menu size={20} aria-hidden="true" />
      </button>
      <nav className="ad-crumb" aria-label="Breadcrumb">
        <Link to={home}>{workspace}</Link><ChevronRight size={14} aria-hidden="true" /><strong aria-current="page">{title}</strong>
      </nav>
      <WorkspaceSearch getRows={getRows} source={searchSource} open={open} limit={searchLimit} />
      <div className="ad-top-actions">
        <QuickThemeToggle />
        {messagesTo && <Link className="wasla-icon" aria-label="Open messages" to={messagesTo}><Mail size={18} aria-hidden="true" /></Link>}
        <button type="button" className="wasla-icon ad-bell" aria-label={hasActivity ? `${activityLabel} (new items)` : activityLabel} aria-haspopup="dialog" onClick={onActivity}>
          <Bell size={18} aria-hidden="true" />{hasActivity && <i aria-hidden="true" />}
        </button>
        <details ref={profileRef} className="ad-profile"
          onKeyDown={(event) => { if (event.key === "Escape") { event.currentTarget.open = false; event.currentTarget.querySelector("summary").focus(); } }}
          onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}>
          {/* The spoken name starts with what is written on the button (WCAG 2.5.3), then says what it opens. */}
          <summary aria-label={[profile.name, profile.subtitle].filter(Boolean).join(" ") + ", " + profileLabel.toLowerCase()}>
            <span>{profile.avatar ? <img src={profile.avatar} width="36" height="36" alt="" /> : profile.initials}</span>
            <div><b>{profile.name}</b><small>{profile.subtitle}</small></div>
            <ChevronDown size={14} aria-hidden="true" />
          </summary>
          <div>
            <button type="button" className="ws-mobile-activity" onClick={(event) => {
              const menu = event.currentTarget.closest("details");
              menu.open = false;
              menu.querySelector("summary").focus({ preventScroll: true });
              onActivity();
            }}>{activityLabel}</button>
            {children}
          </div>
        </details>
      </div>
    </header>
  );
}
