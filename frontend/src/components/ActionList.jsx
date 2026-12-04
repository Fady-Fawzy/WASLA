// The "things waiting for you" list on the client and engineer overviews.
// An item that gets done in a drawer stays in place with its new status until the drawer closes,
// then leaves and the items below move up, so the person sees their action land.
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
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
  const dialogOpen = useAnyDialogOpen();
  const visible = useSettlingRows(items, { keyOf: (entry) => entry.key, resolvedOf, hold: dialogOpen });
  const cleared = useJustCleared(visible.length);

  return (
    <>
    <ul className={className} id={id}>
      <AnimatePresence initial={false}>
        {visible.map(({ row: entry, settled }) => {
          const { key, kind, item, title, label, subtitle, Icon } = entry;
          return (
            <motion.li
              key={key}
              layout={reduced ? false : "position"}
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
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ul>
    {!visible.length && empty && <AllClear cleared={cleared}>{empty}</AllClear>}
    </>
  );
}
