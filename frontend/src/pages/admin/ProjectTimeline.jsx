// This timeline compares project dates on one shared calendar scale.
import { ArrowUpRight } from "lucide-react";
import { day } from "./demoData";
import { dateText } from "./operations";
import { Badge } from "../../components/DashboardUI";

export default function ProjectTimeline({ projects, rows, open }) {
  if (!rows.length) return <p className="ad-empty">No projects match your filters.</p>;
  const today = Date.parse(day());
  const start = Math.min(today, ...projects.map((p) => Date.parse(p.start)));
  const end = Math.max(start + 86400000, today, ...projects.map((p) => Date.parse(p.end)));
  const percent = (time) => (100 * (time - start)) / (end - start);
  const tick = (time) =>
    new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(time);
  return (
    <div
      className="ad-timeline"
      aria-label="Project schedule timeline"
      style={{ "--today": percent(today) + "%" }}
    >
      <div className="ad-timeline-key">
        <span>
          <i className="duration-key" />
          Planned duration
        </span>
        <span>
          <i className="completion-key" />
          Reported completion
        </span>
        <span>
          <i className="today-key" />
          Today
        </span>
      </div>
      <div className="ad-timeline-axis" aria-hidden="true">
        <b>Project</b>
        <div>
          <span>{tick(start)}</span>
          <span>{tick((start + end) / 2)}</span>
          <span>{tick(end)}</span>
        </div>
      </div>
      {rows.map((p) => {
        const left = percent(Date.parse(p.start)),
          right = percent(Date.parse(p.end));
        return (
          <div className="ad-timeline-row" key={p.id}>
            <div className="ad-timeline-project">
              <button onClick={() => open("project", p.id)}>
                {p.name}
                <ArrowUpRight size={14} aria-hidden="true" />
              </button>
              <small>
                {p.id} · {p.engineer}
              </small>
            </div>
            <div className="ad-timeline-range">
              <div className="ad-timeline-meta">
                <span>
                  {dateText(p.start)} – {dateText(p.end)}
                </span>
                <strong>{p.completion}%</strong>
              </div>
              <div className="ad-time-track" aria-hidden="true">
                <div style={{ left: left + "%", width: right - left + "%" }}>
                  <i style={{ width: p.completion + "%" }} />
                </div>
              </div>
            </div>
            <Badge>{p.status}</Badge>
          </div>
        );
      })}
    </div>
  );
}
