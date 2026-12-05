// This file renders schema-aligned Client detail drawers and submission dialogs.
import { useId, useState } from "react";
import { Badge, DataTable, DetailText, Dialog, DrawerSummary, Facts, OpenLink, Progress, ReviewSummary, Select, TabButton, readFormSummary } from "../../components/DashboardUI";
import { FIELD_LIMITS } from "../../services/schema/waslaSchema";
import { formatDate, formatDueDate, localIsoDate, toIsoDatePart } from "../../utils/dateFormat";
import { money } from "../admin/operations";
import { Conversation } from "./ClientSections";
import QuotationNextStep from "../../components/QuotationNextStep";
import { clientPolicy } from "./clientState";

const dateOf = (date) => formatDate(date);
const nameOf = (choices, id, key = "title") => choices.find((item) => item.id === id)?.[key] ?? "—";

const forms = {
  requestForm: { title: "Submit work request", action: "saveRequest", submit: "Review submission", confirm: "Confirm work request submission", success: "Work request recorded." },
  paymentForm: { title: "Record payment", action: "payment", submit: "Review payment", confirm: "Confirm payment record", success: "Payment recorded. WASLA Administration will verify it." },
  complaintForm: { title: "Submit complaint", action: "complaint", submit: "Review complaint", confirm: "Confirm complaint submission", success: "Complaint submitted." },
  newMessageForm: { title: "Send direct message", action: "message", submit: "Send message", success: "Direct message sent." },
};

function Confirmation({ title, close, submit, busy = false, children }) {
  return (
    <Dialog compact title={title} close={close}>
      <div className="ad-detail-body">
        <p>{children}</p>
        <div className="cl-actions">
          <button type="button" className="ad-secondary" disabled={busy} onClick={close}>Go back</button>
          <button type="button" className="ad-primary" disabled={busy} onClick={submit}>{busy ? "Saving…" : "Confirm"}</button>
        </div>
      </div>
    </Dialog>
  );
}

function RecordForm({ kind, record, data, apply, close, subject }) {
  const [pending, setPending] = useState(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [summary, setSummary] = useState([]);
  const config = forms[kind];
  const editing = kind === "requestForm" && Boolean(record);
  const title = editing ? "Edit work request" : config.title;

  async function submit(command) {
    if (submitting) return;
    setSubmitting(true);
    try {
      await apply(command, editing ? "Work request updated." : config.success);
      close();
    } catch (problem) {
      setPending(null);
      setError(problem?.message || "Unable to save changes.");
    } finally {
      setSubmitting(false);
    }
  }

  function review(event) {
    event.preventDefault();
    setError("");
    const fields = new FormData(event.currentTarget);
    const values = Object.fromEntries(fields);
    const optional = new Set(["validationLink"]);
    if (Object.entries(values).some(([name, val]) => !optional.has(name) && typeof val === "string" && !val.trim())) {
      setError("Complete all required fields before continuing.");
      return;
    }
    const command = { action: config.action, id: record?.id, values };
    setSummary(readFormSummary(event.currentTarget));
    if (config.confirm && !editing) setPending(command);
    else submit(command);
  }

  return (
    <Dialog
      compact={Boolean(pending)}
      title={pending ? config.confirm : title}
      close={pending ? () => { if (!submitting) setPending(null); } : close}
    >
      <form className="ad-detail-body cl-form" onSubmit={review} hidden={Boolean(pending)}>
        {kind === "requestForm" && (
          <>
            <label>Request title<input name="title" required maxLength={FIELD_LIMITS.WRtitle} defaultValue={record?.title ?? ""} /></label>
            <label>Description<textarea name="description" rows={4} required maxLength={2000} defaultValue={record?.description ?? ""} /></label>
            <label>Site address<input name="siteAddress" required maxLength={FIELD_LIMITS.WRsite_address} defaultValue={record?.siteAddress ?? ""} /></label>
          </>
        )}
        {kind === "paymentForm" && (
          <>
            {!data.projects.length && <p className="ad-empty">You can record a payment once you have a project.</p>}
            <label>
              Project
              <Select
                name="projectId"
                label="Project"
                required
                options={data.projects.map((p) => ({ value: p.id, label: `${p.displayRef} · ${p.name}` }))}
              />
            </label>
            <label>Transaction reference<input name="payRef" required maxLength={FIELD_LIMITS.PAY_ref} autoComplete="off" /></label>
            <label>Amount (EGP)<input name="amount" type="number" required min="0" step="0.01" inputMode="decimal" /></label>
            <label>Payment date<input name="date" type="date" required max={localIsoDate()} defaultValue={localIsoDate()} /></label>
            <label>Receipt link (optional)<input name="validationLink" type="url" maxLength={FIELD_LIMITS.PAYvalidation_link} placeholder="https://" /></label>
          </>
        )}
        {kind === "complaintForm" && (
          <>
            <label>Subject<input name="subject" required maxLength={FIELD_LIMITS.COMsubject} /></label>
            <label>Complaint details<textarea name="body" required rows={4} maxLength={2000} /></label>
          </>
        )}
        {kind === "newMessageForm" && (
          <>
            <label>
              Recipient
              <Select
                name="recipientId"
                label="Recipient"
                required
                defaultValue={data.recipients[0]?.userId ?? ""}
                options={data.recipients.map((person) => ({
                  value: person.userId,
                  label: `${person.name} · ${person.role}`,
                }))}
              />
            </label>
            <label>Subject<input name="subject" required defaultValue={subject} maxLength={FIELD_LIMITS.Msubject} /></label>
            <label>Message<textarea name="text" required rows={4} maxLength={2000} /></label>
          </>
        )}
        {error && <p className="cl-error" role="alert">{error}</p>}
        <div className="cl-actions">
          <button type="submit" className="ad-primary" disabled={submitting}>
            {submitting ? "Saving…" : editing ? "Save changes" : config.submit}
          </button>
        </div>
      </form>
      {pending && (
        <div className="ad-detail-body">
          <p>Check these details before submitting. Choose Go back to change anything.</p>
          <ReviewSummary items={summary} />
          <div className="cl-actions">
            <button type="button" className="ad-secondary" disabled={submitting} onClick={() => setPending(null)}>Go back</button>
            <button type="button" className="ad-primary" disabled={submitting} onClick={() => submit(pending)}>
              {submitting ? "Saving…" : "Confirm"}
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

function ProjectDetail({ record, account, data, open }) {
  const tabGroupId = useId();
  const [tab, setTab] = useState("Overview");
  const tabs = ["Overview", "Tasks", "Team", "Materials"];
  const tasks = record.tasks ?? [];
  const team = record.team ?? [];
  const stocks = record.stocks ?? [];
  const today = localIsoDate();
  const visits = data.inspections.filter(item => item.projectId === record.id && toIsoDatePart(item.date));
  const nextVisit = visits.filter(item => item.status === "Scheduled" && toIsoDatePart(item.date) >= today)
    .sort((a, b) => toIsoDatePart(a.date).localeCompare(toIsoDatePart(b.date)))[0];
  const latest = [
    [record.actualEndDate, "Project completed"], [record.assignmentDate, "Main engineer assigned"],
    ...visits.filter(item => item.status === "Completed").map(item => [item.date, "Site inspection"]),
  ].filter(([date]) => {
    const part = toIsoDatePart(date);
    return part && part <= today;
  }).sort(([a], [b]) => toIsoDatePart(b).localeCompare(toIsoDatePart(a)))[0];

  return (
    <>
      <div className="ad-tabs cl-tabs" role="group" aria-label="Project detail views">
        {tabs.map((label) => (
          <TabButton
            key={label}
            active={tab === label}
            layoutId={`client-project-detail-${tabGroupId}`}
            variant="pill"
            onClick={() => setTab(label)}
          >
            {label}
          </TabButton>
        ))}
      </div>

      {tab === "Overview" && (
        <>
          {latest && <div className="ws-next-step"><strong>Latest recorded milestone</strong><p>{latest[1]} · {dateOf(latest[0])}</p></div>}
          {nextVisit && <OpenLink onClick={() => open("inspections", nextVisit.id)}>Next inspection · {dateOf(nextVisit.date)}</OpenLink>}
          <div className="ws-progress-pair">
            <small>Official completion</small>
            <Progress value={record.completionPercent} />
          </div>
          <Facts
            values={{
              Project: record.displayRef,
              Client: account.name,
              Location: record.location,
              "Approved budget": money(record.approvedBudget),
              "Main engineer": record.engineerName ?? "—",
              "Leader assigned": dateOf(record.assignmentDate),
              "Start date": dateOf(record.startDate),
              "Target date": dateOf(record.targetDate),
              ...(record.actualEndDate ? { "Actual end date": dateOf(record.actualEndDate) } : {}),
            }}
          />
          <OpenLink onClick={() => open("quotes", record.clientQuotationId)}>View accepted quotation</OpenLink>
        </>
      )}

      {tab === "Tasks" && (
        <DataTable
          headers={["Task", "Supervisor", "Status", "Deadline"]}
          rowKeys={tasks.map((t) => t.id)}
          rows={tasks.map((task) => [task.name, task.supervisorName ?? "—", <Badge>{task.status}</Badge>, dateOf(task.deadlineDate)])}
          empty="No tasks recorded for this project."
        />
      )}

      {tab === "Team" && (
        team.length
          ? <ul className="cl-detail-list">{team.map((person) => <li key={person}>{person}</li>)}</ul>
          : <p className="ad-empty">Team roster unavailable.</p>
      )}

      {tab === "Materials" && (
        <DataTable
          headers={["Material", "Code", "Allocated", "Consumed", "Remaining"]}
          rowKeys={stocks.map((s) => s.materialCode)}
          rows={stocks.map((s) => [
            s.materialName,
            s.materialCode,
            `${s.allocatedQuantity} ${s.unit}`,
            `${s.consumedQuantity} ${s.unit}`,
            `${s.remainingQuantity} ${s.unit}`,
          ])}
          empty="No site material stock recorded for this project."
        />
      )}
    </>
  );
}

function DetailContent({ kind, record, data, account, open, confirm, apply }) {
  if (kind === "projects") return <ProjectDetail record={record} account={account} data={data} open={open} />;
  if (kind === "conversations") return <Conversation thread={record} apply={apply} />;

  if (kind === "payments") {
    const project = data.projects.find((p) => p.id === record.projectId);
    return (
      <Facts
        values={{
          "Transaction reference": record.payRef,
          Project: project ? `${project.displayRef} · ${project.name}` : "—",
          Amount: money(record.amount),
          "Payment date": dateOf(record.date),
          Status: record.status,
          "Verified on": record.verificationDate ? dateOf(record.verificationDate) : "Awaiting WASLA verification",
          "Receipt link": record.validationLink ?? "Not attached",
        }}
      />
    );
  }

  if (kind === "requests") {
    const editable = clientPolicy.requestEditable(record, data.quotations);
    return (
      <>
        <DetailText title="Request description">{record.description}</DetailText>
        <Facts
          values={{
            Reference: record.displayRef,
            "Site address": record.siteAddress,
            Submitted: dateOf(record.submissionDate),
            Status: record.status,
          }}
        />
        {data.recipients.length > 0 && <OpenLink onClick={() => open("newMessageForm", undefined, record.displayRef + " · " + record.title)}>Message about this request</OpenLink>}
        {editable && (
          <div className="cl-actions">
            <button type="button" className="ad-primary" onClick={() => open("requestForm", record.id)}>Edit request</button>
            <button
              type="button"
              className="ad-secondary"
              onClick={() => confirm("Cancel this work request?", "The request will remain visible with Cancelled status.", { action: "cancelRequest" }, "Work request cancelled.")}
            >
              Cancel request
            </button>
          </div>
        )}
      </>
    );
  }

  if (kind === "inspections") {
    const linkedWr = (record.workRequestIds ?? []).map((id) => nameOf(data.requests, id, "displayRef")).join(", ") || "—";
    return (
      <>
        <Facts
          values={{
            Reference: record.displayRef,
            Project: nameOf(data.projects, record.projectId, "name"),
            "Linked work requests": linkedWr,
            "Conducting engineer": record.engineerName ?? "—",
            "Scheduled date": dateOf(record.date),
            "Assigned on": dateOf(record.assignmentDate),
            "Estimated cost": money(record.estimatedCost),
          }}
        />
        <DetailText title="Description">{record.description}</DetailText>
        {record.notes && <DetailText title="Inspection notes">{record.notes}</DetailText>}
        <p className="cl-muted">Site inspections are linked to an approved project and managed by WASLA Administration and Engineering.</p>
      </>
    );
  }

  if (kind === "quotes") {
    const project = data.projects.find((item) => item.clientQuotationId === record.id);
    const acceptedSibling = data.quotations.find(
      (item) => item.id !== record.id && item.workRequestId === record.workRequestId && item.decisionStatus === "Accepted",
    );
    return (
      <>
        <QuotationNextStep client status={record.decisionStatus} project={project} expired={record.isExpired} superseded={acceptedSibling} />
        {record.summary && <DetailText title="Quotation summary">{record.summary}</DetailText>}
        <Facts
          values={{
            Reference: record.displayRef,
            "Work request": `${nameOf(data.requests, record.workRequestId)} · WR-${record.workRequestId}`,
            "Issued on": dateOf(record.issueDate),
            "Valid until": dateOf(record.validUntilDate),
            "Proposed total": money(record.proposedTotalAmount),
            Status: record.decisionStatus,
          }}
        />
        {project && <OpenLink onClick={() => open("projects", project.id)}>View related project</OpenLink>}
        {data.recipients.length > 0 && <OpenLink onClick={() => open("newMessageForm", undefined, record.displayRef + " · Quotation scope")}>Message about this quotation</OpenLink>}
        {clientPolicy.quoteDecision(record) && !acceptedSibling && (
          <div className="cl-actions">
            <button
              type="button"
              className="ad-primary"
              onClick={() => confirm("Accept this quotation?", "WASLA Administration will review accepted quotations for project creation.", { action: "quote", decision: "Accepted" }, "Quotation accepted.")}
            >
              Accept quotation
            </button>
            <button
              type="button"
              className="ad-secondary"
              onClick={() => confirm("Reject this quotation?", "The quotation will remain recorded with Rejected status.", { action: "quote", decision: "Rejected" }, "Quotation rejected.")}
            >
              Reject quotation
            </button>

          </div>
        )}
      </>
    );
  }

  return (
    <>
      <Facts values={{ Complaint: record.displayRef, Submitted: dateOf(record.sentDate), Status: record.status }} />
      <DetailText title="Complaint details">{record.body}</DetailText>
    </>
  );
}

export default function ClientDetails({ overlay, data, account, apply, open, close }) {
  const [pending, setPending] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const { kind, id } = overlay;
  const formRecords = { requestForm: "requests" };
  const collectionMap = {
    requests: data.requests,
    inspections: data.inspections,
    quotes: data.quotations,
    projects: data.projects,
    complaints: data.complaints,
    payments: data.payments,
    conversations: data.conversations,
  };
  const record = kind in formRecords
    ? data[formRecords[kind]]?.find((item) => item.id === id)
    : collectionMap[kind]?.find((item) => item.id === id);

  if (forms[kind] && (!id || record)) {
    return <RecordForm kind={kind} record={record} data={data} apply={apply} close={close} subject={overlay.subject?.slice(0, FIELD_LIMITS.Msubject)} />;
  }

  if (kind === "compare") {
    const choices = data.quotations.filter((quote) => quote.workRequestId === id);
    const amounts = choices.map((q) => Number(q.proposedTotalAmount)).filter(Number.isFinite);
    const lowest = amounts.length ? Math.min(...amounts) : null;
    const acceptedSibling = choices.some((q) => q.decisionStatus === "Accepted");
    return (
      <>
        <Dialog title="Compare quotations" close={close} drawer>
          <div className="ad-detail-body">
            <p>Quotations for {nameOf(data.requests, id)} · WR-{id}</p>
            {feedback && <p className="cl-feedback" role="status">{feedback}</p>}
            {error && <p className="cl-error" role="alert">{error}</p>}
            {choices.length ? (
              <div className="cl-compare-grid">
                {choices.map((quote) => {
                  const amount = Number(quote.proposedTotalAmount);
                  const isBest = lowest != null && amount === lowest && choices.length > 1;
                  const delta = lowest != null && Number.isFinite(amount) ? amount - lowest : 0;
                  const canAccept = clientPolicy.quoteDecision(quote) && !acceptedSibling;
                  return (
                    <article className="cl-compare-card" key={quote.id} data-best={isBest}>
                      <div className="cl-compare-head">
                        <div>
                          <OpenLink onClick={() => open("quotes", quote.id)}>{quote.displayRef}</OpenLink>
                        </div>
                        <div className="cl-compare-tags">
                          {isBest && <span className="cl-compare-delta" data-best="true">Lowest quote</span>}
                          <Badge>{quote.decisionStatus}</Badge>
                        </div>
                      </div>
                      <div className="cl-compare-price">
                        <strong>{money(quote.proposedTotalAmount)}</strong>
                        {delta > 0 && <span className="cl-compare-delta">+{money(delta)} vs lowest</span>}
                      </div>
                      <p className="cl-compare-summary">{quote.summary ?? "No scope summary provided."}</p>
                      <div className="cl-compare-foot">
                        <span>Valid until {quote.decisionStatus === "Pending" ? formatDueDate(quote.validUntilDate) : dateOf(quote.validUntilDate)}</span>
                        <div className="cl-compare-actions">
                          <button type="button" className="ad-secondary" onClick={() => open("quotes", quote.id)}>
                            Details
                          </button>
                          {canAccept && (
                            <button
                              type="button"
                              className="ad-primary"
                              onClick={() =>
                                setPending({
                                  title: `Accept ${quote.displayRef}?`,
                                  description: `Confirm accepting ${quote.displayRef} (${money(quote.proposedTotalAmount)}). WASLA Administration will review it for project creation.`,
                                  command: { action: "quote", decision: "Accepted", id: quote.id },
                                  success: `${quote.displayRef} accepted.`,
                                })
                              }
                            >
                              Accept
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <p className="ad-empty">No quotes are available to compare.</p>
            )}
          </div>
        </Dialog>
        {pending && (
          <Confirmation
            title={pending.title}
            busy={submitting}
            close={() => { if (!submitting) setPending(null); }}
            submit={async () => {
              if (submitting) return;
              setSubmitting(true);
              try {
                await apply(pending.command);
                setFeedback(pending.success);
                setError("");
              } catch (problem) {
                setError(problem?.message || "Action failed.");
                setFeedback("");
              } finally {
                setSubmitting(false);
                setPending(null);
              }
            }}
          >
            {pending.description}
          </Confirmation>
        )}
      </>
    );
  }

  const title = record ? (record.title ?? record.name ?? record.subject ?? record.description ?? record.displayRef ?? record.payRef) : "Record unavailable";
  const summaryTitle = record && kind === "quotes"
    ? `${nameOf(data.requests, record.workRequestId)}`
    : title;
  const statusValue = record ? (record.status ?? record.decisionStatus) : null;
  const summaryMeta = record
    ? kind === "projects"
      ? `${record.displayRef} · ${record.location}`
      : kind === "requests"
        ? `${record.displayRef} · ${dateOf(record.submissionDate)}`
        : kind === "inspections"
          ? `${record.displayRef} · ${dateOf(record.date)}`
          : kind === "quotes"
            ? `${record.displayRef} · ${money(record.proposedTotalAmount)}`
            : kind === "complaints"
              ? `${record.displayRef} · ${dateOf(record.sentDate)}`
              : kind === "payments"
                ? `${money(record.amount)} · ${dateOf(record.date)}`
                : record.displayRef
    : null;
  return (
    <>
      <Dialog title={title} close={close} drawer>
        <div className="ad-detail-body">
          {record ? (
            <>
              {kind !== "conversations" && (
                <DrawerSummary status={statusValue} title={summaryTitle} meta={summaryMeta} />
              )}
              {feedback && <p className="cl-feedback" role="status">{feedback}</p>}
              {error && <p className="cl-error" role="alert">{error}</p>}
              <DetailContent
                kind={kind}
                record={record}
                data={data}
                account={account}
                open={open}
                apply={apply}
                confirm={(heading, description, command, success) => setPending({ title: heading, description, command, success })}
              />
            </>
          ) : (
            <p>This record is unavailable in your client workspace.</p>
          )}
        </div>
      </Dialog>
      {pending && (
        <Confirmation
          title={pending.title}
          busy={submitting}
          close={() => { if (!submitting) setPending(null); }}
          submit={async () => {
            if (submitting) return;
            setSubmitting(true);
            try {
              await apply({ ...pending.command, id });
              setFeedback(pending.success);
              setError("");
            } catch (problem) {
              setError(problem?.message || "Action failed.");
              setFeedback("");
            } finally {
              setSubmitting(false);
              setPending(null);
            }
          }}
        >
          {pending.description}
        </Confirmation>
      )}
    </>
  );
}
