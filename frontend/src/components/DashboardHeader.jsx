import { useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Bell, ChevronDown, ChevronRight, Mail, Menu, Search, X } from "lucide-react";
import { useAccountExit } from "../hooks/useAccountExit";
import logo from "../assets/wasla-auth-logo.webp";
import "./DashboardHeader.css";

function WorkspaceSearch({ getRows, open, limit }) {
  const [query, setQuery] = useState(""),
    [focus, setFocus] = useState(false);
  const searchId = useId();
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
  const results = searchTerm ? getRows()
    .filter((r) => r.slice(1).join(" ").toLowerCase().includes(searchTerm))
    .slice(0, limit) : [];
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
      <button type="button" ref={phoneSearchButton} className="ad-icon ws-phone-search"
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
          name="workspace-search"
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
        {focus && searchTerm && (
          <div className="ad-search-results">
            {results.length ? (
              results.map((r) => (
                <button key={r[0] + ":" + r[1]} type="button" onClick={() => choose(r)}>
                  <strong>{r[1]}</strong>
                  <small>{r[2]}</small>
                </button>
              ))
            ) : (
              <p>No matching records.</p>
            )}
          </div>
        )}
      </div>
    </>
  );
}

export function WorkspaceBrand({ role, home, close }) {
  return (
    <header className="ad-brand">
      <Link to={home} onClick={close} aria-label={"WASLA " + role + " overview"}>
        <img src={logo} width="108" height="72" alt="" />
        <span>{role}<br />workspace</span>
      </Link>
      {close && <button type="button" className="ad-nav-close" onClick={close} aria-label="Close navigation"><X size={19} aria-hidden="true" /></button>}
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
      <Link to={pathFor("profile")} onClick={closeMenu}>My Profile</Link>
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

export default function DashboardHeader({ workspace, home, title, getRows, open, searchLimit = 10,
  onNavigation, messagesTo, activityLabel, onActivity, hasActivity, profile, profileLabel, profileRef, children }) {
  return (
    <header className="ad-top">
      <img className="ws-phone-logo" src={logo} alt="WASLA" width="46" height="38" />
      <button type="button" className="ad-icon ad-menu" aria-label="Open navigation" onClick={onNavigation}>
        <Menu size={20} aria-hidden="true" />
      </button>
      <nav className="ad-crumb" aria-label="Breadcrumb">
        <Link to={home}>{workspace}</Link><ChevronRight size={14} aria-hidden="true" /><strong aria-current="page">{title}</strong>
      </nav>
      <WorkspaceSearch getRows={getRows} open={open} limit={searchLimit} />
      <div className="ad-top-actions">
        {messagesTo && <Link className="ad-icon" aria-label="Open messages" to={messagesTo}><Mail size={18} aria-hidden="true" /></Link>}
        <button type="button" className="ad-icon ad-bell" aria-label={activityLabel} aria-haspopup="dialog" onClick={onActivity}>
          <Bell size={18} aria-hidden="true" />{hasActivity && <i aria-hidden="true" />}
        </button>
        <details ref={profileRef} className="ad-profile"
          onKeyDown={(event) => { if (event.key === "Escape") { event.currentTarget.open = false; event.currentTarget.querySelector("summary").focus(); } }}
          onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}>
          <summary aria-label={profileLabel}>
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
