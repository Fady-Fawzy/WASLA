// This navigation keeps frequent workspace destinations within reach on phones.
import { useId } from "react";
import { NavLink, useLocation } from "react-router";
import { useReducedMotion } from "motion/react";
import { Menu } from "lucide-react";
import { NavMarker } from "./DashboardUI";

/** How many things behind a tab need attention ("6 waiting"); nothing is shown at zero. */
function Count({ count, label }) {
  if (!count) return null;
  return (
    <>
      <b className="ws-phone-count" aria-hidden="true">{count > 99 ? "99+" : count}</b>
      <span className="ad-sr">, {count} {label}</span>
    </>
  );
}

const samePath = (a, b) => a.replace(/\/+$/, "") === b.replace(/\/+$/, "");

/**
 * items: { label, icon, to } links or { label, icon, onClick, expanded } buttons.
 * Either may carry count + countLabel ("waiting", "overdue") to show how many things need attention.
 */
export default function PhoneNavigation({ items, onMenu, menuOpen }) {
  const markerId = useId() + "-phone-marker";
  const location = useLocation();
  const reduced = useReducedMotion();
  // As in native iPhone apps, tapping the tab you are already on takes you back to the top of it.
  function backToTop(event, to) {
    if (!samePath(location.pathname, to) || location.search || location.hash) return;
    event.preventDefault();
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
  }
  return (
    <nav className="ws-phone-nav" aria-label="Quick navigation">
      {items.map(({ label, icon: Icon, to, onClick, expanded, count, countLabel = "waiting" }) => (
        to ? (
          <NavLink key={label} to={to} end onClick={(event) => backToTop(event, to)}>
            {({ isActive }) => (
              <>
                {isActive && <NavMarker id={markerId} />}
                <Icon size={20} aria-hidden="true" /><span>{label}</span>
                <Count count={count} label={countLabel} />
              </>
            )}
          </NavLink>
        ) : (
          <button key={label} type="button" onClick={onClick} aria-haspopup="dialog" aria-expanded={expanded}>
            <Icon size={20} aria-hidden="true" /><span>{label}</span>
            <Count count={count} label={countLabel} />
          </button>
        )
      ))}
      <button type="button" onClick={onMenu} aria-haspopup="dialog" aria-expanded={menuOpen}>
        <Menu size={20} aria-hidden="true" /><span>Menu</span>
      </button>
    </nav>
  );
}
