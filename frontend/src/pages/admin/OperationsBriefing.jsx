// The morning briefing connects the review queue with a selected site's progress.
import { useState } from "react";
import { Link } from "react-router";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  MapPin,
} from "lucide-react";
import sitePhoto from "../../assets/construction-sunset.webp";
import { day, tasks as defaultTasks } from "./demoData";
import { can, dateText, money, pending } from "./operations";
import { adminPath } from "./navigation";

function ProjectBrief({ projects, taskList, open }) {
  const [selected, setSelected] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const project = projects[selected] ?? projects[0];
  if (!project) return null;
  const remaining = taskList
    .filter((t) => t.project === project.id && !t.done && t.status !== "Completed")
    .sort((a, b) => a.due.localeCompare(b.due));
  const next = remaining[0];
  const change = (step) => setSelected((selected + step + projects.length) % projects.length);
  return (
    <section className="ad-site-brief" aria-label="Project briefing" data-expanded={expanded}>
      <button
        type="button"
        className="ad-brief-summary"
        aria-controls="brief-details"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        <span>
          <small>Project brief</small>
          <strong>{expanded ? "Hide project details" : project.name}</strong>
        </span>
        <b className="ad-brief-percent">{project.completion}%</b>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      <div id="brief-details">
        <div className="ad-brief-controls">
          <span>Project brief</span>
          <div>
            <button
              type="button"
              aria-label="Previous project brief"
              disabled={projects.length < 2}
              onClick={() => change(-1)}
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <small>
              {selected + 1} / {projects.length}
            </small>
            <button
              type="button"
              aria-label="Next project brief"
              disabled={projects.length < 2}
              onClick={() => change(1)}
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="ad-brief-record" aria-live="polite" aria-atomic="true">
          <h2>
            <button type="button" onClick={() => open("project", project.id)}>
              {project.name}
              <ArrowUpRight size={17} aria-hidden="true" />
            </button>
          </h2>
          <p>
            <MapPin size={13} aria-hidden="true" />
            {project.location}
            <span>·</span>
            {project.status}
          </p>
          <div className="ad-site-progress">
            <label htmlFor="brief-completion">Completion</label>
            <strong>{project.completion}%</strong>
            <progress id="brief-completion" value={project.completion} max="100" />
          </div>
          <dl>
            <div>
              <dt>{next && next.due < day() ? "Overdue task" : "Next task"}</dt>
              <dd>{next ? next.name : "No open tasks"}</dd>
            </div>
            <div>
              <dt>Target handover</dt>
              <dd>{dateText(project.end)}</dd>
            </div>
          </dl>
        </div>
      </div>
    </section>
  );
}

export default function OperationsBriefing({ db, profile, records, jump, open }) {
  const pendingReviews = records.filter(pending);
  const urgent = pendingReviews.filter((r) => r.priority === "High").length;
  const payments = records.filter((r) => r.kind === "payment" && pending(r));
  return (
    <div className="ad-briefing">
      <img src={sitePhoto} alt="" width="960" height="640" fetchPriority="high" />
      <div className="ad-brief-intro">
        <div className="ad-brief-dateline">
          <CalendarDays size={14} aria-hidden="true" />
          <time dateTime={day()}>{dateText(day())}</time>
          <span>Operations overview</span>
        </div>
        <h1>Back on site.</h1>
        <p>{pendingReviews.length
          ? pendingReviews.length + (pendingReviews.length === 1 ? " item is" : " items are") + " waiting for your decision."
          : "You’re up to date on reviews."}</p>
        <Link
          className="ad-primary"
          to={urgent ? "/admin?priority=high#decisions" : "/admin#decisions"}
          onClick={() => jump("decisions")}
        >
          {urgent
            ? "Review " + urgent + " urgent " + (urgent === 1 ? "request" : "requests")
            : "Review requests"}
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
      {can(profile, "Projects") ? (
        <ProjectBrief projects={db.projects} taskList={db.tasks ?? defaultTasks} open={open} />
      ) : (
        <section className="ad-site-brief ad-finance-brief" aria-label="Payment briefing">
          <small>Awaiting verification</small>
          <h2>{money(payments.reduce((total, r) => total + r.amount, 0))}</h2>
          <p>
            {payments.length} pending {payments.length === 1 ? "payment" : "payments"}
          </p>
          <Link to={adminPath("Payments")}>
            Open payments <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </section>
      )}
    </div>
  );
}
