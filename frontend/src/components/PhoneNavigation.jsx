// This navigation keeps frequent workspace destinations within reach on phones.
import { useId } from "react";
import { NavLink } from "react-router";
import { Menu } from "lucide-react";
import { NavMarker } from "./DashboardUI";

export default function PhoneNavigation({ items, onMenu, menuOpen }) {
  const markerId = useId() + "-phone-marker";
  return (
    <nav className="ws-phone-nav" aria-label="Quick navigation">
      {items.map(({ label, icon: Icon, to, onClick, expanded }) => (
        to ? (
          <NavLink key={label} to={to} end>
            {({ isActive }) => (
              <>
                {isActive && <NavMarker id={markerId} />}
                <Icon size={20} aria-hidden="true" /><span>{label}</span>
              </>
            )}
          </NavLink>
        ) : (
          <button key={label} type="button" onClick={onClick} aria-haspopup="dialog" aria-expanded={expanded}>
            <Icon size={20} aria-hidden="true" /><span>{label}</span>
          </button>
        )
      ))}
      <button type="button" onClick={onMenu} aria-haspopup="dialog" aria-expanded={menuOpen}>
        <Menu size={20} aria-hidden="true" /><span>Menu</span>
      </button>
    </nav>
  );
}
