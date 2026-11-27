// This file renders Supplier details drawers, multi-line offer submission and complaint forms.
import { useState } from "react";
import Conversation from "../../components/Conversation";
import { Badge, DataTable, Dialog, Facts } from "../../components/DashboardUI";
import { FIELD_LIMITS } from "../../services/schema/waslaSchema";
import { dateText, money } from "../admin/operations";

const dateOf = (value) => (value ? dateText(String(value).slice(0, 10)) : "—");

function OfferForm({ openRequests, prefillCmrId, apply, close }) {
  const initialCmr = openRequests.find((r) => r.id === Number(prefillCmrId)) ?? openRequests[0];
  const [selectedCmrId, setSelectedCmrId] = useState(initialCmr?.id ?? "");
  const [validityDays, setValidityDays] = useState("10");
  const activeCmr = openRequests.find((r) => r.id === Number(selectedCmrId)) ?? openRequests[0];
  const [lines, setLines] = useState(() =>
    (activeCmr?.items ?? []).map((item) => ({
      materialCode: item.materialCode,
      qty: "10",
      unitPrice: String(item.targetUnitPrice ?? 0),
    })),
  );
  const [pending, setPending] = useState(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function changeCmr(nextId) {
    const nextCmr = openRequests.find((r) => r.id === Number(nextId));
    setSelectedCmrId(nextId);
    setLines(
      (nextCmr?.items ?? []).map((item) => ({
        materialCode: item.materialCode,
        qty: "10",
        unitPrice: String(item.targetUnitPrice ?? 0),
      })),
    );
    setError("");
  }

  async function submitOffer(command) {
    if (submitting) return;
    setSubmitting(true);
    try {
      await apply(command, "Supplier offer submitted.");
      close();
    } catch (problem) {
      setPending(null);
      setError(problem?.message || "Unable to submit supplier offer.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleReview(event) {
    event.preventDefault();
    setError("");
    if (!activeCmr) {
      setError("Choose an open company material request.");
      return;
    }
    const items = lines.map((line) => ({
      materialCode: line.materialCode,
      qty: Number(line.qty),
      unitPrice: Number(line.unitPrice),
    }));
    setPending({
      action: "submitOffer",
      values: {
        companyMaterialRequestId: activeCmr.id,
        validityDays: Number(validityDays),
        items,
      },
    });
  }

  return (
    <Dialog title="Submit supplier offer" close={close}>
      <form className="ad-detail-body ws-portal-form" onSubmit={handleReview}>
        <label>
          Company material request
          <select value={selectedCmrId} required onChange={(e) => changeCmr(e.target.value)}>
            {openRequests.map((r) => (
              <option key={r.id} value={r.id}>{r.displayRef} · {r.warehouseName} (Closes {dateOf(r.closingDate)})</option>
            ))}
          </select>
        </label>
        <label>
          Offer validity (days)
          <input name="validityDays" type="number" min="0" step="1" required value={validityDays} onChange={(e) => setValidityDays(e.target.value)} />
        </label>
        <div style={{ display: "grid", gap: "10px" }}>
          <small>Supplied material lines</small>
          {lines.map((line, idx) => {
            const cmrLine = activeCmr?.items.find((i) => i.materialCode === line.materialCode);
            return (
              <div key={line.materialCode} className="sp-offer-line">
                <div>
                  <strong>{cmrLine?.materialName ?? line.materialCode} ({line.materialCode})</strong>
                  <small>Target unit price: {money(cmrLine?.targetUnitPrice ?? 0)} / {cmrLine?.unit || "unit"}</small>
                </div>
                <div className="ws-portal-form-grid">
                  <label>
                    Offered qty ({cmrLine?.unit || "unit"})
                    <input
                      aria-label={`Offered quantity ${line.materialCode}`}
                      type="number"
                      min="0.001"
                      step="0.001"
                      required
                      value={line.qty}
                      onChange={(e) => setLines((rows) => rows.map((r, i) => (i === idx ? { ...r, qty: e.target.value } : r)))}
                    />
                  </label>
                  <label>
                    Unit price (EGP)
                    <input
                      aria-label={`Unit price ${line.materialCode}`}
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={line.unitPrice}
                      onChange={(e) => setLines((rows) => rows.map((r, i) => (i === idx ? { ...r, unitPrice: e.target.value } : r)))}
                    />
                  </label>
                </div>
              </div>
            );
          })}
        </div>
        {error && <p className="cl-error" role="alert">{error}</p>}
        <button type="submit" className="ad-primary ws-portal-fit" disabled={submitting}>Review offer</button>
      </form>
      {pending && (
        <Dialog title="Confirm supplier offer submission?" close={() => setPending(null)}>
          <div className="ad-detail-body">
            <p>Submit this offer to WASLA Administration for {activeCmr?.displayRef}?</p>
            <div className="ws-portal-actions-row">
              <button type="button" className="ad-secondary" onClick={() => setPending(null)}>Go back</button>
              <button type="button" className="ad-primary" onClick={() => submitOffer(pending)} disabled={submitting}>
                {submitting ? "Submitting…" : "Confirm"}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </Dialog>
  );
}

function SimpleFormDialog({ kind, data, initialId, apply, close }) {
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    const fields = new FormData(event.currentTarget);
    const values = Object.fromEntries(fields);
    if (Object.values(values).some((v) => typeof v === "string" && !v.trim())) {
      setError("Complete all required fields before submitting.");
      return;
    }
    setSubmitting(true);
    try {
      await apply(
        { action: kind === "complaintForm" ? "complaint" : "message", values },
        kind === "complaintForm" ? "Complaint recorded." : "Message recorded.",
      );
      close();
    } catch (problem) {
      setError(problem?.message || "Unable to submit.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog title={kind === "complaintForm" ? "Submit supplier complaint" : "New message to WASLA Administration"} close={close}>
      <form className="ad-detail-body ws-portal-form" onSubmit={handleSubmit}>
        {kind === "newMessageForm" && (
          <>
            <label>
              Administrator
              <select name="recipientId" required defaultValue={initialId || data.recipients[0]?.userId || ""}>
                {data.recipients.map((person) => (
                  <option key={person.userId} value={person.userId}>{person.name} · {person.title ?? person.role}</option>
                ))}
              </select>
            </label>
            <label>Subject<input name="subject" required maxLength={FIELD_LIMITS.Msubject} /></label>
            <label>Message<textarea name="text" required rows={4} maxLength={2000} /></label>
          </>
        )}
        {kind === "complaintForm" && (
          <>
            <label>Subject<input name="subject" required maxLength={FIELD_LIMITS.COMsubject} /></label>
            <label>Complaint details<textarea name="body" required rows={4} maxLength={2000} /></label>
          </>
        )}
        {error && <p className="cl-error" role="alert">{error}</p>}
        <button type="submit" className="ad-primary ws-portal-fit" disabled={submitting}>
          {submitting ? "Sending…" : "Submit"}
        </button>
      </form>
    </Dialog>
  );
}

export default function SupplierDetails({ overlay, data, apply, open, close }) {
  const { kind, id } = overlay;
  const openRequests = data.companyRequests.filter((r) => r.canSubmitOffer);

  if (kind === "offerForm") {
    return <OfferForm openRequests={openRequests} prefillCmrId={id} apply={apply} close={close} />;
  }
  if (kind === "complaintForm" || kind === "newMessageForm") {
    return <SimpleFormDialog kind={kind} data={data} initialId={id} apply={apply} close={close} />;
  }

  const lookup = {
    requests: data.companyRequests,
    offers: data.offers,
    payments: data.payments,
    complaints: data.complaints,
    conversations: data.conversations,
  };
  const record = lookup[kind]?.find((item) => item.id === id || item.payRef === id);

  return (
    <Dialog drawer title={record?.displayRef ?? record?.payRef ?? record?.title ?? "Record unavailable"} close={close}>
      <div className="ad-detail-body">
        {!record ? (
          <p className="ad-empty">This record is unavailable in your Supplier scope.</p>
        ) : (
          <>
            {record.status && <Badge>{record.status}</Badge>}

            {kind === "requests" && (
              <>
                <Facts
                  values={{
                    Request: record.displayRef,
                    Warehouse: record.warehouseName,
                    Address: record.warehouseAddress,
                    Issued: dateOf(record.issueDate),
                    Closing: dateOf(record.closingDate),
                    "Requested by": record.adminName,
                  }}
                />
                <h3>Materials & Target unit pricing</h3>
                <DataTable
                  headers={["Material", "Code", "Unit", "Target unit price"]}
                  rowKeys={record.items.map((i) => i.materialCode)}
                  rows={record.items.map((i) => [i.materialName, i.materialCode, i.unit || "—", money(i.targetUnitPrice)])}
                />
                {record.canSubmitOffer && (
                  <button type="button" className="ad-primary ws-portal-fit" onClick={() => open("offerForm", record.id)}>
                    Submit supplier offer
                  </button>
                )}
              </>
            )}

            {kind === "offers" && (
              <>
                <Facts
                  values={{
                    Offer: record.displayRef,
                    Request: record.companyRequestRef,
                    Warehouse: record.warehouseName,
                    Submitted: dateOf(record.submissionDate),
                    "Validity (days)": record.validityDays,
                    "Valid until": dateOf(record.validUntilDate),
                    "Total amount": money(record.totalAmount),
                  }}
                />
                <h3>Offer lines</h3>
                <DataTable
                  headers={["Material", "Code", "Offered quantity", "Unit price", "Line total"]}
                  rowKeys={record.items.map((i) => i.materialCode)}
                  rows={record.items.map((i) => [
                    i.materialName,
                    i.materialCode,
                    `${i.qty} ${i.unit}`.trim(),
                    money(i.unitPrice),
                    money(i.lineTotal),
                  ])}
                />
              </>
            )}

            {kind === "payments" && (
              <>
                <Facts
                  values={{
                    "Payment ref.": record.payRef,
                    "Supplier offer": record.offerRef,
                    "Linked project": record.projectRef ?? "Not project-linked",
                    Amount: money(record.amount),
                    Date: dateOf(record.date),
                    Status: record.status,
                    "Verified by": record.verifierName,
                    "Verified on": record.verificationDate ? dateOf(record.verificationDate) : "Pending verification",
                    "Validation link": record.validationLink ?? "Not attached",
                  }}
                />
                <p className="sp-readonly-note">Payment verification and reference updates are managed by WASLA Finance Administration.</p>
              </>
            )}

            {kind === "complaints" && (
              <>
                <Facts values={{ Reference: record.displayRef, Subject: record.subject, Submitted: dateOf(record.sentDate), Status: record.status }} />
                <h3>Complaint details</h3>
                <p>{record.body}</p>
              </>
            )}

            {kind === "conversations" && <Conversation thread={record} apply={apply} />}
          </>
        )}
      </div>
    </Dialog>
  );
}
