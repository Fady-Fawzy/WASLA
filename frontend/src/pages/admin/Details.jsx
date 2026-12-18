// This drawer shows a schema-aligned admin record and confirms decisions before applying them.
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, ExternalLink, FileCheck2 } from "lucide-react";
import QuotationNextStep from "../../components/QuotationNextStep";
import { formatDateTime } from "../../utils/dateFormat";
import { day, kinds, procurement, tasks as defaultTasks } from "./demoData";
import {
  actions,
  available,
  canSeeRecord,
  dateText,
  material,
  money,
  requestMaterialLines,
  resolveDetailTarget,
  safeExternalUrl,
  siteName,
  stockAt,
  workerAvailabilityLabel,
} from "./operations";
import { AnimatedNumber, Badge, CellLines, DataTable, DetailText, Dialog, dismissDialog, DrawerSummary, DueDate, Facts, Progress, StepTransition } from "../../components/DashboardUI";
import { OfferComparison } from "./OverviewPanels";
import { offerKeyOf } from "../../services/schema/offerStatus";
import { procurementView } from "../../services/demoWorkspace";

function TransferJourney({ db, row }) {
  const unit = material(row.code)?.unit ?? "";
  // A transfer from the server (it carries `mtId`) is completed in one step; the older preview ones dispatch, then receive.
  const server = row.mtId != null;
  const stages = server ? ["Pending", "Approved", "Completed"] : ["Pending", "Approved", "Dispatched", "Received"];
  const source = stockAt(db, row.from, row.code);
  const destination = stockAt(db, row.to, row.code);
  const stage = stages.indexOf(row.status);
  // When the transfer moves on while you watch, the stretch it just covered is drawn in, stage by stage.
  const previousStage = useRef(stage);
  const [advanced, setAdvanced] = useState(null);
  useEffect(() => {
    const before = previousStage.current;
    previousStage.current = stage;
    if (stage > before) setAdvanced({ from: before + 1, to: stage });
  }, [stage]);
  const stepText = {
    Pending: "Approve this transfer after verifying " + available(source) + " " + unit + " is available at source.",
    Approved: server
      ? "Complete it once the material has moved: the stock is taken from the source and added to the destination."
      : "Dispatch deducts " + row.qty + " " + unit + " from the source balance.",
    Completed: "Stock movement recorded at both source and destination.",
    Dispatched: "Confirm receipt to credit " + row.qty + " " + unit + " to the destination balance.",
    Received: "Stock movement recorded at both source and destination.",
    Rejected: "This transfer was declined.",
  };
  return (
    <section className="ad-journey" aria-label="Transfer movement">
      <div className="ad-journey-route">
        <div>
          <small>From</small>
          <strong>{siteName(db, row.from)}</strong>
          <span>
            <AnimatedNumber value={available(source)} delta unit={unit} suffix={` ${unit} available`} />
          </span>
        </div>
        <ArrowRight size={18} aria-hidden="true" />
        <div>
          <small>To</small>
          <strong>{siteName(db, row.to)}</strong>
          <span>
            <AnimatedNumber value={available(destination)} delta unit={unit} suffix={` ${unit} available`} />
          </span>
        </div>
      </div>
      <ol>
        {stages.map((s, i) => (
          <li
            key={s}
            data-complete={i <= stage}
            aria-current={i === stage ? "step" : undefined}
            data-advanced={(advanced && i >= advanced.from && i <= advanced.to) || undefined}
            style={advanced ? { "--advance-delay": `${Math.max(0, i - advanced.from) * 220}ms` } : undefined}
          >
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
  const client = row.paymentKind === "client";
  return (
    <div className="ad-proof">
      <button type="button" className="wasla-link" aria-expanded={visible} onClick={() => setVisible(!visible)}>
        <FileCheck2 size={16} aria-hidden="true" /> {visible ? "Hide" : "View"} payment verification summary
      </button>
      {visible && (
        <section
          className="ad-payment-summary"
          aria-label={"Payment verification summary for " + (row.fields?.["Transaction reference"] ?? row.id)}
        >
          <h3>{client ? "Client payment record" : "Supplier payment record"}</h3>
          <strong>{money(row.amount)}</strong>
          <Facts
            textKeys={["Reference", "Supplier", "Client"]}
            values={{
              Reference: row.fields?.["Transaction reference"] ?? row.id,
              ...(client ? { Project: row.project ?? "—" } : { "Supplier offer": row.supplierOfferId }),
              "Payment date": dateText(row.fields?.["Payment date"] ?? row.date),
              [client ? "Client" : "Supplier"]: row.who,
            }}
          />
        </section>
      )}
    </div>
  );
}

function ProjectDetails({ db, p }) {
  const teamTasks = (db.tasks ?? defaultTasks).filter((t) => t.project === p.id);
  const client = (db.users ?? []).find((u) => u.role === "Client" && u.name === p.client);
  return (
    <>
      <Badge>{p.status}</Badge>
      <div className="ws-progress-pair">
        <small>Official completion</small>
        <Progress value={p.completion} />
      </div>
      <Facts
        values={{
          Location: p.location,
          Client: p.client,
          "Client email": client?.email ?? "—",
          "Main engineer": p.engineer,
          Team: [...new Set([p.engineer, ...teamTasks.flatMap((t) => [t.supervisor, t.worker].filter(Boolean))])].join(", "),
          "Start date": dateText(p.start),
          "Target date": dateText(p.end),
          "Approved budget": money(p.budget),
          Quotation: p.quotation,
        }}
      />
      <h3>Tasks & deadlines</h3>
      <DataTable
        headers={["Task", "Supervisor", "Worker", "Status", "Due"]}
        rows={teamTasks.map((t) => [t.name, t.supervisor, t.worker ?? "Unassigned", <Badge>{t.status}</Badge>, t.due ? <DueDate value={t.due} done={t.status === "Completed"} /> : "—"])}
        empty="No tasks recorded for this project."
      />
      <h3>Project stock</h3>
      <DataTable
        headers={["Material / Code", "Unit", "Allocated", "Consumed", "Remaining"]}
        rows={db.stocks.filter((s) => s.site === p.id).map((s) => [
          <>{material(s.code)?.name ?? s.code}<small>{s.code}</small></>,
          material(s.code)?.unit,
          s.allocated,
          s.consumed,
          available(s),
        ])}
        empty="No materials allocated to this project."
      />
      <h3>Project material requests</h3>
      <DataTable
        headers={["Ref.", "Priority", "Items", "Needed by", "Status"]}
        rows={db.requests
          .filter((r) => r.project === p.id)
          .map((r) => [
            r.id,
            <Badge>{r.priority ?? "Normal"}</Badge>,
            (r.items ?? [{ code: r.code, qty: r.qty }]).map((i) => `${i.code}: ${i.qty} ${material(i.code)?.unit ?? ""}`.trim()).join(", "),
            r.neededBy ? dateText(r.neededBy) : "—",
            <Badge>{r.status ?? "Pending"}</Badge>,
          ])}
        empty="No material requests recorded for this project."
      />
      <h3>Linked payments</h3>
      <DataTable
        headers={["Payment", "Kind", "Paid by / to", "Offer", "Amount", "Status"]}
        rows={db.records
          .filter((r) => r.kind === "payment" && r.project === p.id)
          .map((r) => [
            r.fields?.["Transaction reference"] ?? r.id,
            r.paymentKind === "client" ? "Client" : "Supplier",
            r.who,
            r.supplierOfferId ?? "—",
            money(r.amount),
            <Badge>{r.status}</Badge>,
          ])}
        empty="No payments linked to this project."
      />
    </>
  );
}

export function Details({ selection, db, profile = null, onClose, commit, notice, open, onCreateProject }) {
  const [confirm, setConfirm] = useState(null),
    [error, setError] = useState(""),
    [offer, setOffer] = useState("");
  useEffect(() => {
    setConfirm(null);
    setError("");
    setOffer("");
  }, [selection.type, selection.id]);
  const target = resolveDetailTarget(selection, db);
  if (!target.found) {
    return (
      <Dialog drawer title={target.title} close={onClose}>
        <div className="ad-detail-body">
          <p className="ad-empty">{target.message}</p>
        </div>
      </Dialog>
    );
  }
  const { type, id, reviewIds } = selection;
  const position = reviewIds?.indexOf(id) ?? -1;
  let confirmationText = "Apply this decision to " + id + "?";
  let title = id,
    body,
    availableActions = [],
    rejectsOneOffer = false;
  if (type === "record") {
    const r = target.item;
    const req = r.kind === "offer" ? db.companyRequests.find((request) => request.reviewId === r.id) : null;
    // `offer` is a whole offer (all its material lines), picked once for the whole request.
    const choiceLines = r.kind === "offer" ? db.supplierOffers.filter((option) => option.requestId === r.who && offerKeyOf(option) === offer) : [];
    const choice = choiceLines[0] ?? null;
    const choiceTotal = choiceLines.reduce((sum, line) => sum + line.qty * line.price, 0);
    if (confirm === "Reject" && choice) confirmationText = "Reject " + choice.supplier + "'s offer " + offer + "?";
    else if (confirm === "Reject") confirmationText = "Mark “" + r.title + "” (" + id + ") as rejected / inactive?";
    else if (confirm === "Activate") confirmationText = "Activate " + r.who + " so this account can sign in and access WASLA?";
    else if (confirm === "Select offer") {
      if (choice)
        confirmationText =
          "Accept " +
          choice.supplier +
          "'s offer " +
          offer +
          " (" +
          choiceLines.length +
          (choiceLines.length === 1 ? " material, " : " materials, ") +
          money(choiceTotal) +
          ") for " +
          (req?.id ?? procurement.id) +
          "? Every other open offer on this request will be rejected.";
    } else if (confirm === "Verify")
      confirmationText =
        "Mark " +
        (r.paymentKind === "client" ? "client" : "supplier") +
        " payment " +
        money(r.amount) +
        (r.paymentKind === "client" ? " from " : " to ") +
        r.who +
        " as verified against reference " +
        (r.fields?.["Transaction reference"] ?? id) +
        "?";
    else if (confirm && r.kind === "transfer") {
      const amount = r.qty + " " + (material(r.code)?.unit ?? "") + " of " + r.code;
      const source = siteName(db, r.from);
      const destination = siteName(db, r.to);
      confirmationText =
        {
          Approve: "Approve transfer of " + amount + " from " + source + " to " + destination + "?",
          Dispatch: "Dispatch " + amount + " and deduct it from " + source + "?",
          "Confirm receipt": "Confirm receipt and add " + amount + " to " + destination + "?",
          "Complete transfer": "Complete the transfer: take " + amount + " from " + source + " and add it to " + destination + "?",
        }[confirm] ?? confirmationText;
    }
    // An offer review compares every offer on one company request, so it is named after that request:
    // its own review id (OFR-…) is internal and matches no offer the supplier sees.
    title = r.kind === "offer" && r.fields?.Request
      ? "Offer review · " + r.fields.Request
      : (kinds[r.kind]?.[0] ?? "Record") + " · " + id;
    const fields = { ...r.fields };
    if (fields["Payment date"]) fields["Payment date"] = dateText(fields["Payment date"]);
    if (fields["Closing date"]) fields["Closing date"] = dateText(fields["Closing date"]);
    const linkUrl = safeExternalUrl(fields["Validation link"]);
    if (linkUrl) {
      fields["Validation link"] = (
        <a className="ws-external-link" href={linkUrl} target="_blank" rel="noopener noreferrer">
          Open verification record
          <ExternalLink size={13} aria-hidden="true" />
        </a>
      );
    }
    if (r.project) fields.Project = siteName(db, r.project);
    if (r.amount) fields.Amount = money(r.amount);
    if (r.code && !(r.kind === "transfer" && r.items?.length > 1)) {
      const mat = material(r.code);
      Object.assign(fields, {
        Material: mat?.name ?? r.code,
        "Material code": r.code,
        Quantity: r.qty + " " + (mat?.unit ?? ""),
      });
    }
    if (r.transferType) fields["Transfer type"] = r.transferType;
    if (r.kind === "transfer" && r.items?.length > 1) {
      fields.Materials = r.items.map((i) => `${material(i.code)?.name ?? i.code} (${i.code}): ${i.qty} ${material(i.code)?.unit ?? ""}`.trim()).join("; ");
    }
    for (const entry of r.history ?? []) fields[entry.action] = dateText(entry.date) + " · " + entry.by;
    if (r.reviewer) fields["Reviewed by"] = r.reviewer;
    if (r.kind === "payment" && r.status !== "Pending") fields["Verification date"] = dateText(r.verificationDate);
    if (r.offer) fields["Selected offer"] = r.offer;
    // A payment decision is offered only to the admin types that decide that kind of payment
    // (client payments: General and Super Admin); the server enforces the same.
    availableActions = profile && !canSeeRecord(profile, r) ? [] : actions(r);
    // Server offers (they carry `offerRef`) are rejected one at a time, so Reject needs a chosen offer.
    rejectsOneOffer = r.kind === "offer" && db.supplierOffers.some((o) => o.requestId === r.who && o.offerRef);
    body = (
      <>
        <DrawerSummary
          status={r.status}
          extraBadges={r.priority === "High" && <Badge>{r.priority}</Badge>}
          title={r.title}
          meta={r.kind === "complaint" && r.mine ? `Sent to the Super Admin · ${dateText(r.date)}` : `${r.who} · ${dateText(r.date)}`}
        />
        {r.kind === "transfer" && <TransferJourney db={db} row={r} />}
        <Facts
          textKeys={["Details", "Description", "Summary", "Notes"]}
          values={
            r.kind === "complaint"
              ? // Complaints have no priority, and the contact is the sender: show who it is from, or,
                // to the sender, where it went.
                {
                  ...(r.mine ? { "Sent to": "Super Admin" } : { "Sent by": r.who }),
                  Submitted: dateText(r.date),
                  Status: r.status,
                  Details: fields.Details,
                  ...Object.fromEntries(Object.entries(fields).filter(([key]) => !["Contact", "Details"].includes(key))),
                }
              : {
                  "Entity / Requester": r.who,
                  Submitted: dateText(r.date),
                  Priority: r.priority === "High" ? <Badge>{r.priority}</Badge> : r.priority,
                  ...fields,
                }
          }
        />
        {r.kind === "complaint" && r.mine && (
          <p className="wasla-note">
            {r.status === "Resolved"
              ? "The Super Admin has marked this complaint resolved."
              : "The Super Admin will review this complaint and mark it resolved."}
          </p>
        )}
        {r.kind === "payment" && r.decider === "supplier" && r.status === "Pending" && (
          <p className="wasla-note">Waiting for {r.who} to verify that this payment arrived.</p>
        )}
        {r.kind === "payment" && <Receipt row={r} />}
        {r.kind === "offer" && (
          <>
            <h3>Compare supplier offers</h3>
            <p className="wasla-note">
              Choose one offer for the whole request. Accepting it accepts all of its materials and rejects the other offers.
            </p>
            <OfferComparison
              request={req ?? procurement}
              offers={db.supplierOffers.filter((o) => o.requestId === r.who)}
              selected={r.offer ?? offer}
              onSelect={availableActions.length ? setOffer : undefined}
            />
          </>
        )}
      </>
    );
  } else if (type === "project") {
    const p = target.item;
    title = `${p.id} · ${p.name}`;
    body = <ProjectDetails db={db} p={p} />;
  } else if (type === "message") {
    const m = target.item;
    title = m.subject ?? m.name;
    body = (
      <>
        <Facts values={{ From: m.from, To: m.to, Subject: m.subject ?? m.name, Date: formatDateTime(m.date), Reference: m.id }} />
        <DetailText title="Message">{m.body}</DetailText>
      </>
    );
  } else if (type === "companyRequest" || type === "supplierOffer") {
    const { offer: offerRow, request, review } = target;
    // One offer can price several materials, stored as one row per material under the same reference:
    // show every line of it, each with its own material, not only the row that was clicked.
    const offerLines = offerRow
      ? db.supplierOffers.filter((o) =>
          o.requestId === offerRow.requestId && (offerRow.offerRef ? o.offerRef === offerRow.offerRef : o.id === offerRow.id),
        )
      : [];
    const lineCode = (row) => row?.code ?? request.code;
    const lineTarget = (code) => request.items?.find((item) => item.code === code)?.target ?? request.target;
    const mat = material(lineCode(offerRow));
    const unit = mat?.unit ?? "";
    const multiLine = offerLines.length > 1;
    const offerTotal = offerLines.reduce((sum, o) => sum + Number(o.qty ?? 0) * Number(o.price ?? 0), 0);
    const offerStatus = offerRow
      ? procurementView(db).offers.find((o) => o.id === offerRow.id)?.status ?? "Submitted"
      : review?.status ?? request.status ?? "Open";
    title = (offerRow ? "Supplier offer · " : "Company request · ") + id;
    body = (
      <>
        <Badge>{offerStatus}</Badge>
        <Facts
          values={{
            Request: request.id,
            Warehouse: request.warehouse ?? "Central warehouse",
            // An offer is for one material; a request can list several.
            ...(offerRow && !multiLine
              ? {
                  Material: mat?.name ?? lineCode(offerRow),
                  Code: lineCode(offerRow),
                  "Target unit price": money(lineTarget(lineCode(offerRow))) + (unit ? ` / ${unit}` : ""),
                }
              : !offerRow
                ? { Materials: <CellLines lines={requestMaterialLines(db, request)} /> }
                : {}),
            "Requested by": request.requestedBy,
            Issued: dateText(request.date),
            Closing: request.closingDate ? dateText(request.closingDate) : "Open",
            ...(offerRow && multiLine
              ? {
                  Supplier: offerRow.supplier,
                  "Offered materials": (
                    <CellLines
                      lines={offerLines.map((o) => {
                        const m = material(lineCode(o));
                        const u = m?.unit ?? "";
                        return [
                          `${m?.name ?? lineCode(o)} · ${o.qty}${u ? ` ${u}` : ""}`,
                          `${money(o.price)}${u ? ` / ${u}` : ""} (target ${money(lineTarget(lineCode(o)))}) = ${money(Number(o.qty ?? 0) * Number(o.price ?? 0))}`,
                        ];
                      })}
                    />
                  ),
                  "Total price": money(offerTotal),
                  "Valid until": dateText(offerRow.valid),
                  "Selected offer": review?.offer ?? "None",
                }
              : offerRow
              ? {
                  Supplier: offerRow.supplier,
                  "Offered quantity": offerRow.qty + " " + unit,
                  "Unit price": money(offerRow.price),
                  "Total price": money(offerRow.qty * offerRow.price),
                  "Valid until": dateText(offerRow.valid),
                  "Selected offer": review?.offer ?? "None",
                }
              : {}),
          }}
        />
        {review && <button type="button" className="ad-secondary" onClick={() => open("record", review.id)}>Review request offers</button>}
      </>
    );
  } else if (type === "quotation") {
    const q = target.item;
    title = "Quotation · " + id;
    body = (
      <>
        <h3>{q.name}</h3>
        <QuotationNextStep status={q.status} project={q.project} expired={q.end && q.end < day()}
          superseded={q.requestId && db.quotations.some(other => other.id !== q.id && other.requestId === q.requestId && other.status === "Accepted")} />
        <Facts
          textKeys={["Summary"]}
          values={{
            Client: q.client,
            Location: q.location,
            Status: q.status,
            "Proposed total": money(q.budget),
            "Valid until": dateText(q.end),
            Summary: q.summary ?? "—",
            "Linked project": q.project ?? (q.status === "Accepted" ? "Awaiting creation" : "—"),
          }}
        />
      </>
    );
    if (q.status === "Accepted" && !q.project) availableActions = ["Create project"];
  } else if (type === "client") {
    const c = target.item;
    body = (
      <>
        <Facts values={{ Address: c.address, Email: c.email, Phone: c.phone ?? "—", Status: c.accStatus ?? "Active" }} />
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
          }}
        />
      </>
    );
  } else if (type === "supplier") {
    const s = target.item;
    const offerList = db.supplierOffers.filter((o) => o.supplier === s.name).map((o) => o.id).join(", ") || "None";
    body = (
      <Facts
        values={{
          "Tax registration": s.taxRegNo,
          Rating: s.rating != null ? `${s.rating} / 5` : "Unrated",
          Address: s.address,
          Email: s.email,
          Phone: s.phone ?? "—",
          Status: s.accStatus ?? "Active",
          "Submitted offers": offerList,
        }}
      />
    );
  } else if (type === "material") {
    const m = target.item;
    title = m.name;
    body = (
      <>
        <Facts values={{ Code: m.code, Unit: m.unit }} />
        <DataTable
          headers={["Location", "Allocated", "Consumed", "Available / Remaining"]}
          rows={db.stocks
            .filter((s) => s.code === id)
            .map((s) => [siteName(db, s.site), s.allocated ?? "—", s.consumed ?? "—", available(s)])}
        />
      </>
    );
  } else if (type === "staff") {
    const s = target.item;
    const taskList = db.tasks ?? defaultTasks;
    if (s.role === "Engineer") {
      body = (
        <Facts
          values={{
            Role: s.role,
            Specialization: s.specialty,
            Experience: `${s.years ?? 0} years`,
            Email: s.email ?? "—",
            Phone: s.phone ?? "—",
            "Assigned projects (Main)": db.projects.filter((p) => p.engineer === id).map((p) => p.id).join(", ") || "None",
            "Supervised tasks": taskList.filter((t) => t.supervisor === id).map((t) => `${t.id} · ${t.name}`).join(", ") || "None",
            "Account status": s.accStatus ?? "Active",
          }}
        />
      );
    } else if (s.role === "Worker") {
      const assignedTask = taskList.find((t) => t.worker === s.name);
      body = (
        <Facts
          values={{
            Role: s.role,
            Skills: s.specialty ?? "—",
            Availability: workerAvailabilityLabel(s),
            "Single assigned task": assignedTask ? `${assignedTask.id} · ${assignedTask.name}` : "None",
            "Assignment date": s.assignmentDate ? dateText(s.assignmentDate) : "—",
            Email: s.email ?? "—",
            "Account status": s.accStatus ?? "Active",
          }}
        />
      );
    } else {
      body = (
        <Facts
          values={{
            Role: s.role,
            Title: s.title ?? "—",
            Email: s.email ?? "—",
            "Account status": s.accStatus ?? "Active",
          }}
        />
      );
    }
  }

  async function execute() {
    try {
      await commit(id, confirm, offer);
      setConfirm(null);
      setError("");
    } catch (e) {
      setError(e.message);
      setConfirm(null);
    }
  }

  return (
    <>
      <Dialog drawer title={title} close={onClose}>
        {position >= 0 && (
          <nav className="ad-review-nav" aria-label="Filtered review queue">
            <span>
              Request <b>{position + 1}</b> of {reviewIds.length}
            </span>
            <button
              type="button"
              className="ad-pager"
              aria-label="Review previous request"
              disabled={position === 0}
              onClick={() => open("record", reviewIds[position - 1], reviewIds)}
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="ad-pager"
              aria-label="Review next request"
              disabled={position === reviewIds.length - 1}
              onClick={() => open("record", reviewIds[position + 1], reviewIds)}
            >
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </nav>
        )}
        <StepTransition stepKey={type + ":" + id} index={position} className="ad-detail-body">
          {body}
          {notice && <p role="status">{notice}</p>}
          {error && <p role="alert" className="ad-alert">{error}</p>}
        </StepTransition>
        {availableActions.length > 0 && (
          <footer className="ad-actions ad-drawer-actions">
            {availableActions.map((action) => (
              <button
                key={action}
                type="button"
                className={action === "Reject" ? "ad-secondary" : "wasla-primary"}
                disabled={!offer && (action === "Select offer" || (action === "Reject" && rejectsOneOffer))}
                onClick={() => (action === "Create project" && onCreateProject ? onCreateProject(target.item) : setConfirm(action))}
              >
                {action}
              </button>
            ))}
          </footer>
        )}
      </Dialog>
      {confirm && (
        <Dialog compact title={confirm + "?"} close={() => setConfirm(null)}>
          <div className="ad-detail-body">
            <p>{confirmationText}</p>
            <div className="ad-actions">
              <button type="button" className="ad-secondary" onClick={(event) => dismissDialog(event, () => setConfirm(null))}>
                Cancel
              </button>
              <button type="button" className={/^(Reject|Deactivate|Cancel|Delete)/.test(confirm) ? "ad-danger" : "wasla-primary"} onClick={execute}>
                {confirm}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
