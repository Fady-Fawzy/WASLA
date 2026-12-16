// Filtering for the staff pickers in assignment forms: engineers by specialization and years of
// experience, workers by skills and availability. Each portal maps its own records into these shapes:
//   engineer: { id, name, specialization, years }
//   worker:   { id, name, skills, status: "Available" | "Assigned" | "Unavailable", taskRef? }
// Forms pass only the workers they can use (e.g. available ones), so workers filter by skills alone.

export const ANY_SPECIALIZATION = "";

const clean = (text) => String(text ?? "").trim();

/** The distinct specializations, sorted, ignoring case and blanks ("Civil" and "civil" are one). */
export function specializationsOf(engineers) {
  const byKey = new Map();
  for (const e of engineers) {
    const spec = clean(e.specialization);
    if (spec && !byKey.has(spec.toLowerCase())) byKey.set(spec.toLowerCase(), spec);
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b));
}

/** A blank, negative or non-numeric minimum means "no minimum". */
function minimumYears(value) {
  if (value === "" || value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function filterEngineers(engineers, { specialization = ANY_SPECIALIZATION, minYears = "" } = {}) {
  const spec = clean(specialization).toLowerCase();
  const min = minimumYears(minYears);
  return engineers.filter(
    (e) => (!spec || clean(e.specialization).toLowerCase() === spec) && (min == null || Number(e.years ?? 0) >= min),
  );
}

/** Every word typed must appear in the worker's skills ("tiling mason" finds "Masonry, Tiling"). */
export function filterWorkers(workers, { skills = "" } = {}) {
  const words = clean(skills).toLowerCase().split(/\s+/).filter(Boolean);
  return workers.filter((w) => {
    const text = clean(w.skills).toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

export function engineerOptionLabel(e) {
  const years = Number(e.years ?? 0);
  return [e.name, clean(e.specialization) || null, `${years} ${years === 1 ? "yr" : "yrs"}`].filter(Boolean).join(" · ");
}

export function workerOptionLabel(w) {
  const status = w.status === "Assigned" && w.taskRef ? `on ${w.taskRef}` : w.status;
  return [w.name, clean(w.skills) && clean(w.skills) !== "—" ? clean(w.skills) : null, status].filter(Boolean).join(" · ");
}
