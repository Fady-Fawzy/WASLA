// This file renders schema-aligned Client detail drawers and submission dialogs.
import { useId, useRef, useState } from "react";
import { Badge, DataTable, DetailText, Dialog, dismissDialog, DrawerSummary, Facts, OpenLink, Progress, ReviewSummary, Select, TabButton, readFormSummary, reportBlankFields, useReviewStepFocus } from "../../components/DashboardUI";
import { FIELD_LIMITS } from "../../services/schema/waslaSchema";
import { formatDate, formatDateTime, formatDueDate, localIsoDate, toIsoDatePart } from "../../utils/dateFormat";
import { money } from "../admin/operations";
import { deriveDisplayRef } from "../../services/api/mappers";
import { Conversation } from "./ClientSections";
import QuotationNextStep from "../../components/QuotationNextStep";
import { bookableRequests, clientPolicy } from "./clientState";

const dateOf = (date) => formatDate(date);
// Site visits have a time of day; the other dates here are calendar days.
const visitOf = (date) => formatDateTime(date);
const isOpenVisit = (inspection) => ["Requested", "Scheduled"].includes(inspection.status);
// The earliest value a datetime-local input accepts: the next minute, in the browser's time zone.
const soonest = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000 + 60_000).toISOString().slice(0, 16);
const nameOf = (choices, id, key = "title") => choices.find((item) => item.id === id)?.[key] ?? "—";

const forms = {
  requestForm: { title: "Submit work request", action: "saveRequest", submit: "Review submission", confirm: "Confirm work request submission", confirmLabel: "Submit request", success: "Work request recorded." },
  paymentForm: { title: "Record payment", action: "payment", submit: "Review payment", confirm: "Confirm payment record", confirmLabel: "Record payment", success: "Payment recorded. WASLA Administration will verify it." },
  complaintForm: { title: "Send a complaint to the Super Admin", action: "complaint", submit: "Review complaint", confirm: "Check your complaint", confirmLabel: "Send complaint", success: "Complaint sent to the Super Admin." },
  newMessageForm: { title: "Send direct message", action: "message", submit: "Send message", success: "Direct message sent." },
  inspectionForm: { title: "Book site inspection", action: "bookInspection", submit: "Review booking", confirm: "Confirm inspection booking", confirmLabel: "Book inspection", success: "Inspection requested. WASLA Administration will assign an engineer and confirm the visit." },
  rescheduleForm: { title: "Reschedule site inspection", action: "rescheduleInspection", submit: "Save new time", success: "Inspection rescheduled." },
};

/**
 * A date or date-and-time field that also says the chosen value in words ("12 May 2026"). The browser's
 * own picker shows mm/dd/yyyy on many systems, which reads as the wrong day here.
 */
function DateField({ label, type = "date", defaultValue = "", ...input }) {
  const [value, setValue] = useState(defaultValue);
  const hintId = useId();
  const spoken = value ? (type === "date" ? formatDate(value) : formatDateTime(value)) : "";
  return (
    <label>
      {label}
      {/* Named by the label text alone: the hint inside the <label> would otherwise be read in the name and
          again as the description. */}
      <input type={type} defaultValue={defaultValue} onChange={(event) => setValue(event.target.value)} aria-label={label} aria-describedby={hintId} {...input} />
      <small id={hintId} className="cl-hint" aria-live="polite">{spoken ? `Selected: ${spoken}` : ""}</small>
    </label>
  );
}

function Confirmation({ title, close, submit, busy = false, confirmLabel = "Confirm", danger = false, children }) {
  return (
    <Dialog compact title={title} close={close}>
      <div className="ad-detail-body">
        {children}
        <div className="cl-actions">
          <button type="button" className="ad-secondary" disabled={busy} onClick={(event) => dismissDialog(event, close)}>Go back</button>
          <button type="button" className={danger ? "ad-danger" : "wasla-primary"} disabled={busy} onClick={submit}>{busy ? "Saving…" : confirmLabel}</button>
        </div>
      </div>
    </Dialog>
  );
}

/**
 * What accepting or rejecting a quotation will do, said before it is done: the amount, the validity date
 * and, on acceptance, the other open quotations for the same work request that it closes.
 */
function quoteDecision(quote, decision, quotations) {
  const amount = money(quote.proposedTotalAmount);
  if (decision === "Accepted") {
    const closes = quotations.filter(
      (item) => item.id !== quote.id && item.workRequestId === quote.workRequestId && item.decisionStatus === "Pending",
    );
    return {
      title: `Accept ${quote.displayRef}?`,
      confirmLabel: `Accept ${amount}`,
      command: { action: "quote", decision: "Accepted", id: quote.id },
      success: `${quote.displayRef} accepted. WASLA Administration will review it to create your project.`,
      description: (
        <>
          <p>
            You are accepting <b>{quote.displayRef}</b> for <b>{amount}</b>, valid until {dateOf(quote.validUntilDate)}.
            WASLA Administration will then review it to create your project.
          </p>
          {closes.length > 0 && (
            <p className="cl-confirm-warning" role="note">
              {closes.map((item) => `${item.displayRef} (${money(item.proposedTotalAmount)})`).join(", ")}{" "}
              {closes.length === 1 ? "is" : "are"} for the same work request and will be closed as not selected.
            </p>
          )}
        </>
      ),
    };
  }
  return {
    title: `Reject ${quote.displayRef}?`,
    confirmLabel: "Reject quotation",
    danger: true,
    command: { action: "quote", decision: "Rejected", id: quote.id },
    success: `${quote.displayRef} rejected.`,
    description: (
      <p>
        <b>{quote.displayRef}</b> ({amount}) will be marked Rejected and can’t be accepted afterwards. To ask for a revised
        quotation, message WASLA Administration.
      </p>
    ),
  };
}

function RecordForm({ kind, record, data, apply, close, subject, preset }) {
  const [pending, setPending] = useState(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [summary, setSummary] = useState([]);
  // Set once the save succeeded: the dialog's exit then closes the whole form. Without it the exit
  // runs the confirm step's close, which only steps back to the filled-in form, inviting a duplicate.
  const savedRef = useRef(false);
  // Moving between the form and its review step hides the control that had focus; take focus along.
  const formRef = useRef(null);
  const reviewRef = useRef(null);
  useReviewStepFocus(Boolean(pending) && !savedRef.current, formRef, reviewRef);
  const config = forms[kind];
  const editing = kind === "requestForm" && Boolean(record);
  const title = editing ? "Edit work request" : config.title;
  // Only Approved requests with no open booking can be booked (the server enforces the same rule).
  const bookable = bookableRequests(data.requests, data.inspections);
  const cannotBook = kind === "inspectionForm" && !bookable.length;
  // Payments are recorded against a project, so with none there is nothing to submit.
  const cannotPay = kind === "paymentForm" && !data.projects.length;

  async function submit(command) {
    if (submitting) return;
    setSubmitting(true);
    try {
      await apply(command, editing ? "Work request updated." : config.success);
      savedRef.current = true;
      dismissDialog(null, close);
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
    const blank = reportBlankFields(event.currentTarget, { optional: ["validationLink"] });
    if (blank) {
      setError(blank);
      return;
    }
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const command = { action: config.action, id: record?.id, values };
    setSummary(readFormSummary(event.currentTarget));
    if (config.confirm && !editing) setPending(command);
    else submit(command);
  }

  return (
    <Dialog
      compact={Boolean(pending)}
      title={pending ? config.confirm : title}
      close={() => {
        if (savedRef.current || !pending) close();
        else if (!submitting) setPending(null);
      }}
    >
      <form ref={formRef} className="ad-detail-body cl-form" onSubmit={review} hidden={Boolean(pending)}>
        {kind === "requestForm" && (
          <>
            <label>Request title<input name="title" required maxLength={FIELD_LIMITS.WRtitle} defaultValue={record?.title ?? ""} /></label>
            <label>Description<textarea name="description" rows={4} required maxLength={2000} defaultValue={record?.description ?? ""} /></label>
            <label>Site address<input name="siteAddress" required maxLength={FIELD_LIMITS.WRsite_address} defaultValue={record?.siteAddress ?? ""} /></label>
          </>
        )}
        {kind === "paymentForm" && (
          <>
            {cannotPay ? (
              <p className="ad-empty">You can record a payment once WASLA has created a project from one of your accepted quotations.</p>
            ) : (
              <>
                <label>
                  Project
                  <Select
                    name="projectId"
                    label="Project"
                    required
                    placeholder="Choose the project you paid for"
                    defaultValue={data.projects.length === 1 ? data.projects[0].id : undefined}
                    options={data.projects.map((p) => ({ value: p.id, label: `${p.displayRef} · ${p.name}` }))}
                  />
                </label>
                <label>
                  Transaction reference
                  <input name="payRef" required maxLength={FIELD_LIMITS.PAY_ref} autoComplete="off" placeholder="e.g. bank transfer or receipt number" />
                </label>
                <label>Amount (EGP)<input name="amount" type="number" required min="0.01" step="0.01" inputMode="decimal" data-currency="EGP" /></label>
                <DateField label="Payment date" name="date" required max={localIsoDate()} defaultValue={localIsoDate()} />
                <label>Receipt link (optional)<input name="validationLink" type="url" maxLength={FIELD_LIMITS.PAYvalidation_link} placeholder="https://" /></label>
              </>
            )}
          </>
        )}
        {kind === "complaintForm" && (
          <>
            <label>Subject<input name="subject" required maxLength={FIELD_LIMITS.COMsubject} /></label>
            <label>Complaint details<textarea name="body" required rows={4} maxLength={2000} /></label>
          </>
        )}
        {kind === "inspectionForm" && (
          <>
            {cannotBook ? (
              <p className="ad-empty">
                Site inspections can be booked only after WASLA approves the work request. You have no approved work request
                without a booking right now; you can book one as soon as WASLA approves a request.
              </p>
            ) : (
              <>
                <label>
                  Work request
                  <Select
                    name="workRequestId"
                    label="Work request"
                    required
                    options={bookable.map((request) => ({ value: request.id, label: `${request.displayRef} · ${request.title}` }))}
                  />
                </label>
                <DateField label="Preferred date and time" type="datetime-local" name="date" required min={soonest()} />
                <label>What should be inspected<textarea name="description" required rows={4} maxLength={2000} /></label>
                <p className="cl-muted">Only work requests WASLA has approved are listed. WASLA Administration assigns an engineer and confirms the visit. You can change the time until it is done.</p>
              </>
            )}
          </>
        )}
        {kind === "rescheduleForm" && record && (
          <>
            <Facts values={{ Inspection: record.displayRef, Description: record.description, "Current time": visitOf(record.date), Status: record.status }} />
            <DateField label="New date and time" type="datetime-local" name="date" required min={soonest()} />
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
                defaultValue={preset?.recipientId ?? data.recipients[0]?.userId ?? ""}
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
          <button type="button" className="ad-secondary" disabled={submitting} onClick={(event) => dismissDialog(event, close)}>Cancel</button>
          <button type="submit" className="wasla-primary" disabled={submitting || cannotBook || cannotPay}>
            {submitting ? "Saving…" : editing ? "Save changes" : config.submit}
          </button>
        </div>
      </form>
      {pending && (
        <div className="ad-detail-body">
          <p ref={reviewRef} tabIndex={-1} className="ws-review-intro">Check these details before submitting. Choose Go back to change anything.</p>
          <ReviewSummary items={summary} />
          <div className="cl-actions">
            <button type="button" className="ad-secondary" disabled={submitting} onClick={() => setPending(null)}>Go back</button>
            <button type="button" className="wasla-primary" disabled={submitting} onClick={() => submit(pending)}>
              {submitting ? "Saving…" : config.confirmLabel ?? "Confirm"}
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
  const tasks = record.tasks ?? [];
  const team = record.team ?? [];
  const stocks = record.stocks ?? [];
  // Site stock isn't loaded for clients from the server yet; a tab that is always empty is left out.
  const tabs = stocks.length ? ["Overview", "Tasks", "Team", "Materials"] : ["Overview", "Tasks", "Team"];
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
      <div className="wasla-tabs cl-tabs" role="group" aria-label="Project sections">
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
          {nextVisit && <OpenLink onClick={() => open("inspections", nextVisit.id)}>Next inspection · {visitOf(nextVisit.date)}</OpenLink>}
          <div className="ws-progress-pair">
            <small>Official completion</small>
            <Progress value={record.completionPercent} />
          </div>
          <Facts
            values={{
              Project: record.displayRef,
              Client: account.name,
              Location: record.location,
              Status: record.status,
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
          headers={["Task", "Supervisor", "Status", "Start date", "Deadline"]}
          rowKeys={tasks.map((t) => t.id)}
          rows={tasks.map((task) => [task.name, task.supervisorName ?? "—", <Badge>{task.status}</Badge>, dateOf(task.startDate), dateOf(task.deadlineDate)])}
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
    const nextStep =
      record.status === "Verified"
        ? "WASLA verified this payment. Nothing else is needed from you."
        : record.status === "Rejected"
          ? "WASLA could not verify this payment. Check the reference and amount, then message WASLA Administration or record it again."
          : "WASLA Administration will check this payment against your transfer and verify it. You’ll see the status change here.";
    return (
      <>
        <div className="ws-next-step"><strong>Next step</strong><p>{nextStep}</p></div>
        <Facts
          values={{
            "Transaction reference": record.payRef,
            Project: project ? `${project.displayRef} · ${project.name}` : "—",
            Amount: money(record.amount),
            "Payment date": dateOf(record.date),
            Status: record.status,
            "Verified on": record.verificationDate ? dateOf(record.verificationDate) : "Awaiting WASLA verification",
            "Receipt link": record.validationLink
              ? <a className="wasla-link" href={record.validationLink} target="_blank" rel="noopener noreferrer">Open receipt<span className="ad-sr"> (opens in a new tab)</span></a>
              : "Not attached",
          }}
        />
        {project && <OpenLink onClick={() => open("projects", project.id)}>View project</OpenLink>}
        {data.recipients.length > 0 && (
          <OpenLink onClick={() => open("newMessageForm", undefined, `${record.payRef} · Payment`)}>Message about this payment</OpenLink>
        )}
      </>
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
            <button type="button" className="wasla-primary" onClick={() => open("requestForm", record.id)}>Edit request</button>
            <button
              type="button"
              className="ad-secondary"
              onClick={() => confirm({
                title: `Cancel ${record.displayRef}?`,
                description: <p>The request will stay visible with Cancelled status, and WASLA won’t prepare a quotation for it.</p>,
                confirmLabel: "Cancel request",
                danger: true,
                command: { action: "cancelRequest" },
                success: "Work request cancelled.",
              })}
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
            Project: record.projectId == null ? "Not linked to a project yet" : nameOf(data.projects, record.projectId, "name"),
            "Linked work requests": linkedWr,
            "Conducting engineer": record.engineerName ?? "Unassigned",
            [record.status === "Requested" ? "Requested time" : "Visit time"]: visitOf(record.date),
            "Assigned on": record.assignmentDate ? dateOf(record.assignmentDate) : "—",
            "Estimated cost": money(record.estimatedCost),
          }}
        />
        <DetailText title="Description">{record.description}</DetailText>
        {record.notes && <DetailText title="Inspection notes">{record.notes}</DetailText>}
        {isOpenVisit(record) && (
          <div className="cl-actions">
            <button type="button" className="wasla-primary" onClick={() => open("rescheduleForm", record.id)}>Reschedule</button>
          </div>
        )}
        <p className="cl-muted">
          {record.status === "Requested"
            ? "WASLA Administration will assign an engineer and an estimated cost, then confirm the visit."
            : "Site inspections are managed by WASLA Administration and Engineering."}
        </p>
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
            "Work request": `${nameOf(data.requests, record.workRequestId)} · ${deriveDisplayRef("WR", record.workRequestId)}`,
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
              className="wasla-primary"
              onClick={() => confirm(quoteDecision(record, "Accepted", data.quotations))}
            >
              Accept quotation
            </button>
            <button
              type="button"
              className="ad-secondary"
              onClick={() => confirm(quoteDecision(record, "Rejected", data.quotations))}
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
  const formRecords = { requestForm: "requests", rescheduleForm: "inspections" };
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
    return <RecordForm kind={kind} record={record} data={data} apply={apply} close={close} subject={overlay.subject?.slice(0, FIELD_LIMITS.Msubject)} preset={overlay.preset} />;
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
            <p>Quotations for {nameOf(data.requests, id)} · {deriveDisplayRef("WR", id)}</p>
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
                        <span>
                          Issued {dateOf(quote.issueDate)} · Valid until {quote.decisionStatus === "Pending" ? formatDueDate(quote.validUntilDate) : dateOf(quote.validUntilDate)}
                          {quote.decisionStatus === "Pending" && quote.isExpired && <> · <strong>Expired</strong></>}
                        </span>
                        <div className="cl-compare-actions">
                          <button type="button" className="ad-secondary" onClick={() => open("quotes", quote.id)}>
                            Details
                          </button>
                          {canAccept && (
                            <button
                              type="button"
                              className="wasla-primary"
                              onClick={() => setPending(quoteDecision(quote, "Accepted", data.quotations))}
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
            confirmLabel={pending.confirmLabel}
            danger={pending.danger}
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
          ? `${record.displayRef} · ${visitOf(record.date)}`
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
                confirm={setPending}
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
          confirmLabel={pending.confirmLabel}
          danger={pending.danger}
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
