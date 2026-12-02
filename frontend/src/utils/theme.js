// Persists and applies the global WASLA light/dark theme across all portals and auth screens.
const STORAGE_KEY = "wasla.theme";
const listeners = new Set();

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
  }
  return next;
}

export function setTheme(theme) {
  const next = applyTheme(theme);
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Ignore storage errors in restricted contexts while keeping live DOM state updated.
  }
  for (const listener of listeners) listener();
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
