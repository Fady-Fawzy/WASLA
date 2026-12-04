// Persists and applies the global WASLA light/dark theme across all portals and auth screens.
const STORAGE_KEY = "wasla.theme";
const listeners = new Set();
const PAPER = { light: "#f5f2eb", dark: "#14191b" };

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

/**
 * @param origin optional { x, y } viewport point (the toggle that was pressed). When given, the new theme
 *               spreads out from that point, so the change is seen to come from the control.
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
      if (origin) root.classList.add("ws-theme-reveal");
      const transition = document.startViewTransition(commit);
      if (origin) {
        const radius = Math.hypot(
          Math.max(origin.x, window.innerWidth - origin.x),
          Math.max(origin.y, window.innerHeight - origin.y),
        );
        transition.ready
          .then(() =>
            root.animate(
              { clipPath: [`circle(0px at ${origin.x}px ${origin.y}px)`, `circle(${radius}px at ${origin.x}px ${origin.y}px)`] },
              { duration: 480, easing: "cubic-bezier(0.65, 0, 0.35, 1)", pseudoElement: "::view-transition-new(root)" },
            ),
          )
          .catch(() => {});
        transition.finished.finally(() => root.classList.remove("ws-theme-reveal"));
      }
    } catch {
      document.documentElement.classList.remove("ws-theme-reveal");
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
