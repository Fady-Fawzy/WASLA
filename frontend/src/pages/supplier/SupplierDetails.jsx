// This file renders Supplier details drawers, multi-line offer submission and complaint forms.
import { useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import Conversation from "../../components/Conversation";
import { Badge, DataTable, DetailText, Dialog, DrawerSummary, Facts, Select } from "../../components/DashboardUI";
import { addDays } from "../../services/api/mappers";
import { FIELD_LIMITS } from "../../services/schema/waslaSchema";
import { formatDate, localIsoDate } from "../../utils/dateFormat";
import { money } from "../admin/operations";

const dateOf = (value) => formatDate(value);

function OfferForm({ openRequests, prefillCmrId, apply, close }) {
  const initialCmr = openRequests.find((r) => r.id === Number(prefillCmrId)) ?? openRequests[0];
  const [selectedCmrId, setSelectedCmrId] = useState(initialCmr?.id ?? "");
  const quantityInputs = useRef(new Map());
  const [validityDays, setValidityDays] = useState("10");
  const activeCmr = openRequests.find((r) => r.id === Number(selectedCmrId)) ?? openRequests[0];
  const [lines, setLines] = useState(() =>
    (activeCmr?.items ?? []).map((item) => ({
      materialCode: item.materialCode,
      qty: "",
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
        qty: "",
        unitPrice: String(item.targetUnitPrice ?? 0),
      })),
    );
    setError("");
  }

  async function submitOffer(command) {
    if (submitting) return;
    setSubmitting(true);
    try {
      await apply({ action: command.action, values: command.values }, "Supplier offer submitted.");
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
    const items = lines.filter(line => line.qty !== "").map((line) => ({
      materialCode: line.materialCode,
      qty: Number(line.qty),
      unitPrice: Number(line.unitPrice),
    }));
    if (!items.length) {
      setError("Enter an offered quantity for at least one material.");
      quantityInputs.current.get(lines[0]?.materialCode)?.focus();
      return;
    }
    const validUntil = addDays(localIsoDate(), Number(validityDays));
    if (!validUntil) { setError("Enter a validity period with a valid end date."); return; }
    setPending({
      validUntil,
      action: "submitOffer",
      values: {
        companyMaterialRequestId: activeCmr.id,
        validityDays: Number(validityDays),
        items,
      },
    });
  }

  return (
    <Dialog
      title={pending ? "Confirm supplier offer submission?" : "Submit supplier offer"}
      close={pending ? () => { if (!submitting) setPending(null); } : close}
    >
      <form className="ad-detail-body ws-portal-form" onSubmit={handleReview} hidden={Boolean(pending)}>
        <label>
          Company material request
          <Select
            label="Company material request"
            required
            value={selectedCmrId}
            onChange={(val) => changeCmr(val)}
            placeholder="No open company material requests"
            options={openRequests.map((r) => ({
              value: r.id,
              label: `${r.displayRef} · ${r.warehouseName} (Closes ${dateOf(r.closingDate)})`,
            }))}
          />
        </label>
        <label>
          Offer validity (days)
          <input name="validityDays" type="number" inputMode="numeric" min="0" step="1" required value={validityDays} onChange={(e) => setValidityDays(e.target.value)} />
        </label>
        <div className="sp-offer-lines">
          <small>Enter a quantity for each material you are offering. Leave other quantities empty.</small>
          {lines.map((line, idx) => {
            const cmrLine = activeCmr?.items.find((i) => i.materialCode === line.materialCode);
            const targetPrice = Number(cmrLine?.targetUnitPrice ?? 0);
            const hasPrice = String(line.unitPrice ?? "").trim() !== "";
            const enteredPrice = Number(line.unitPrice);
            const validPrice = hasPrice && Number.isFinite(enteredPrice) && enteredPrice >= 0;
            const enteredQty = Number(line.qty);
            const hasQty = String(line.qty ?? "").trim() !== "" && Number.isFinite(enteredQty) && enteredQty > 0;
            const variancePct =
              targetPrice > 0 && validPrice
                ? Math.round(((enteredPrice - targetPrice) / targetPrice) * 1000) / 10
                : null;
            const varianceTone =
              variancePct == null || variancePct === 0 ? "neutral" : variancePct < 0 ? "good" : "high";
            const lineTotal = hasQty && validPrice ? Number((enteredQty * enteredPrice).toFixed(2)) : null;
            return (
              <div key={line.materialCode} className="sp-offer-line">
                <div>
                  <strong>{cmrLine?.materialName ?? line.materialCode} ({line.materialCode})</strong>
                  <small>Target unit price: {money(targetPrice)} / {cmrLine?.unit || "unit"}</small>
                  {variancePct != null && (
                    <span className="sp-line-variance" data-tone={varianceTone}>
                      {variancePct === 0
                        ? "At target price"
                        : `${variancePct > 0 ? "+" : ""}${variancePct}% vs target`}
                      {lineTotal != null ? ` · Line total ${money(lineTotal)}` : ""}
                    </span>
                  )}
                </div>
                <div className="ws-portal-form-grid">
                  <label>
                    Offered qty ({cmrLine?.unit || "unit"})
                    <input
                      aria-label={`Offered quantity ${line.materialCode}`}
                      type="number"
                      inputMode="decimal"
                      min="0.001"
                      step="0.001"
                      ref={el => { if (el) quantityInputs.current.set(line.materialCode, el); else quantityInputs.current.delete(line.materialCode); }}
                      value={line.qty}
                      onChange={(e) => setLines((rows) => rows.map((r, i) => (i === idx ? { ...r, qty: e.target.value } : r)))}
                    />
                  </label>
                  <label>
                    Unit price (EGP)
                    <input
                      aria-label={`Unit price ${line.materialCode}`}
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      required={String(line.qty ?? "").trim() !== ""}
                      value={line.unitPrice}
                      onChange={(e) => setLines((rows) => rows.map((r, i) => (i === idx ? { ...r, unitPrice: e.target.value } : r)))}
                    />
                  </label>
                </div>
              </div>
            );
          })}
        </div>
        {(() => {
          const quotedLines = lines.filter((l) => {
            const q = Number(l.qty);
            const p = Number(l.unitPrice);
            return String(l.qty ?? "").trim() !== "" && Number.isFinite(q) && q > 0 &&
              String(l.unitPrice ?? "").trim() !== "" && Number.isFinite(p) && p >= 0;
          });
          const liveTotal = quotedLines.reduce((sum, l) => sum + Number((Number(l.qty) * Number(l.unitPrice)).toFixed(2)), 0);
          return (
            <div className="sp-offer-live-summary" aria-live="polite">
              <span>{quotedLines.length} of {lines.length} {lines.length === 1 ? "material" : "materials"} priced</span>
              <strong>{money(liveTotal)}</strong>
            </div>
          );
        })()}
        {error && <p className="cl-error" role="alert">{error}</p>}
        <button type="submit" className="ad-primary ws-portal-fit" disabled={submitting}>Review offer</button>
      </form>
      {pending && (
        <div className="ad-detail-body">
          <h3>{activeCmr.displayRef} · {activeCmr.warehouseName}</h3>
          <dl className="sp-review-lines">
            {activeCmr.items.map(material => {
              const offer = pending.values.items.find(line => line.materialCode === material.materialCode);
              return <div key={material.materialCode}><dt>{material.materialName ?? material.materialCode}</dt>
                <dd>{offer ? `${offer.qty} ${material.unit || "units"} × ${money(offer.unitPrice)} = ${money(offer.qty * offer.unitPrice)}` : "Not quoted"}</dd>
                <dd><button type="button" className="ad-link" disabled={submitting} onClick={() => {
                  setPending(null);
                  requestAnimationFrame(() => quantityInputs.current.get(material.materialCode)?.focus());
                }}>Edit {material.materialCode}</button></dd>
              </div>;
            })}
          </dl>
          <Facts values={{ "Offer total": money(pending.values.items.reduce((sum, line) => sum + line.qty * line.unitPrice, 0)),
            "Valid until if submitted today": dateOf(pending.validUntil) }} />
          <div className="ws-portal-actions-row">
            <button type="button" className="ad-secondary" disabled={submitting} onClick={() => setPending(null)}>Go back</button>
            <button type="button" className="ad-primary" onClick={() => submitOffer(pending)} disabled={submitting}>
              {submitting ? "Submitting…" : "Confirm"}
            </button>
          </div>
        </div>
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
              <Select
                name="recipientId"
                label="Administrator"
                required
                defaultValue={initialId || data.recipients[0]?.userId || ""}
                options={data.recipients.map((person) => ({
                  value: person.userId,
                  label: `${person.name} · ${person.title ?? person.role}`,
                }))}
              />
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

  const recordTitle = record?.displayRef ?? record?.payRef ?? record?.title ?? "Record unavailable";
  const summaryTitle = record
    ? kind === "requests"
      ? record.warehouseName
      : kind === "offers"
        ? `Offer for ${record.companyRequestRef}`
        : kind === "payments"
          ? `Payment for ${record.offerRef}`
          : kind === "complaints"
            ? record.subject
            : recordTitle
    : recordTitle;
  const recordMeta = record
    ? kind === "requests"
      ? `${record.displayRef} · Closes ${dateOf(record.closingDate)}`
      : kind === "offers"
        ? `${record.displayRef} · ${money(record.totalAmount)}`
        : kind === "payments"
          ? `${record.payRef} · ${money(record.amount)} · ${dateOf(record.date)}`
          : kind === "complaints"
            ? `${record.displayRef} · ${dateOf(record.sentDate)}`
            : record.displayRef
    : null;

  return (
    <Dialog drawer title={recordTitle} close={close}>
      <div className="ad-detail-body">
        {!record ? (
          <p className="ad-empty">This record is unavailable in your Supplier scope.</p>
        ) : (
          <>
            {kind !== "conversations" && (
              <DrawerSummary status={record.status} title={summaryTitle} meta={recordMeta} />
            )}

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
                    "Recorded by": record.recorderName,
                    "Verified by": record.status === "Pending" ? "Awaiting your verification" : "You",
                    "Verified on": record.verificationDate ? dateOf(record.verificationDate) : "Pending verification",
                    "Validation link": /^https?:\/\//i.test(String(record.validationLink ?? "")) ? (
                      <a
                        className="ws-external-link"
                        href={record.validationLink}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Open verification record
                        <ExternalLink size={13} aria-hidden="true" />
                      </a>
                    ) : (
                      record.validationLink ?? "Not attached"
                    ),
                  }}
                />
                <p className="sp-readonly-note">Payment verification and reference updates are managed by WASLA Finance Administration.</p>
              </>
            )}

            {kind === "complaints" && (
              <>
                <Facts values={{ Reference: record.displayRef, Subject: record.subject, Submitted: dateOf(record.sentDate), Status: record.status }} />
                <DetailText title="Complaint details">{record.body}</DetailText>
              </>
            )}

            {kind === "conversations" && <Conversation thread={record} apply={apply} />}
          </>
        )}
      </div>
    </Dialog>
  );
}
