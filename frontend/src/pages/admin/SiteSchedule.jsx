// This panel shows the site tasks from ProjectTask that need attention this week.
import { useId, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE_OUT } from "../../utils/motion";
import { ArrowUpRight, CalendarDays } from "lucide-react";
import { TabButton } from "../../components/DashboardUI";
import { formatCalendarParts } from "../../utils/dateFormat";
import { day, tasks as defaultTasks } from "./demoData";
import { dateText, overdue, siteName } from "./operations";

export default function SiteSchedule({ db, open }) {
  const tabGroupId = useId();
  const reduced = useReducedMotion();
  const today = day();
  const end = day(6);
  const taskList = db.tasks ?? defaultTasks;
  const openTasks = taskList
    .filter((task) => !task.done && task.status !== "Completed")
    .sort((a, b) => a.due.localeCompare(b.due));
  const periods = {
    Overdue: openTasks.filter((task) => overdue(task)),
    "Next 7 days": openTasks.filter((task) => task.due >= today && task.due <= end),
  };
  const [period, setPeriod] = useState(periods.Overdue.length ? "Overdue" : "Next 7 days");
  return (
    <section className="ad-panel ad-schedule" aria-labelledby="site-schedule-title">
      <header className="ad-panel-head">
        <h2 id="site-schedule-title">
          <CalendarDays size={19} aria-hidden="true" />
          Site schedule
        </h2>
      </header>
      <div className="ad-periods" role="group" aria-label="Site schedule period">
        {Object.entries(periods).map(([name, list]) => (
          <TabButton
            key={name}
            active={period === name}
            layoutId={`admin-schedule-period-${tabGroupId}`}
            variant="pill"
            onClick={() => setPeriod(name)}
          >
            {name}
            <span className="ad-period-count">{list.length}</span>
          </TabButton>
        ))}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={period}
          initial={reduced ? false : { opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? undefined : { opacity: 0, y: -4 }}
          transition={{ duration: 0.16, ease: EASE_OUT }}
        >
          {periods[period].length === 0 && <p className="ad-empty">No tasks due in this period.</p>}
          <ul>
            {periods[period].map((task) => {
              const parts = formatCalendarParts(task.due);
              return (
                <li key={task.id ?? task.project + task.name}>
                  <button
                    type="button"
                    onClick={() => open("project", task.project)}
                    aria-label={task.name + ", " + siteName(db, task.project) + ", due " + dateText(task.due)}
                  >
                    <time dateTime={task.due} aria-hidden="true">
                      <span>{parts.month}</span>
                      <b>{parts.day}</b>
                    </time>
                    <span className="ad-task-name">
                      <strong>{task.name}</strong>
                      <small>{siteName(db, task.project)}</small>
                    </span>
                    <ArrowUpRight size={15} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </motion.div>
      </AnimatePresence>
    </section>
  );
}
