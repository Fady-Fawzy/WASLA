// Persists and applies the global WASLA light/dark theme across all portals and auth screens.
const STORAGE_KEY = "wasla.theme";
const listeners = new Set();
const PAPER = { light: "#f5f2eb", dark: "#14191b" };
let themeRun = 0;

export function getTheme() {
  if (typeof document !== "undefined") {
    const attr = document.documentElement.dataset.theme;
    if (attr === "dark" || attr === "light") return attr;
  }
  try {
    return localStorage.getItem(STORAGE_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function applyTheme(theme) {
  const next = theme === "dark" ? "dark" : "light";
  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = next;
    document.documentElement.style.colorScheme = next;
    // Phone browsers tint the status bar and toolbar with this; keep it on the page's paper colour.
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", PAPER[next]);
  }
  return next;
}

/** Centre of the control that was pressed, as the `origin` for setTheme. */
export function themeOrigin(el) {
  const box = el.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/**
 * @param origin optional { x, y } viewport point (the toggle that was pressed). When given, dark spreads
 *               out from that point and light is the dark closing back into it, so the change is seen
 *               to come from (and return to) the control.
 */
export function setTheme(theme, origin) {
  const next = theme === "dark" ? "dark" : "light";
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Ignore storage errors in restricted contexts while keeping live DOM state updated.
  }
  const reduced =
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  const commit = () => {
    applyTheme(next);
    for (const listener of listeners) listener();
  };
  if (
    typeof document !== "undefined" &&
    document.visibilityState === "visible" &&
    typeof document.startViewTransition === "function" &&
    !reduced
  ) {
    try {
      const root = document.documentElement;
      // Dark spreads out of the toggle; light is the dark drawing back into it, so the two directions mirror.
      const collapse = Boolean(origin) && next === "light";
      // A quick second tap starts a new switch before the first ends; set this run's classes outright and
      // let only the latest run clear them, so the second switch keeps its circle.
      const run = ++themeRun;
      root.classList.toggle("ws-theme-reveal", Boolean(origin));
      root.classList.toggle("ws-theme-collapse", collapse);
      const transition = document.startViewTransition(commit);
      let circle = null;
      if (origin) {
        const radius = Math.hypot(
          Math.max(origin.x, window.innerWidth - origin.x),
          Math.max(origin.y, window.innerHeight - origin.y),
        );
        const small = `circle(0px at ${origin.x}px ${origin.y}px)`;
        const full = `circle(${radius}px at ${origin.x}px ${origin.y}px)`;
        transition.ready
          .then(() => {
            circle = root.animate(
              { clipPath: collapse ? [full, small] : [small, full] },
              {
                // A circle's area grows with the square of its radius, so an ease-in-out radius shows
                // nothing at first and then floods the screen at once. A near-linear radius that only softens
                // at the far end covers the screen evenly from the moment of the tap; the way back in is its
                // exact reverse.
                duration: 400,
                easing: collapse ? "cubic-bezier(0.2, 0, 0.6, 0.6)" : "cubic-bezier(0.4, 0.4, 0.8, 1)",
                fill: "forwards",
                pseudoElement: collapse ? "::view-transition-old(root)" : "::view-transition-new(root)",
              },
            );
          })
          .catch(() => {});
      }
      transition.finished.finally(() => {
        // fill: "forwards" keeps the circle attached to the pseudo-element name after the switch ends; left in
        // place, a closed circle would hide the old page in the next switch, so drop it once this one is over.
        circle?.cancel();
        if (run === themeRun) root.classList.remove("ws-theme-reveal", "ws-theme-collapse");
      });
    } catch {
      document.documentElement.classList.remove("ws-theme-reveal", "ws-theme-collapse");
      commit();
    }
  } else {
    commit();
  }
  return next;
}

export function initTheme() {
  let initial = "light";
  try {
    initial = localStorage.getItem(STORAGE_KEY) === "dark" ? "dark" : "light";
  } catch {
    initial = "light";
  }
  return applyTheme(initial);
}

export function subscribeTheme(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
