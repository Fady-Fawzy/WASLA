// These shortcuts keep the current overview section within reach.
import { useEffect, useState } from "react";
import { ListTree } from "lucide-react";
import { can } from "./operations";

const sections = [
  ["decisions", "Decisions"],
  ["projects", "Projects", "Projects"],
  ["inventory", "Inventory", "Inventory"],
  ["procurement", "Procurement", "Procurement"],
  ["finance", "Finance", "Finance"],
  ["communication", "Communication", "Communication"],
  ["reports", "Reports", "Management"],
];
export default function OverviewNavigation({ profile }) {
  const [current, setCurrent] = useState("decisions");
  const visible = sections.filter(([, , group]) => !group || can(profile, group));
  useEffect(() => {
    const panels = sections.map(([id]) => document.getElementById(id)).filter(Boolean);
    let frame = 0;
    function update() {
      frame = 0;
      const passed = panels.filter((panel) => panel.getBoundingClientRect().top <= 90);
      const atBottom =
        window.scrollY > 0 &&
        Math.ceil(window.innerHeight + window.scrollY) >= document.documentElement.scrollHeight;
      const last = atBottom ? panels.at(-1) : passed.at(-1);
      setCurrent(last?.id ?? "decisions");
    }
    function onScroll() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [profile]);
  return (
    <nav className="ad-section-nav" aria-label="Overview sections">
      <ListTree size={17} aria-hidden="true" />
      <div>
        {visible.map(([id, label]) => (
          <a key={id} href={"#" + id} aria-current={id === current ? "location" : undefined}>
            {label}
          </a>
        ))}
      </div>
      <label>
        Jump to section
        <select
          aria-label="Jump to section"
          value={current}
          onChange={(e) => {
            window.location.hash = e.target.value;
            document.getElementById(e.target.value)?.focus({ preventScroll: true });
          }}
        >
          {visible.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
    </nav>
  );
}
