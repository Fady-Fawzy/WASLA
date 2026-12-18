// These screens render schema-aligned Client overview, records, direct messages and profile settings.
import { useDeferredValue, useId, useMemo, useState } from "react";
import { Link } from "react-router";
import {
  ArrowRight, ArrowUpRight, Building2, CalendarDays, CheckCircle2, ChevronDown, ChevronRight,
  ClipboardList, Clock3, FileCheck2, Mail, MessageSquareWarning, Plus, Search, SlidersHorizontal, Wallet,
} from "lucide-react";
import Conversation, { ContactThreads } from "../../components/Conversation";
import ActionList from "../../components/ActionList";
export { Conversation };
import siteImage from "../../assets/construction-planning.webp";
import { AnimatedNumber, Badge, DataTable, DueDate, EmptyRecords, OpenLink, Panel, Progress, Select, TabButton } from "../../components/DashboardUI";
import { formatDate, formatDateTime, formatDueDate, toIsoDatePart } from "../../utils/dateFormat";
import { money } from "../admin/operations";
import { day } from "../admin/demoData";
import { clientPolicy } from "./clientState";
import { deriveDisplayRef } from "../../services/api/mappers";

const recordSections = {
  requests: { intro: "Submit work requests and follow each one until WASLA sends you a quotation.", key: "requests", action: "Submit new request", form: "requestForm" },
  inspections: { intro: "Book a site visit for one of your work requests, move it to a time that suits you, and follow it once WASLA assigns an engineer.", key: "inspections", action: "Book inspection", form: "inspectionForm" },
  quotes: { intro: "Compare total quotation amounts, validity dates and scope summaries before deciding.", key: "quotations" },
  projects: { intro: "Follow construction progress, the team and the project tasks. Current projects are under way; previous projects are completed.", key: "projects" },
  payments: { intro: "Record the payments you make for your projects. WASLA Administration verifies each one.", key: "payments", action: "Record payment", form: "paymentForm" },
  complaints: { intro: "Send a complaint to the WASLA Super Admin and track its current status.", key: "complaints", action: "Send a complaint", form: "complaintForm" },
};

const panelTitles = {
  requests: "Your work requests",
  inspections: "Your site inspections",
  quotes: "Your quotations",
  payments: "Your payments",
  complaints: "Your complaints",
};

const dateOf = (value) => formatDate(value);
const visitOf = (value) => formatDateTime(value);

/**
 * Where the client stands on money, at the top of Payments: what WASLA approved for their projects, what
 * WASLA has verified as paid, what is still being checked, and what is left to pay.
 */
function PaymentSummary({ data }) {
  const sum = (items, pick) => items.reduce((total, item) => total + (Number(pick(item)) || 0), 0);
  const approved = sum(data.projects, (project) => project.approvedBudget);
  const verified = sum(data.payments.filter((p) => p.status === "Verified"), (p) => p.amount);
  const checking = data.payments.filter((p) => p.status === "Pending");
  const remaining = Math.max(0, approved - verified);
  const tiles = [
    ["Approved for your projects", money(approved), FileCheck2, `${data.projects.length} project${data.projects.length === 1 ? "" : "s"}`],
    ["Verified as paid", money(verified), CheckCircle2, approved ? `${Math.round((verified / approved) * 100)}% of approved` : "No approved budget yet"],
    ["Awaiting verification", money(sum(checking, (p) => p.amount)), Clock3, `${checking.length} payment${checking.length === 1 ? "" : "s"} being checked`],
    ["Left to pay", money(remaining), Wallet, "Approved minus verified"],
  ];
  return (
    <div className="cl-kpis cl-kpis--static" role="group" aria-label="Payment totals">
      {tiles.map(([label, value, Icon, note]) => (
        <div key={label}>
          <span className="cl-kpi-icon"><Icon size={18} aria-hidden="true" /></span>
          <strong>{value}</strong>
          <span>{label}</span>
          <small>{note}</small>
        </div>
      ))}
    </div>
  );
}
const Button = ({ onClick, children, secondary = false }) => (
  <button type="button" className={secondary ? "ad-secondary" : "wasla-primary"} onClick={onClick}>{children}</button>
);

function ProjectCard({ project, open }) {
  return (
    <article className="cl-project">
      <header><span>{project.displayRef}</span><Badge>{project.status}</Badge></header>
      <h3>{project.name}</h3>
      <small>{project.location}</small>
      <div className="cl-project-progress"><span>Completion</span><Progress value={project.completionPercent} /></div>
      <dl>
        <div><dt>Lead engineer</dt><dd>{project.engineerName ?? "—"}</dd></div>
        <div><dt>Target completion</dt><dd>{dateOf(project.targetDate)}</dd></div>
        <div><dt>Started</dt><dd>{dateOf(project.startDate)}</dd></div>
        {project.actualEndDate && <div><dt>Completed</dt><dd>{dateOf(project.actualEndDate)}</dd></div>}
      </dl>
      <OpenLink onClick={() => open("projects", project.id)}>View project details</OpenLink>
    </article>
  );
}

export function Overview({ account, data, open, pathFor, showHomeActivity = true }) {
  const [showAll, setShowAll] = useState(false);
  const activeProjects = data.projects.filter((item) => item.status !== "Completed");
  const pendingRequests = data.requests.filter((item) => item.status === "Pending");
  const actionableQuotes = data.quotations.filter(clientPolicy.quoteDecision);
  const openComplaints = data.complaints.filter((item) => item.status === "Open");
  const today = day();
  const nextVisit = data.inspections
    .filter((item) => item.status === "Scheduled" && toIsoDatePart(item.date) >= today)
    .sort((first, second) => String(first.date).localeCompare(String(second.date)))[0];

  const kpis = [
    ["Active projects", activeProjects.length, Building2, "projects"],
    ["Pending requests", pendingRequests.length, ClipboardList, "requests"],
    ["Quotations awaiting decision", actionableQuotes.length, FileCheck2, "quotes"],
    ["Open complaints", openComplaints.length, MessageSquareWarning, "complaints"],
  ];

  // Each action leads with what it is about (the request by name), then the reference and the deciding detail.
  const requestTitle = (id) => data.requests.find((request) => request.id === id)?.title;
  const actionOf = {
    quotes: (item) => ({
      label: `${item.displayRef} · Your decision needed`,
      title: requestTitle(item.workRequestId) ?? item.summary ?? item.displayRef,
      subtitle: money(item.proposedTotalAmount) + (item.validUntilDate ? ` · Valid until ${formatDueDate(item.validUntilDate)}` : ""),
      Icon: FileCheck2,
    }),
    requests: (item) => ({ label: `${item.displayRef} · Waiting for WASLA to review`, subtitle: item.siteAddress, Icon: ClipboardList }),
    complaints: (item) => ({ label: `${item.displayRef} · Open complaint · WASLA is handling it`, subtitle: dateOf(item.sentDate), Icon: MessageSquareWarning }),
  };
  const toAction = (kind, item) => ({
    key: kind + "-" + item.id,
    kind,
    item,
    title: item.title ?? item.subject ?? item.displayRef,
    ...actionOf[kind](item),
  });
  const actions = [
    ...actionableQuotes.map((item) => toAction("quotes", item)),
    ...pendingRequests.map((item) => toAction("requests", item)),
    ...openComplaints.map((item) => toAction("complaints", item)),
  ];
  const stillWaiting = {
    quotes: clientPolicy.quoteDecision,
    requests: (item) => item.status === "Pending",
    complaints: (item) => item.status === "Open",
  };
  const collection = { quotes: data.quotations, requests: data.requests, complaints: data.complaints };
  const resolvedAction = (entry) => {
    const current = collection[entry.kind]?.find((item) => item.id === entry.item.id);
    return current && !stillWaiting[entry.kind](current) ? toAction(entry.kind, current) : null;
  };
  const shownActions = showAll ? actions : actions.slice(0, 3);

  return (
    <>
      <section className="cl-welcome">
        <div className="cl-welcome-copy">
          <span>Client Workspace · {account.displayRef ?? "WASLA"}</span>
          <h1>Welcome back, {account.name}</h1>
          <p>Submit work requests, review quotations and follow your construction projects.</p>
          <Button onClick={() => open("requestForm")}><Plus size={18} aria-hidden="true" /> Submit new request</Button>
        </div>
        <div className="cl-site-photo">
          <img src={siteImage} width="960" height="640" alt="" fetchPriority="high" />
          {nextVisit && (
            <button type="button" className="cl-next-visit" onClick={() => open("inspections", nextVisit.id)}>
              <CalendarDays size={20} aria-hidden="true" />
              <span><small>Next site visit · {visitOf(nextVisit.date)}</small><strong>{nextVisit.displayRef} · {nextVisit.description}</strong></span>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          )}
        </div>
      </section>

      <div className="cl-kpis" role="group" aria-label="Workspace totals">
        {kpis.map(([label, value, Icon, kind]) => (
          <Link key={label} to={pathFor(kind)}>
            <span className="cl-kpi-icon"><Icon size={18} aria-hidden="true" /></span>
            <ArrowUpRight size={16} aria-hidden="true" />
            <strong><AnimatedNumber value={value} /></strong><span>{label}</span>
          </Link>
        ))}
      </div>

      <div className="cl-overview-grid">
        <Panel title="Open items" className="cl-pending" extra={<span className="cl-action-count"><AnimatedNumber value={actions.length} /></span>}>
          <ActionList
            id="client-pending-actions"
            className="cl-action-list"
            iconClassName="cl-action-icon"
            items={shownActions}
            open={open}
            resolvedOf={resolvedAction}
            // A sibling quotation closes without its own decision when another one on the request is accepted.
            statusOf={(item) => {
              const status = item.status ?? item.decisionStatus;
              return status === "Pending" ? "Not selected" : status;
            }}
            empty="You’re all caught up."
          />
          {actions.length > 3 && (
            <button
              className="cl-expand-actions"
              type="button"
              aria-expanded={showAll}
              aria-controls="client-pending-actions"
              onClick={() => setShowAll(!showAll)}
            >
              {showAll ? "Show fewer actions" : "Show all " + actions.length + " actions"}<ChevronDown size={16} aria-hidden="true" />
            </button>
          )}
        </Panel>

        <Panel
          title="My active projects"
          className="cl-active"
          extra={<Link className="cl-text-link" to={pathFor("projects")}>All projects <ArrowRight size={15} aria-hidden="true" /></Link>}
        >
          <div className="cl-project-grid">{activeProjects.map((project) => <ProjectCard key={project.id} project={project} open={open} />)}</div>
          {activeProjects.length === 0 && <p className="ad-empty">You have no active projects yet.</p>}
        </Panel>

        {showHomeActivity && (
          <Panel title="Workspace activity summary" className="cl-recent">
            <ul className="cl-activity cl-panel-list">
              {data.activityItems.slice(0, 6).map((item) => (
                <li key={item.id}>
                  <div><OpenLink onClick={() => open(item.kind, item.recordId)}>{item.title}</OpenLink><small>{dateOf(item.date)}</small></div>
                </li>
              ))}
            </ul>
            {data.activityItems.length === 0 && <p className="ad-empty">Recent activity from your workspace will appear here.</p>}
          </Panel>
        )}
      </div>
    </>
  );
}

function RecordRows({ section, open, rows, data, empty }) {
  const badge = (row) => <Badge>{row.status ?? row.decisionStatus}</Badge>;
  // Lookups built once per data change instead of a scan per cell.
  const lookups = useMemo(() => {
    const quotesPerRequest = new Map();
    const quoteOrder = new Map();
    const byRef = [...(data.quotations ?? [])].sort((a, b) => String(a.displayRef).localeCompare(String(b.displayRef), undefined, { numeric: true }));
    for (const quote of byRef) {
      quotesPerRequest.set(quote.workRequestId, (quotesPerRequest.get(quote.workRequestId) ?? 0) + 1);
      quoteOrder.set(quote.workRequestId, [...(quoteOrder.get(quote.workRequestId) ?? []), quote.id]);
    }
    return {
      projectNames: new Map(data.projects.map((item) => [item.id, item.name])),
      requestRefs: new Map(data.requests.map((item) => [item.id, item.displayRef])),
      requestTitles: new Map(data.requests.map((item) => [item.id, item.title])),
      quotesPerRequest,
      quoteOrder,
    };
  }, [data.projects, data.requests, data.quotations]);
  const projectLabel = (id) => lookups.projectNames.get(id) ?? `Project #${id}`;
  const requestLabel = (id) => lookups.requestRefs.get(id) ?? deriveDisplayRef("WR", id);

  const columns = {
    requests: [
      ["Request", (r) => <><OpenLink onClick={() => open("requests", r.id)}>{r.title}</OpenLink><small>{r.displayRef}</small></>],
      ["Site address", (r) => r.siteAddress],
      ["Submitted", (r) => dateOf(r.submissionDate)],
      ["Status", badge],
    ],
    inspections: [
      ["Inspection", (r) => <><OpenLink onClick={() => open("inspections", r.id)}>{r.description}</OpenLink><small>{r.displayRef}</small></>],
      ["Work request", (r) => (r.workRequestIds ?? []).map(requestLabel).join(", ") || "—"],
      ["Conducting engineer", (r) => r.engineerName ?? "Unassigned"],
      ["Visit time", (r) => r.status === "Requested" ? <>{visitOf(r.date)}<small>Your requested time</small></> : visitOf(r.date)],
      ["Estimated cost", (r) => money(r.estimatedCost)],
      ["Notes", (r) => r.notes ?? "—"],
      ["Status", badge],
    ],
    quotes: [
      ["Quotation", (r) => {
        const siblings = lookups.quoteOrder.get(r.workRequestId) ?? [];
        const option = siblings.length > 1 ? ` · Option ${siblings.indexOf(r.id) + 1} of ${siblings.length}` : "";
        return <><OpenLink onClick={() => open("quotes", r.id)}>{lookups.requestTitles.get(r.workRequestId) ?? r.displayRef}</OpenLink><small>{r.displayRef}{option}</small></>;
      }],
      ["Summary", (r) => r.summary ?? "—"],
      ["Proposed total", (r) => money(r.proposedTotalAmount)],
      ["Valid until", (r) => r.decisionStatus === "Pending" ? <DueDate value={r.validUntilDate} pastLabel="Expired" /> : dateOf(r.validUntilDate)],
      ["Decision", (r) => <Badge>{r.decisionStatus === "Pending" ? "Awaiting you" : r.decisionStatus}</Badge>],
      ["Compare", (r) => (lookups.quotesPerRequest.get(r.workRequestId) ?? 0) > 1
        ? <OpenLink onClick={() => open("compare", r.workRequestId)}>Compare options</OpenLink>
        : "—"],
    ],
    payments: [
      ["Payment", (r) => <OpenLink onClick={() => open("payments", r.id)}>{r.payRef}</OpenLink>],
      ["Project", (r) => projectLabel(r.projectId)],
      ["Amount", (r) => money(r.amount)],
      ["Payment date", (r) => dateOf(r.date)],
      ["Verified on", (r) => (r.verificationDate ? dateOf(r.verificationDate) : "Awaiting WASLA verification")],
      ["Status", badge],
    ],
    complaints: [
      ["Complaint", (r) => <><OpenLink onClick={() => open("complaints", r.id)}>{r.subject}</OpenLink><small>{r.displayRef}</small></>],
      ["Submitted", (r) => dateOf(r.sentDate)],
      ["Status", badge],
    ],
  }[section];

  return (
    <DataTable
      headers={columns.map(([label]) => label)}
      rowKeys={rows.map((row) => row.id)}
      rows={rows.map((row) => columns.map(([, render]) => render(row)))}
      empty={empty}
    />
  );
}

export function Records({ section, title, data, open }) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterId = useId();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("All statuses");
  const [sort, setSort] = useState("Newest first");
  const [projectTab, setProjectTab] = useState("Current");
  const [projectFilter, setProjectFilter] = useState("All projects");
  const appliedFilterCount = Number(status !== "All statuses") + Number(sort !== "Newest first") + Number(projectFilter !== "All projects");
  function clearFilters() {
    setQuery("");
    setStatus("All statuses");
    setSort("Newest first");
    setProjectFilter("All projects");
  }
  const { intro, action, form, key } = recordSections[section];
  const records = data[key] ?? [];
  const rowStatus = (row) => row.status ?? row.decisionStatus ?? "";
  const rowDate = (row) => String(row.submissionDate ?? row.issueDate ?? row.date ?? row.sentDate ?? row.startDate ?? "");
  const statuses = ["All statuses", ...new Set(records.map(rowStatus).filter(Boolean)), status].filter((value, index, list) => list.indexOf(value) === index);

  const projectLabelOf = (project) => `${project.displayRef} · ${project.name}`;
  const projectLabelById = useMemo(() => new Map(data.projects.map((p) => [p.id, projectLabelOf(p)])), [data.projects]);
  // Each record's searchable text is built once per data change; typing only runs the match, and at
  // low priority, so the field stays responsive on long lists.
  const searchIndex = useMemo(() => {
    const projectNameById = new Map(data.projects.map((p) => [p.id, p.name]));
    const requestRefById = new Map(data.requests.map((r) => [r.id, r.displayRef]));
    return records.map((item) => [item, [
      item.id,
      item.displayRef,
      item.title,
      item.name,
      item.subject,
      item.summary,
      item.siteAddress,
      item.location,
      item.description,
      item.engineerName,
      item.projectId != null ? projectNameById.get(item.projectId) : "",
      item.workRequestId != null ? requestRefById.get(item.workRequestId) : "",
    ].join(" ").toLowerCase()]);
  }, [records, data.projects, data.requests]);
  const deferredQuery = useDeferredValue(query.trim().toLowerCase());
  const searched = useMemo(
    () => (deferredQuery ? searchIndex.filter(([, text]) => text.includes(deferredQuery)).map(([item]) => item) : records),
    [searchIndex, records, deferredQuery],
  );

  // Current projects are under way (In progress or On hold); previous ones are Completed.
  const rows = section === "projects"
    ? searched.filter((item) => (item.status === "Completed") === (projectTab === "Previous"))
    : searched
        .filter((item) => status === "All statuses" || rowStatus(item) === status)
        .filter((item) => section !== "payments" || projectFilter === "All projects" || projectLabelById.get(item.projectId) === projectFilter)
        .sort((a, b) => (sort === "Newest first" ? rowDate(b).localeCompare(rowDate(a)) : rowDate(a).localeCompare(rowDate(b))));

  return (
    <>
      <header className="cl-page-title">
        <div><h1>{title}</h1><p>{intro}</p></div>
        {action && <Button onClick={() => open(form)}><Plus size={18} aria-hidden="true" /> {action}</Button>}
      </header>
      {section === "payments" && <PaymentSummary data={data} />}
      <Panel title={section === "projects" ? projectTab + " projects" : panelTitles[section]} extra={<span className="cl-record-total">{rows.length === records.length ? `${records.length} total` : `Showing ${rows.length} of ${records.length}`}</span>}>
        <div className="cl-filters">
          <label className="cl-search-field">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              autoCapitalize="none"
              autoCorrect="off"
              aria-label={"Search " + title.toLowerCase()}
              placeholder="Search records…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {section === "projects" ? (
            <div className="wasla-tabs cl-tabs" role="group" aria-label="Project groups">
              {["Current", "Previous"].map((name) => (
                <TabButton
                  key={name}
                  active={name === projectTab}
                  layoutId={`client-projects-tabs-${filterId}`}
                  onClick={() => setProjectTab(name)}
                >
                  {name}
                </TabButton>
              ))}
            </div>
          ) : (
            <>
              <button
                type="button"
                className="ad-secondary cl-filter-toggle"
                aria-expanded={filtersOpen}
                aria-controls={filterId}
                onClick={() => setFiltersOpen(!filtersOpen)}
              >
                <SlidersHorizontal size={16} aria-hidden="true" />Filters{appliedFilterCount > 0 && <span>({appliedFilterCount})</span>}
              </button>
              <div className="cl-filter-options" id={filterId} data-open={filtersOpen}>
                <Select label="Filter by status" value={status} onChange={setStatus} options={statuses} />
                {section === "payments" && (
                  <Select label="Filter by project" value={projectFilter} onChange={setProjectFilter} options={["All projects", ...data.projects.map(projectLabelOf)]} />
                )}
                <Select label="Sort by date" value={sort} onChange={setSort} options={["Newest first", "Oldest first"]} />
              </div>
            </>
          )}
        </div>
        {section === "projects" ? (
          rows.length ? <div className="cl-project-grid">{rows.map((project) => <ProjectCard key={project.id} project={project} open={open} />)}</div> :
            <p className="ad-empty">
              <EmptyRecords filtered={Boolean(query.trim())} onClear={clearFilters}>
                {projectTab === "Previous" ? "No previous (completed) projects yet." : "No current projects right now."}
              </EmptyRecords>
            </p>
        ) : (
          <RecordRows
            section={section}
            open={open}
            rows={rows}
            data={data}
            empty={
              <EmptyRecords filtered={Boolean(query.trim()) || status !== "All statuses" || projectFilter !== "All projects"} onClear={clearFilters}>
                {records.length ? "No records match your search or filters." : `Nothing here yet.${action ? ` Use ${action} to add one.` : ""}`}
              </EmptyRecords>
            }
          />
        )}
      </Panel>
    </>
  );
}

export function Messages({ data, open, apply }) {
  // "Contact support" starts a message to a WASLA administrator, the company's support contact.
  const support = data.recipients.find((person) => person.role === "Administrator");
  const [selectedId, setSelectedId] = useState(data.conversations[0]?.id);
  const thread = data.conversations.find((item) => item.id === selectedId) ?? data.conversations[0];
  const active = thread?.id ?? "";

  return (
    <>
      <header className="cl-page-title">
        <div><h1>Messages</h1><p>Your conversations, grouped by person. Add a short subject to each message.</p></div>
        <div className="cl-actions">
          {support && <Button secondary onClick={() => open("newMessageForm", undefined, "Support request", { recipientId: support.userId })}>Contact support</Button>}
          {data.recipients.length > 0 && (
            <Button onClick={() => open("newMessageForm")}><Plus size={18} aria-hidden="true" /> New message</Button>
          )}
        </div>
      </header>
      <div className="ws-messenger-layout">
        <ContactThreads
          title="Direct contacts"
          conversations={data.conversations}
          activeId={active}
          onSelect={setSelectedId}
          pickerClass="cl-thread-picker"
          listClass="cl-threads"
          emptyText="You have no direct messages yet."
        />
        {thread && (
          <section className="wasla-panel ws-chat-panel" aria-label={thread.title}>
            <Conversation thread={thread} key={thread.id} apply={apply} />
          </section>
        )}
      </div>
    </>
  );
}
