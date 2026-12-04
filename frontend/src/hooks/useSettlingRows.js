// Keeps a row that was just resolved on screen, in its old place, until the person can see it leave.
import { useEffect, useState } from "react";

/** True once a list that had items has been emptied in this visit, so "all clear" can be marked as an event. */
export function useJustCleared(count) {
  const [hadItems, setHadItems] = useState(count > 0);
  if (count > 0 && !hadItems) setHadItems(true);
  return count === 0 && hadItems;
}

/**
 * @param rows        the rows that should be shown now
 * @param keyOf       stable id for a row
 * @param resolvedOf  for a row that dropped out of `rows`: its current version if it left because it was
 *                    resolved (approved, rejected, …), otherwise null (filtered away, paged away, deleted)
 * @param hold        true while the person cannot see the list (a drawer is open over it)
 * @param beat        ms a resolved row stays visible once the list can be seen again
 * @returns [{ row, settled }] in display order; settled rows are the resolved ones about to leave
 */
export function useSettlingRows(rows, { keyOf, resolvedOf, hold, beat = 900 }) {
  const key = rows.map(keyOf).join("|");
  const [previous, setPrevious] = useState({ key, rows });
  const [settling, setSettling] = useState([]);

  // Adjust state during render (not in an effect) so the resolved row never blinks out for a frame.
  if (previous.key !== key) {
    const present = new Set(rows.map(keyOf));
    const resolved = [];
    previous.rows.forEach((row, index) => {
      if (present.has(keyOf(row))) return;
      const current = resolvedOf(row);
      if (current) resolved.push({ row: current, index });
    });
    setPrevious({ key, rows });
    if (resolved.length) {
      const ids = new Set(resolved.map((item) => keyOf(item.row)));
      setSettling((list) => [...list.filter((item) => !ids.has(keyOf(item.row))), ...resolved]);
    }
  }

  useEffect(() => {
    if (hold || !settling.length) return undefined;
    const timer = window.setTimeout(() => setSettling([]), beat);
    return () => window.clearTimeout(timer);
  }, [hold, settling, beat]);

  const out = rows.map((row) => ({ row, settled: false }));
  if (!settling.length) return out;
  const shown = new Set(rows.map(keyOf));
  for (const { row, index } of [...settling].sort((a, b) => a.index - b.index)) {
    if (shown.has(keyOf(row))) continue;
    out.splice(Math.min(index, out.length), 0, { row, settled: true });
  }
  return out;
}

/**
 * Keys of rows created while a form or drawer was open (a new request, a submitted offer), so the list can
 * point at them once it is visible again. Rows revealed by filtering or paging never count as new.
 */
export function useFreshKeys(keys, { enabled = true, hold, linger = 2200 }) {
  const signature = keys.join("|");
  const [known, setKnown] = useState(() => ({ signature, set: new Set(keys) }));
  const [fresh, setFresh] = useState(() => new Set());

  if (known.signature !== signature) {
    const added = keys.filter((key) => !known.set.has(key));
    setKnown({ signature, set: new Set([...known.set, ...keys]) });
    if (enabled && hold && added.length) setFresh((current) => new Set([...current, ...added]));
  }

  useEffect(() => {
    if (hold || !fresh.size) return undefined;
    const timer = window.setTimeout(() => setFresh(new Set()), linger);
    return () => window.clearTimeout(timer);
  }, [hold, fresh, linger]);

  return fresh;
}
