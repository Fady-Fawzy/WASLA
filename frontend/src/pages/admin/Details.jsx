// This drawer shows a record and confirms changes before applying them.
import { useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, FileCheck2 } from "lucide-react";
import { clients, kinds, procurement, suppliers, tasks } from "./demoData";
import { actions, available, dateText, material, money, siteName, stockAt } from "./operations";
import { Badge, DataTable, Dialog, Facts, Progress } from "../../components/DashboardUI";
import { OfferComparison } from "./OverviewPanels";
import { procurementView } from "../../services/demoWorkspace";

function TransferJourney({ db, row }) {
  const unit = material(row.code).unit;
  const stages = ["Pending", "Approved", "Dispatched", "Received"];
  const source = stockAt(db, row.from, row.code);
  const destination = stockAt(db, row.to, row.code);
  const stage = stages.indexOf(row.status);
  const stepText = {
    Pending: "Approval reserves " + row.qty + " " + unit + " at the source.",
    Approved: "Dispatch releases the reservation and deducts " + row.qty + " " + unit + " from the source.",
    Dispatched:
      "Confirm receipt to add " + row.qty + " " + unit + " to the destination and fulfill the request.",
    Received: "The destination balance and material request include this delivery.",
    Rejected: "This transfer was declined.",
  };
  return (
    <section className="ad-journey" aria-label="Transfer movement">
      <div className="ad-journey-route">
        <div>
          <small>From</small>
          <strong>{siteName(db, row.from)}</strong>
          <span>
            {available(source)} {unit} available
          </span>
        </div>
        <ArrowRight size={18} aria-hidden="true" />
        <div>
          <small>To</small>
          <strong>{siteName(db, row.to)}</strong>
          <span>
            {available(destination)} {unit} available
          </span>
        </div>
      </div>
      <ol>
        {stages.map((s, i) => (
          <li key={s} data-complete={i <= stage} aria-current={i === stage ? "step" : undefined}>
            {s}
          </li>
        ))}
      </ol>
      <p>{stepText[row.status]}</p>
    </section>
  );
}
function Receipt({ row }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="ad-proof">
      <button className="ad-link" aria-expanded={visible} onClick={() => setVisible(!visible)}>
        <FileCheck2 size={16} /> {visible ? "Hide" : "View"} sample transfer receipt
      </button>
      {visible && (
        <svg
          viewBox="0 0 420 150"
          role="img"
          aria-label={"Sample payment receipt for " + row.fields["Transaction reference"]}
        >
          <rect width="420" height="150" rx="8" fill="#f4eee6" />
          <g fill="#0b2d4d" fontFamily="system-ui">
            <text x="22" y="34" fontSize="15">
              DEMONSTRATION RECEIPT
            </text>
            <text x="22" y="72" fontSize="26">
              {money(row.amount)}
            </text>
            <text x="22" y="103">
              {row.fields["Transaction reference"]}
            </text>
            <text x="22" y="128">
              {row.fields["Payment date"]} · {row.who}
            </text>
          </g>
        </svg>
      )}
    </div>
  );
}
function ProjectDetails({ db, p }) {
  const teamTasks = tasks.filter((t) => t.project === p.id);
  const client = clients.find((c) => c.name === p.client);
  return (
    <>
      <Badge>{p.status}</Badge>
      <h3>{p.name}</h3>
      <Progress value={p.completion} />
      <Facts
        values={{
          Location: p.location,
          Client: p.client,
          "Client contact": client?.email,
          "Main engineer": p.engineer,
          Team: [...new Set([p.engineer, ...teamTasks.flatMap((t) => [t.supervisor, t.worker])])].join(
            ", ",
          ),
          Start: dateText(p.start),
          Target: dateText(p.end),
          "Approved budget": money(p.budget),
          Quotation: p.quotation,
        }}
      />
      <h3>Tasks & deadlines</h3>
      <DataTable
        headers={["Task", "Supervisor", "Worker", "Due"]}
        rows={teamTasks.map((t) => [t.name, t.supervisor, t.worker, dateText(t.due)])}
      />
      <h3>Material allocation</h3>
      <DataTable
        headers={["Code", "Allocated", "Consumed"]}
        rows={db.stocks.filter((s) => s.site === p.id).map((s) => [s.code, s.allocated, s.consumed])}
      />
      <h3>Material requests</h3>
      <DataTable
        headers={["Ref.", "Code", "Required", "Fulfilled"]}
        rows={db.requests.filter((r) => r.project === p.id).map((r) => [r.id, r.code, r.qty, r.fulfilled])}
      />
      <h3>Payment history</h3>
      <DataTable
        headers={["Payment", "Date", "Amount", "Status"]}
        rows={db.records
          .filter((r) => r.kind === "payment" && r.project === p.id)
          .map((r) => [r.id, dateText(r.date), money(r.amount), r.status])}
      />
    </>
  );
}
export function Details({ selection, db, onClose, commit, notice, open }) {
  const [confirm, setConfirm] = useState(null),
    [error, setError] = useState(""),
    [offer, setOffer] = useState("");
  const { type, id, reviewIds } = selection;
  const position = reviewIds?.indexOf(id) ?? -1;
  let confirmationText = "Apply this decision to " + id + " in the local demo?";
  let title = id,
    body,
    availableActions = [];
  if (type === "record") {
    const r = db.records.find((r) => r.id === id);
    if (confirm === "Reject") confirmationText = "Mark “" + r.title + "” (" + id + ") as rejected?";
    else if (confirm === "Select offer") {
      const choice = db.supplierOffers.find((option) => option.id === offer);
      if (choice)
        confirmationText =
          "Select " +
          choice.supplier +
          " (" +
          choice.id +
          ") for " +
          money(choice.qty * choice.price) +
          " on " +
          procurement.id +
          "?";
    } else if (confirm === "Verify")
      confirmationText =
        "Mark " +
        money(r.amount) +
        " for " +
        siteName(db, r.project) +
        " as verified against transaction " +
        r.fields["Transaction reference"] +
        "?";
    else if (confirm && r.kind === "transfer") {
      const amount = r.qty + " " + material(r.code).unit + " of " + r.code;
      const source = siteName(db, r.from);
      const destination = siteName(db, r.to);
      confirmationText =
        {
          Approve: "Reserve " + amount + " at " + source + " for " + destination + "?",
          Dispatch: "Dispatch " + amount + " from " + source + " and deduct it from source stock?",
          "Confirm receipt":
            "Add " + amount + " to " + destination + " and fulfill this quantity on " + r.request + "?",
        }[confirm] ?? confirmationText;
    }
    title = kinds[r.kind][0] + " · " + id;
    const fields = { ...r.fields };
    if (r.project) fields.Project = siteName(db, r.project);
    if (r.amount) fields.Amount = money(r.amount);
    if (r.code)
      Object.assign(fields, {
        Material: material(r.code).name,
        "Material code": r.code,
        Quantity: r.qty + " " + material(r.code).unit,
      });
    if (r.kind === "transfer")
      Object.assign(fields, {
        "Material request": r.request,
      });
    for (const entry of r.history ?? []) fields[entry.action] = dateText(entry.date) + " · " + entry.by;
    if (r.reviewer) fields["Reviewed by"] = r.reviewer;
    if (r.offer) fields["Selected offer"] = r.offer;
    availableActions = actions(r);
    body = (
      <>
        <Badge>{r.status}</Badge>
        <h3>{r.title}</h3>
        {r.kind === "transfer" && <TransferJourney db={db} row={r} />}
        <Facts
          values={{
            "Requester / project": r.who,
            Submitted: dateText(r.date),
            Priority: r.priority,
            ...fields,
          }}
        />
        {r.kind === "payment" && <Receipt row={r} />}
        {r.kind === "offer" && (
          <>
            <h3>Compare supplier offers</h3>
            <p>Target {money(procurement.target)} / t</p>
            <OfferComparison
              request={db.companyRequests.find(request => request.reviewId === r.id)}
              offers={db.supplierOffers.filter(o => o.requestId === r.who)}
              selected={r.offer ?? offer}
              onSelect={availableActions.length ? setOffer : undefined}
            />
          </>
        )}
      </>
    );
  } else if (type === "project") {
    const p = db.projects.find((p) => p.id === id);
    title = p.id;
    body = <ProjectDetails db={db} p={p} />;
  } else if (type === "message") {
    const m = db.messages.find((m) => m.id === id);
    title = m.name;
    body = (
      <>
        <Facts values={{ From: m.from, To: m.to, Date: new Date(m.date).toLocaleString("en-GB"), Reference: m.id, Status: m.unread ? "Unread" : "Read" }} />
        <p>{m.body}</p>
      </>
    );
  } else if (type === "companyRequest" || type === "supplierOffer") {
    const offerRow = type === "supplierOffer" ? db.supplierOffers.find(o => o.id === id) : null;
    const request = db.companyRequests.find(r => r.id === (offerRow?.requestId ?? id));
    const review = db.records.find(r => r.id === request.reviewId);
    title = (offerRow ? "Supplier offer · " : "Company request · ") + id;
    body = <>
      <Badge>{offerRow ? procurementView(db).offers.find(o => o.id === offerRow.id).status : review.status}</Badge>
      <Facts values={{ Request: request.id, Material: material(request.code).name, Code: request.code,
        Quantity: (offerRow?.qty ?? request.qty) + " " + material(request.code).unit,
        "Target unit price": money(request.target), "Requested by": request.requestedBy, "Request date": dateText(request.date),
        ...(offerRow ? { Supplier: offerRow.supplier, "Unit price": money(offerRow.price), "Total price": money(offerRow.qty * offerRow.price),
          "Valid until": dateText(offerRow.valid), "Selected offer": review.offer ?? "None" } : {}) }} />
      <button className="ad-secondary" onClick={() => open("record", review.id)}>Review request offers</button>
    </>;
  } else if (type === "quotation") {
    const q = db.quotations.find((q) => q.id === id);
    title = "Quotation · " + id;
    body = (
      <>
        <h3>{q.name}</h3>
        <Facts
          values={{
            Client: q.client,
            Location: q.location,
            Status: q.status,
            "Approved budget": money(q.budget),
            "Linked project": q.project ?? "Awaiting creation",
          }}
        />
      </>
    );
    if (q.status === "Accepted" && !q.project) availableActions = ["Create project"];
  } else if (type === "client") {
    const c = clients.find((c) => c.name === id);
    body = (
      <>
        <Facts values={{ Type: c.type, Email: c.email }} />
        <h3>Work history</h3>
        <Facts
          values={{
            Requests:
              db.records
                .filter((r) => r.kind === "work" && r.who === id)
                .map((r) => r.id)
                .join(", ") || "None",
            Projects:
              db.projects
                .filter((p) => p.client === id)
                .map((p) => p.name)
                .join(", ") || "None",
            Quotations:
              [
                ...new Set([
                  ...db.projects.filter((p) => p.client === id).map((p) => p.quotation),
                  ...db.quotations.filter((q) => q.client === id).map((q) => q.id),
                ]),
              ].join(", ") || "None",
            Payments:
              db.records
                .filter((r) => r.kind === "payment" && r.who === id)
                .map((r) => r.id + " · " + money(r.amount))
                .join(", ") || "None",
          }}
        />
      </>
    );
  } else if (type === "supplier") {
    const s = suppliers.find((s) => s.name === id);
    body = (
      <Facts
        values={{
          Contact: s.contact,
          Email: s.email,
          Material: material(s.code).name,
          Code: s.code,
          Stock: s.stock + " t",
          "Unit price": money(s.price),
        }}
      />
    );
  } else if (type === "material") {
    const m = material(id);
    title = m.name;
    body = (
      <>
        <Facts values={{ Code: m.code, Unit: m.unit }} />
        <DataTable
          headers={["Location", "Available", "Reserved", "Surplus"]}
          rows={db.stocks
            .filter((s) => s.code === id)
            .map((s) => [siteName(db, s.site), available(s), s.reserved, s.surplus])}
        />
      </>
    );
  } else if (type === "staff") {
    const s = selection.person;
    body = (
      <Facts
        values={{
          Role: s.role,
          Specialty: s.specialty,
          Experience: s.years + " years",
          Availability: s.available ? "Available" : "Assigned",
          "Assigned projects":
            [
              ...new Set([
                ...db.projects.filter((p) => p.engineer === id).map((p) => p.id),
                ...tasks.filter((t) => t.supervisor === id || t.worker === id).map((t) => t.project),
              ]),
            ].join(", ") || "None",
          Inspection: s.inspection ?? "None",
        }}
      />
    );
  }
  function execute() {
    try {
      commit(id, confirm, offer);
      setConfirm(null);
      setError("");
    } catch (e) {
      setError(e.message);
      setConfirm(null);
    }
  }
  return (
    <Dialog drawer title={title} close={onClose}>
      {position >= 0 && (
        <nav className="ad-review-nav" aria-label="Filtered review queue">
          <span>
            Request <b>{position + 1}</b> of {reviewIds.length}
          </span>
          <button
            className="ad-pager"
            aria-label="Review previous request"
            disabled={position === 0}
            onClick={() => open("record", reviewIds[position - 1], reviewIds)}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            className="ad-pager"
            aria-label="Review next request"
            disabled={position === reviewIds.length - 1}
            onClick={() => open("record", reviewIds[position + 1], reviewIds)}
          >
            <ChevronRight size={18} />
          </button>
        </nav>
      )}
      <div className="ad-detail-body">
        {body}
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
      </div>
      {availableActions.length > 0 && (
        <footer className="ad-actions ad-drawer-actions">
          {availableActions.map((action) => (
            <button
              key={action}
              className={action === "Reject" ? "ad-secondary" : "ad-primary"}
              disabled={action === "Select offer" && !offer}
              onClick={() => setConfirm(action)}
            >
              {action}
            </button>
          ))}
        </footer>
      )}
      {confirm && (
        <Dialog title={confirm + "?"} close={() => setConfirm(null)}>
          <div className="ad-detail-body">
            <p>{confirmationText}</p>
            <div className="ad-actions">
              <button className="ad-secondary" onClick={() => setConfirm(null)}>
                Cancel
              </button>
              <button className="ad-primary" onClick={execute}>
                Confirm
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </Dialog>
  );
}
