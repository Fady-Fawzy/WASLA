// The "things waiting for you" list on the client and engineer overviews.
// An item that gets done in a drawer stays in place with its new status until the drawer closes,
// then leaves and the items below move up, so the person sees their action land.
import { useEffect, useState } from "react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { ChevronRight } from "lucide-react";
import { AllClear, Badge, useAnyDialogOpen } from "./DashboardUI";
import { useJustCleared, useSettlingRows } from "../hooks/useSettlingRows";
import { DURATION, INSTANT, enter, leave } from "../utils/motion";

/**
 * items:      [{ key, kind, item, title, label, subtitle, Icon }]
 * resolvedOf: (entry) → the same entry with its current record if it was just completed, else null
 * statusOf:   (record) → the status shown on a completed entry
 */
export default function ActionList({ id, className, iconClassName, items, open, resolvedOf, statusOf, empty }) {
  const reduced = useReducedMotion();
  // Dialogs are only watched while an entry is being held back for one, like DataTable.
  const [watchDialogs, setWatchDialogs] = useState(false);
  const dialogOpen = useAnyDialogOpen(watchDialogs);
  const visible = useSettlingRows(items, { keyOf: (entry) => entry.key, resolvedOf, hold: dialogOpen });
  const cleared = useJustCleared(visible.length);
  const holding = visible.some((entry) => entry.settled);
  useEffect(() => {
    setWatchDialogs(holding);
  }, [holding]);
  // Positions are measured only when the list itself changes, not on every parent render.
  const [exits, setExits] = useState(0);
  const order = reduced ? undefined : visible.map((entry) => entry.row.key).join("|") + "#" + exits;

  return (
    <>
    <ul className={className} id={id}>
      <AnimatePresence initial={false} onExitComplete={reduced ? undefined : () => setExits((n) => n + 1)}>
        {visible.map(({ row: entry, settled }) => {
          const { key, kind, item, title, label, subtitle, Icon } = entry;
          return (
            <m.li
              key={key}
              layout={reduced ? false : "position"}
              layoutDependency={order}
              data-settled={settled || undefined}
              inert={settled || undefined}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: reduced ? INSTANT : enter(DURATION.base) }}
              exit={{ opacity: 0, transition: reduced ? INSTANT : leave(settled ? DURATION.slow : DURATION.fast) }}
              transition={reduced ? INSTANT : enter(DURATION.slow)}
            >
              <button type="button" onClick={() => open(kind, item.id)}>
                <span className={iconClassName}><Icon size={18} aria-hidden="true" /></span>
                <span>
                  <small>{label}</small>
                  <strong>{title}</strong>
                  <small>{subtitle}</small>
                </span>
                {settled ? <Badge stamp>{statusOf(item)}</Badge> :<ChevronRight size={16} aria-hidden="true" />}
              </button>
            </m.li>
          );
        })}
      </AnimatePresence>
    </ul>
    {!visible.length && empty && <AllClear cleared={cleared}>{empty}</AllClear>}
    </>
  );
}
