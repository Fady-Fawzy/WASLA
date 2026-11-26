// This file shows client record details and handles actions in dialogs.
import { useEffect, useState } from "react";
import { Badge, DataTable, Dialog, Facts, OpenLink, Progress } from "../../components/DashboardUI";
import { dateText, money } from "../admin/operations";
import { Conversation } from "./ClientSections";
import { demoPolicy } from "./clientState";
import { requestTypes } from "./demoData";

const dateOf = (date) => date ? dateText(date) : "—";
const nameOf = (choices, id) => choices.find((item) => item.id === id)?.title ?? "—";
const forms = {
  requestForm: { title: "Submit new request", action: "saveRequest", submit: "Review submission", confirm: "Confirm request submission", success: "Request submitted in the demo." },
  inspectionForm: { title: "Request inspection date", action: "inspection", submit: "Send date request", success: "Preferred date submitted for review." },
  paymentForm: { title: "Submit payment details", action: "payment", submit: "Submit payment proof", success: "Payment proof recorded for verification in the demo." },
  complaintForm: { title: "Submit complaint", action: "complaint", submit: "Review complaint", confirm: "Confirm complaint submission", success: "Complaint submitted in the demo." },
  quoteChanges: { title: "Request quotation changes", action: "quote", submit: "Send change request", success: "Quotation changes requested in the demo." },
};

function Attachment({ file }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!(file instanceof File)) return;
    const link = URL.createObjectURL(file);
    setUrl(link);
    return () => URL.revokeObjectURL(link);
  }, [file]);

  if (typeof file === "string") return <p>{file} · Sample attachment</p>;
  return url ? <a className="cl-text-link" href={url} download={file.name}>{file.name}</a> : <p>No attachment provided.</p>;
}

function RecordForm({ kind, record, data, apply, close }) {
  const [pending, setPending] = useState(null);
  const [error, setError] = useState("");
  const config = forms[kind];
  const editing = kind === "requestForm" && Boolean(record);
  const title = editing ? "Edit request" : kind === "inspectionForm" && record ? "Request inspection date change" : config.title;

  function submit(command) {
    try {
      apply(command, editing ? "Request updated in the demo." : config.success);
      close();
    } catch (problem) {
      setPending(null);
      setError(problem.message);
    }
  }

  function review(event) {
    event.preventDefault();
    setError("");
    const fields = new FormData(event.currentTarget);
    const values = Object.fromEntries(fields);
    if (values.attachment && !values.attachment.name) values.attachment = record?.attachment;
    if (["description", "location", "title", "reference", "note"].some((key) => key in values && !values[key].trim())) {
      setError("Complete all required fields before continuing.");
      return;
    }
    const command = { action: config.action, id: record?.id, values, decision: "Changes requested" };
    if (config.confirm && !editing) setPending(command);
    else submit(command);
  }

  return (
    <Dialog title={title} close={close}>
      <form className="ad-detail-body cl-form" onSubmit={review}>
        {kind === "requestForm" && <>
          <label>Request type<select name="type" required defaultValue={record?.type ?? ""}>
            <option value="" disabled>Choose a type</option>
            {requestTypes.map((type) => <option key={type}>{type}</option>)}
          </select></label>
          <label>Project description<textarea name="description" rows={3} required maxLength={1200} defaultValue={record?.description} /></label>
          <label>Requested location<input name="location" required maxLength={160} defaultValue={record?.location} /></label>
          <label>Area or property information (optional)<input name="area" maxLength={160} defaultValue={record?.area} /></label>
          <label>Additional notes (optional)<textarea name="notes" rows={2} maxLength={1200} defaultValue={record?.notes} /></label>
          <label>Supporting attachment (optional)<input name="attachment" type="file" /></label>
          {record?.attachment && <Attachment file={record.attachment} />}
        </>}
        {kind === "inspectionForm" && <>
          {record ? <p>The current visit on {dateOf(record.date)} stays scheduled while WASLA reviews your request.</p> :
            <label>Related work request<select name="requestId" required defaultValue="">
              <option value="" disabled>Choose a work request</option>
              {data.requests.filter(demoPolicy.inspectionRequest).map((item) => <option key={item.id} value={item.id}>{item.id} · {item.title}</option>)}
            </select></label>}
          <label>Preferred date<input name="desiredDate" type="date" required defaultValue={record?.desiredDate} /></label>
        </>}
        {kind === "paymentForm" && <>
          <p>Use the transaction details from a payment you’ve already made. Proof is held in this demo session.</p>
          <label>Related project<select name="projectId" required defaultValue="">
            <option value="" disabled>Choose a project</option>
            {data.projects.map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}
          </select></label>
          <div className="cl-form-grid">
            <label>Amount (EGP)<input name="amount" type="number" min="0.01" step="0.01" required /></label>
            <label>Payment date<input name="date" type="date" required /></label>
          </div>
          <label>Transaction reference<input name="reference" required maxLength={160} /></label>
          <label>Payment proof<input name="attachment" type="file" required /></label>
        </>}
        {kind === "complaintForm" && <>
          <label>Subject<input name="title" required maxLength={100} /></label>
          <label>Description<textarea name="description" required rows={4} maxLength={2000} /></label>
        </>}
        {kind === "quoteChanges" && <label>Requested changes<textarea name="note" required rows={4} maxLength={1200} /></label>}
        {error && <p className="cl-error" role="alert">{error}</p>}
        <div className="cl-actions"><button type="submit" className="ad-primary">{editing ? "Save changes" : config.submit}</button></div>
      </form>
      {pending && (
        <Confirmation title={config.confirm} close={() => setPending(null)} submit={() => submit(pending)}>
          The record will be added to your demo workspace.
        </Confirmation>
      )}
    </Dialog>
  );
}

function Confirmation({ title, close, submit, children }) {
  return (
    <Dialog title={title} close={close}>
      <div className="ad-detail-body">
        <p>{children}</p>
        <div className="cl-actions">
          <button type="button" className="ad-secondary" onClick={close}>Go back</button>
          <button type="button" className="ad-primary" onClick={submit}>Confirm</button>
        </div>
      </div>
    </Dialog>
  );
}

function ProjectDetail({ record, account, data, open }) {
  const [tab, setTab] = useState("Overview");
  const tabs = ["Overview", "Progress", "Tasks", "Team", "Materials", "Payments"];
  const payments = data.payments.filter((item) => item.projectId === record.id);
  return (
    <>
      <div className="ad-tabs cl-tabs" role="group" aria-label="Project detail views">
        {tabs.map((label) => <button key={label} type="button" aria-pressed={tab === label} onClick={() => setTab(label)}>{label}</button>)}
      </div>
      {tab === "Overview" && <>
        <p>{record.summary}</p>
        <Facts values={{ Project: record.id, Client: account.company ?? account.name, Location: record.location, "Main engineer": record.engineer, "Started on": dateOf(record.start), "Target completion": dateOf(record.target), ...(record.completed ? { "Completed on": dateOf(record.completed) } : {}) }} />
        <OpenLink onClick={() => open("quotes", record.quoteId)}>View accepted quotation</OpenLink>
      </>}
      {tab === "Progress" && <>
        <Progress value={record.completion} />
        <h3>Recent site updates</h3>
        <ul className="cl-activity">{record.updates.map(({ date, text }) => <li key={text}><div><span>{text}</span><small>{dateOf(date)}</small></div></li>)}</ul>
        <h3>Milestones</h3><ul className="cl-detail-list">{record.milestones.map((item) => <li key={item}>{item}</li>)}</ul>
      </>}
      {tab === "Tasks" && <DataTable headers={["Task", "Engineer", "Status", "Due"]} rows={record.tasks.map((task) => [task.title, task.engineer, <Badge>{task.status}</Badge>, dateOf(task.due)])} />}
      {tab === "Team" && <ul className="cl-detail-list">{record.team.map((person) => <li key={person}>{person}{person === record.engineer ? " · Main engineer" : ""}</li>)}</ul>}
      {tab === "Materials" && <ul className="cl-detail-list">{record.materials.map((item) => <li key={item}>{item}</li>)}</ul>}
      {tab === "Payments" && <DataTable headers={["Payment", "Amount", "Status"]} rows={payments.map((item) => [<OpenLink onClick={() => open("payments", item.id)}>{item.id}</OpenLink>, money(item.amount), <Badge>{item.status}</Badge>])} />}
    </>
  );
}

function DetailContent({ kind, record, data, account, open, confirm, apply }) {
  if (kind === "projects") return <ProjectDetail record={record} account={account} data={data} open={open} />;
  if (kind === "conversations") return <Conversation thread={record} apply={apply} />;
  if (kind === "requests") return (
    <>
      <p>{record.description}</p>
      <Facts values={{ Reference: record.id, Type: record.type, Location: record.location, Submitted: dateOf(record.date), Area: record.area || "—", Notes: record.notes || "—" }} />
      {record.attachment && <><h3>Supporting attachment</h3><Attachment file={record.attachment} /></>}
      {demoPolicy.requestEditable(record) && <div className="cl-actions">
        <button type="button" className="ad-primary" onClick={() => open("requestForm", record.id)}>Edit request</button>
        <button type="button" className="ad-secondary" onClick={() => confirm("Cancel this request?", "The request will stay in your history.", { action: "cancelRequest" }, "Request cancelled.")}>Cancel request</button>
      </div>}
    </>
  );
  if (kind === "inspections") return (
    <>
      <Facts values={{ Reference: record.id, "Work request": record.requestId, Location: record.location, "Assigned engineer": record.engineer ?? "To be assigned", "Scheduled date": record.status === "Pending" ? "Awaiting schedule" : dateOf(record.date), ...(record.desiredDate ? { "Requested date": dateOf(record.desiredDate) } : {}) }} />
      {record.result && <><h3>Inspection result</h3><p>{record.result}</p></>}
      {record.summary && <><h3>Technical summary</h3><p>{record.summary}</p></>}
      {record.confirmed && <p className="cl-feedback">Visit confirmed.</p>}
      <div className="cl-actions">
        {record.needsConfirmation && record.status === "Scheduled" && <button type="button" className="ad-primary" onClick={() => confirm("Confirm site visit?", "Confirm your availability for " + dateOf(record.date) + ".", { action: "confirmInspection" }, "Site visit confirmed.")}>Confirm visit</button>}
        {demoPolicy.inspectionDateChange(record) && <button type="button" className="ad-secondary" onClick={() => open("inspectionForm", record.id)}>Request date change</button>}
      </div>
    </>
  );
  if (kind === "quotes") {
    const project = data.projects.find((item) => item.quoteId === record.id);
    return (
      <>
        <p>{record.summary}</p>
        <Facts values={{ Reference: record.id, "Work request": nameOf(data.requests, record.requestId) + " · " + record.requestId, "Issued on": dateOf(record.date), "Valid until": dateOf(record.validUntil), Total: money(record.amount) }} />
        <h3>Scope of work</h3><ul className="cl-detail-list">{record.scope.map((item) => <li key={item}>{item}</li>)}</ul>
        {record.breakdown && <><h3>Price breakdown</h3><Facts values={Object.fromEntries(record.breakdown.map(([label, amount]) => [label, money(amount)]))} /></>}
        <h3>Related documents</h3><Attachment file={record.attachment} />
        {record.revisionNote && <p>Requested changes: {record.revisionNote}</p>}
        {record.status === "Accepted" && (project ? <OpenLink onClick={() => open("projects", project.id)}>View related project</OpenLink> :
          <p className="cl-feedback">Accepted. WASLA will review this quotation for project creation.</p>)}
        {demoPolicy.quoteDecision(record) && <div className="cl-actions">
          <button type="button" className="ad-primary" onClick={() => confirm("Accept this quotation?", "WASLA will review the accepted quotation for the next project creation stage.", { action: "quote", decision: "Accepted" }, "Quotation accepted.")}>Accept quotation</button>
          <button type="button" className="ad-secondary" onClick={() => confirm("Reject this quotation?", "The quotation will remain visible in your history.", { action: "quote", decision: "Rejected" }, "Quotation rejected.")}>Reject quotation</button>
          <button type="button" className="ad-secondary" onClick={() => open("quoteChanges", record.id)}>Request changes</button>
        </div>}
      </>
    );
  }
  if (kind === "payments") return (
    <>
      <Facts values={{ Payment: record.id, Project: nameOf(data.projects, record.projectId), Amount: money(record.amount), "Payment date": dateOf(record.date), "Transaction reference": record.reference }} />
      <h3>{record.status === "Verified" ? "Payment receipt" : "Payment proof"}</h3>
      <Attachment file={record.attachment} />
      <OpenLink onClick={() => open("projects", record.projectId)}>View related project</OpenLink>
    </>
  );
  return (
    <>
      <Facts values={{ Complaint: record.id, Submitted: dateOf(record.date) }} />
      <h3>Description</h3><p>{record.description}</p>
      <h3>Resolution</h3><p>{record.resolution ?? "Awaiting a response from WASLA."}</p>
    </>
  );
}

export default function ClientDetails({ overlay, data, account, apply, open, close }) {
  const [pending, setPending] = useState(null);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const { kind, id } = overlay;
  const formRecords = { requestForm: "requests", inspectionForm: "inspections", quoteChanges: "quotes" };
  const record = data[formRecords[kind] ?? kind]?.find((item) => item.id === id);

  if (forms[kind] && (!id || record)) return <RecordForm kind={kind} record={record} data={data} apply={apply} close={close} />;
  if (kind === "compare") {
    const choices = data.quotes.filter((quote) => quote.requestId === id);
    return (
      <Dialog title="Compare quotations" close={close} drawer>
        <div className="ad-detail-body">
          <p>Options for {nameOf(data.requests, id)} · {id}</p>
          <DataTable headers={["Quotation", "Scope", "Total", "Valid until", "Status"]} rows={choices.map((quote) => [
            <OpenLink onClick={() => open("quotes", quote.id)}>{quote.title}</OpenLink>, quote.scope.join(" · "), money(quote.amount), dateOf(quote.validUntil), <Badge>{quote.status}</Badge>,
          ])} empty="No quotes are available to compare." />
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog title={record?.title ?? record?.id ?? "Record unavailable"} close={close} drawer>
      <div className="ad-detail-body">
        {record ? <>
          {record.status && <Badge>{record.status}</Badge>}
          {feedback && <p className="cl-feedback" role="status">{feedback}</p>}
          {error && <p className="cl-error" role="alert">{error}</p>}
          <DetailContent kind={kind} record={record} data={data} account={account} open={open} apply={apply}
            confirm={(title, description, command, success) => setPending({ title, description, command, success })} />
        </> : <p>This record is unavailable in your demo workspace.</p>}
      </div>
      {pending && (
        <Confirmation title={pending.title} close={() => setPending(null)} submit={() => {
          try {
            apply({ ...pending.command, id });
            setFeedback(pending.success);
            setError("");
          } catch (problem) {
            setError(problem.message);
            setFeedback("");
          }
          setPending(null);
        }}>{pending.description}</Confirmation>
      )}
    </Dialog>
  );
}
