// This panel shows the site tasks from ProjectTask that need attention this week.
import { useState } from "react";
import { ArrowUpRight, CalendarDays } from "lucide-react";
import { formatCalendarParts } from "../../utils/dateFormat";
import { day, tasks as defaultTasks } from "./demoData";
import { dateText, overdue, siteName } from "./operations";

export default function SiteSchedule({ db, open }) {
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
          <button key={name} type="button" aria-pressed={period === name} onClick={() => setPeriod(name)}>
            {name}
            <span>{list.length}</span>
          </button>
        ))}
      </div>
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
    </section>
  );
}
