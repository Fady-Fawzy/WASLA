// This file renders Supplier details drawers, multi-line offer submission/editing, purchase-order steps and complaint forms.
import { useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import Conversation from "../../components/Conversation";
import { Badge, DataTable, DetailText, Dialog, DrawerSummary, Facts, OpenLink, Select, dismissDialog, reportBlankFields, useReviewStepFocus } from "../../components/DashboardUI";
import { addDays } from "../../services/api/mappers";
import { AWARDED_OFFER_STATUSES } from "../../services/schema/offerStatus";
import { FIELD_LIMITS } from "../../services/schema/waslaSchema";
import { formatDate, localIsoDate, toIsoDatePart } from "../../utils/dateFormat";
import { money } from "../admin/operations";
import { offerLineDefaults } from "./supplierState";

const dateOf = (value) => formatDate(value);

/** The status path of a purchase order, with the current step marked. */
const ORDER_PATH = AWARDED_OFFER_STATUSES;

/**
 * Submits a new offer on an open request, or (with `editing`) changes the supplier's own Submitted
 * offer: the request is fixed, and the validity, quantities and prices start from what was sent.
 */
function OfferForm({ requests, prefillCmrId, editing, apply, close, catalog = [] }) {
  const initialCmr = requests.find((r) => r.id === Number(prefillCmrId)) ?? requests[0];
  const [selectedCmrId, setSelectedCmrId] = useState(initialCmr?.id ?? "");
  const quantityInputs = useRef(new Map());
  const [validityDays, setValidityDays] = useState(editing ? String(editing.validityDays) : "10");
  const activeCmr = requests.find((r) => r.id === Number(selectedCmrId)) ?? requests[0];
  const blankLines = (cmr) => (cmr?.items ?? []).map((item) => offerLineDefaults(item, catalog, editing));
  const [lines, setLines] = useState(() => blankLines(activeCmr));
  const [pending, setPending] = useState(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function changeCmr(nextId) {
    setSelectedCmrId(nextId);
    setLines(blankLines(requests.find((r) => r.id === Number(nextId))));
    setError("");
  }

  async function submitOffer(command) {
    if (submitting) return;
    setSubmitting(true);
    try {
      await apply(command.request, editing ? "Offer updated." : "Supplier offer submitted.");
      close();
    } catch (problem) {
      setPending(null);
      setError(problem?.message || (editing ? "Unable to update this offer." : "Unable to submit supplier offer."));
    } finally {
      setSubmitting(false);
    }
  }

  const formRef = useRef(null);
  const reviewRef = useRef(null);
  useReviewStepFocus(Boolean(pending), formRef, reviewRef);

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
    const base = editing ? toIsoDatePart(editing.submissionDate) : localIsoDate();
    const validUntil = addDays(base, Number(validityDays));
    if (!validUntil) { setError("Enter a validity period with a valid end date."); return; }
    const values = { validityDays: Number(validityDays), items };
    setPending({
      validUntil,
      values,
      request: editing
        ? { action: "updateOffer", id: editing.id, values }
        : { action: "submitOffer", values: { companyMaterialRequestId: activeCmr.id, ...values } },
    });
  }

  return (
    <Dialog
      title={pending ? (editing ? "Save these changes?" : "Send this offer?") : editing ? `Edit offer ${editing.displayRef}` : "Submit offer"}
      close={pending ? () => { if (!submitting) setPending(null); } : close}
    >
      <form ref={formRef} className="ad-detail-body ws-portal-form" onSubmit={handleReview} hidden={Boolean(pending)}>
        <label>
          Company material request
          <Select
            label="Company material request"
            required
            disabled={Boolean(editing)}
            value={selectedCmrId}
            onChange={(val) => changeCmr(val)}
            placeholder="No open company material requests"
            options={requests.map((r) => ({
              value: r.id,
              label: `${r.displayRef} · ${r.warehouseName} (Closes ${dateOf(r.closingDate)})`,
            }))}
          />
        </label>
        <label>
          Offer validity (days)
          <input name="validityDays" type="number" inputMode="numeric" min="0" max="365" step="1" required value={validityDays} onChange={(e) => setValidityDays(e.target.value)} />
        </label>
        <div className="sp-offer-lines">
          <small>Enter a quantity for each material you are offering. Leave other quantities empty.</small>
          {lines.map((line, idx) => {
            const cmrLine = activeCmr?.items.find((i) => i.materialCode === line.materialCode);
            const saved = catalog.find((i) => i.materialCode === line.materialCode);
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
                  {saved && <small>My catalog · {money(saved.unitPrice)} / {cmrLine?.unit || "unit"} · {saved.deliveryDays === 0 ? "Same day" : `${saved.deliveryDays} day${saved.deliveryDays === 1 ? "" : "s"} to deliver`}</small>}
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
        <div className="ws-portal-actions-row">
          <button type="button" className="ad-secondary" disabled={submitting} onClick={(event) => dismissDialog(event, close)}>Cancel</button>
          <button type="submit" className="wasla-primary" disabled={submitting}>{editing ? "Review changes" : "Review offer"}</button>
        </div>
      </form>
      {pending && (
        <div className="ad-detail-body">
          <h3 ref={reviewRef} tabIndex={-1} className="ws-review-intro">{activeCmr.displayRef} · {activeCmr.warehouseName}</h3>
          <dl className="sp-review-lines">
            {activeCmr.items.map(material => {
              const offer = pending.values.items.find(line => line.materialCode === material.materialCode);
              return <div key={material.materialCode}><dt>{material.materialName ?? material.materialCode}</dt>
                <dd>{offer ? `${offer.qty} ${material.unit || "units"} × ${money(offer.unitPrice)} = ${money(offer.qty * offer.unitPrice)}` : "Not quoted"}</dd>
                <dd><button type="button" className="wasla-link" disabled={submitting} onClick={() => {
                  setPending(null);
                  requestAnimationFrame(() => quantityInputs.current.get(material.materialCode)?.focus());
                }}>Edit {material.materialCode}</button></dd>
              </div>;
            })}
          </dl>
          <Facts values={{ "Offer total": money(pending.values.items.reduce((sum, line) => sum + line.qty * line.unitPrice, 0)),
            [editing ? "Valid until" : "Valid until if submitted today"]: dateOf(pending.validUntil) }} />
          <div className="ws-portal-actions-row">
            <button type="button" className="ad-secondary" disabled={submitting} onClick={() => setPending(null)}>Go back</button>
            <button type="button" className="wasla-primary" onClick={() => submitOffer(pending)} disabled={submitting}>
              {submitting ? "Saving…" : editing ? "Save changes" : "Confirm"}
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

/** A small confirmation before something that cannot be undone. */
function Confirmation({ title, close, submit, busy = false, confirmLabel = "Confirm", danger = false, error = "", children }) {
  return (
    <Dialog compact title={title} close={close}>
      <div className="ad-detail-body">
        {children}
        {error && <p className="cl-error" role="alert">{error}</p>}
        <div className="ws-portal-actions-row">
          <button type="button" className="ad-secondary" disabled={busy} onClick={(event) => dismissDialog(event, close)}>Go back</button>
          <button type="button" className={danger ? "ad-danger" : "wasla-primary"} disabled={busy} onClick={submit}>{busy ? "Saving…" : confirmLabel}</button>
        </div>
      </div>
    </Dialog>
  );
}

/** Withdraws the supplier's own Submitted offer, after asking. */
function WithdrawOfferDialog({ offer, apply, close }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function withdraw() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await apply({ action: "withdrawOffer", id: offer.id }, `Offer ${offer.displayRef} withdrawn.`);
      close();
    } catch (problem) {
      setError(problem?.message || "Unable to withdraw this offer.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Confirmation title={`Withdraw ${offer.displayRef}?`} close={() => { if (!busy) close(); }} submit={withdraw} busy={busy} confirmLabel="Withdraw offer" danger error={error}>
      <p>
        WASLA will no longer consider this offer for {offer.companyRequestRef}. It stays in your history as Withdrawn, and you can send a new offer while the request is open.
      </p>
    </Confirmation>
  );
}

/** Moves a purchase order one step on (accept, ship, deliver) with optional delivery notes for WASLA. */
function OrderStepDialog({ order, apply, close }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const step = order.nextStep;

  async function submit(event) {
    event.preventDefault();
    if (busy || !step) return;
    setBusy(true);
    setError("");
    const notes = String(new FormData(event.currentTarget).get("deliveryNotes") ?? "").trim();
    try {
      await apply(
        { action: "updateOrderStatus", id: order.id, values: { status: step.status, deliveryNotes: notes } },
        `Order ${order.displayRef} is now ${step.status}.`,
      );
      close();
    } catch (problem) {
      setError(problem?.message || "Unable to update this order.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title={step ? `${step.label}: ${order.displayRef}` : order.displayRef} close={close}>
      {step ? (
        <form className="ad-detail-body ws-portal-form" onSubmit={submit}>
          <Facts values={{ Order: order.displayRef, Request: order.companyRequestRef, "Delivery warehouse": order.warehouseName, "Order total": money(order.totalAmount), "Now": order.status, "After this": step.status }} />
          <label>
            Delivery notes (optional)
            <textarea
              name="deliveryNotes"
              rows={4}
              maxLength={2000}
              placeholder={step.status === "Shipped" ? "Expected delivery date, carrier, tracking number" : step.status === "Delivered" ? "Who received the delivery, anything to flag" : "Anything WASLA should know about this order"}
            />
          </label>
          <p className="sp-readonly-note">WASLA Administration is told about this change and sees your notes in its messages.</p>
          {error && <p className="cl-error" role="alert">{error}</p>}
          <div className="ws-portal-actions-row">
            <button type="button" className="ad-secondary" disabled={busy} onClick={(event) => dismissDialog(event, close)}>Cancel</button>
            <button type="submit" className="wasla-primary" disabled={busy}>{busy ? "Saving…" : step.label}</button>
          </div>
        </form>
      ) : (
        <div className="ad-detail-body"><p className="ad-empty">There is nothing left to do on this order.</p></div>
      )}
    </Dialog>
  );
}

function SimpleFormDialog({ kind, data, initialId, apply, close }) {
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const orders = data.offers.filter((offer) => offer.isOrder);
  const prefilled = kind === "complaintForm" ? orders.find((order) => order.id === Number(initialId)) : null;
  const [orderId, setOrderId] = useState(prefilled ? String(prefilled.id) : "");
  const [subject, setSubject] = useState(prefilled ? `About order ${prefilled.displayRef}: ` : "");

  // Choosing an order starts the subject with it; a subject the supplier has already changed is left alone.
  function chooseOrder(value) {
    const next = orders.find((order) => order.id === Number(value));
    const previous = orders.find((order) => order.id === Number(orderId));
    const started = (order) => `About order ${order.displayRef}: `;
    setOrderId(String(value ?? ""));
    if (!subject.trim() || (previous && subject === started(previous))) setSubject(next ? started(next) : "");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    const blank = reportBlankFields(event.currentTarget, { optional: ["orderId"] });
    if (blank) {
      setError(blank);
      return;
    }
    const values = Object.fromEntries(new FormData(event.currentTarget));
    delete values.orderId;
    // Complaints have no order field, so the chosen order travels in the text the Super Admin reads.
    // The subject names it when the supplier keeps the suggested start; otherwise the details do.
    const order = kind === "complaintForm" ? orders.find((item) => item.id === Number(orderId)) : null;
    if (order && !`${values.subject} ${values.body}`.includes(order.displayRef)) {
      values.body = `About order ${order.displayRef} (${order.companyRequestRef}).\n\n${values.body}`.slice(0, 2000);
    }
    setSubmitting(true);
    try {
      await apply(
        { action: kind === "complaintForm" ? "complaint" : "message", values },
        kind === "complaintForm" ? "Complaint sent to the Super Admin." : "Message sent.",
      );
      close();
    } catch (problem) {
      setError(problem?.message || "Unable to submit.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog title={kind === "complaintForm" ? "Send a complaint to the Super Admin" : "New message to WASLA Administration"} close={close}>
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
            {orders.length > 0 && (
              <label>
                About an order (optional)
                <Select
                  name="orderId"
                  label="About an order"
                  value={orderId}
                  onChange={chooseOrder}
                  options={[
                    { value: "", label: "Not about a specific order" },
                    ...orders.map((order) => ({ value: String(order.id), label: `${order.displayRef} · ${order.companyRequestRef} · ${order.status}` })),
                  ]}
                />
              </label>
            )}
            <label>Subject<input name="subject" required maxLength={FIELD_LIMITS.COMsubject} value={subject} onChange={(event) => setSubject(event.target.value)} /></label>
            <label>Complaint details<textarea name="body" required rows={4} maxLength={2000} /></label>
          </>
        )}
        {error && <p className="cl-error" role="alert">{error}</p>}
        <div className="ws-portal-actions-row">
          <button type="button" className="ad-secondary" disabled={submitting} onClick={(event) => dismissDialog(event, close)}>Cancel</button>
          <button type="submit" className="wasla-primary" disabled={submitting}>
            {submitting ? "Sending…" : kind === "complaintForm" ? "Send complaint" : "Send message"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** Where an order is in its life: the finished steps and the current one. */
function OrderProgress({ status }) {
  const at = ORDER_PATH.indexOf(status);
  return (
    <ol className="sp-order-steps" aria-label="Order progress">
      {ORDER_PATH.map((step, index) => (
        <li key={step} data-state={index < at ? "done" : index === at ? "current" : "todo"} aria-current={index === at ? "step" : undefined}>
          {step}
        </li>
      ))}
    </ol>
  );
}

export default function SupplierDetails({ overlay, data, apply, open, close }) {
  const { id } = overlay;
  // A refresh can close bidding while the supplier still has the form open.
  const readOnlyOffer = ["offerEdit", "offerWithdraw"].includes(overlay.kind)
    && data.offers.some((offer) => offer.id === Number(id) && !offer.canEdit);
  const closedRequest = overlay.kind === "offerForm" && data.companyRequests.some((r) => r.id === Number(id) && !r.canSubmitOffer);
  const kind = readOnlyOffer ? "offers" : closedRequest ? "requests" : overlay.kind;
  // A request that already holds one of your Submitted offers is edited, not bid on twice.
  const biddable = data.companyRequests.filter((r) => r.canSubmitOffer);

  if (kind === "offerForm") {
    const request = data.companyRequests.find((r) => r.id === Number(id));
    const editing = request?.activeOfferId ? data.offers.find((o) => o.id === request.activeOfferId && o.canEdit) : null;
    if (editing) return <OfferForm catalog={data.catalog} requests={[request]} prefillCmrId={request.id} editing={editing} apply={apply} close={close} />;
    return <OfferForm catalog={data.catalog} requests={biddable.filter((r) => !r.activeOfferId)} prefillCmrId={id} apply={apply} close={close} />;
  }
  if (kind === "offerEdit") {
    const editing = data.offers.find((o) => o.id === Number(id) && o.canEdit);
    const request = editing && data.companyRequests.find((r) => r.id === editing.companyMaterialRequestId);
    if (editing && request) return <OfferForm catalog={data.catalog} requests={[request]} prefillCmrId={request.id} editing={editing} apply={apply} close={close} />;
  }
  if (kind === "offerWithdraw") {
    const offer = data.offers.find((o) => o.id === Number(id) && o.canWithdraw);
    if (offer) return <WithdrawOfferDialog offer={offer} apply={apply} close={close} />;
  }
  if (kind === "orderStep") {
    const order = data.offers.find((o) => o.id === Number(id) && o.isOrder);
    if (order) return <OrderStepDialog order={order} apply={apply} close={close} />;
  }
  if (kind === "complaintForm" || kind === "newMessageForm") {
    return <SimpleFormDialog kind={kind} data={data} initialId={id} apply={apply} close={close} />;
  }

  // Purchase orders are offers an administrator accepted, so both open the same record.
  const lookupKind = kind === "orders" ? "offers" : kind;
  const lookup = {
    requests: data.companyRequests,
    offers: data.offers,
    payments: data.payments,
    complaints: data.complaints,
    conversations: data.conversations,
  };
  const record = lookup[lookupKind]?.find((item) => item.id === id || item.payRef === id);
  const asOrder = Boolean(record?.isOrder) && (kind === "orders" || kind === "offers");
  const orderPayments = lookupKind === "offers" && record ? data.payments.filter((p) => p.supplierOfferId === record.id) : [];

  const recordTitle = record?.displayRef ?? record?.payRef ?? record?.title ?? "Record unavailable";
  const summaryTitle = record
    ? lookupKind === "requests"
      ? record.warehouseName
      : lookupKind === "offers"
        ? `${asOrder ? "Purchase order" : "Offer"} for ${record.companyRequestRef}`
        : lookupKind === "payments"
          ? `Payment for ${record.offerRef}`
          : lookupKind === "complaints"
            ? record.subject
            : recordTitle
    : recordTitle;
  const recordMeta = record
    ? lookupKind === "requests"
      ? `${record.displayRef} · Closes ${dateOf(record.closingDate)}`
      : lookupKind === "offers"
        ? `${record.displayRef} · ${money(record.totalAmount)}`
        : lookupKind === "payments"
          ? `${record.payRef} · ${money(record.amount)} · ${dateOf(record.date)}`
          : lookupKind === "complaints"
            ? `${record.displayRef} · ${dateOf(record.sentDate)}`
            : record.displayRef
    : null;

  return (
    <Dialog drawer title={asOrder ? `${recordTitle} · Purchase order` : recordTitle} close={close}>
      <div className="ad-detail-body">
        {!record ? (
          <p className="ad-empty">This record is unavailable in your Supplier scope.</p>
        ) : (
          <>
            {lookupKind !== "conversations" && (
              <DrawerSummary status={record.status} title={summaryTitle} meta={recordMeta} />
            )}

            {lookupKind === "requests" && (
              <>
                <Facts
                  values={{
                    Request: record.displayRef,
                    Status: record.status,
                    "Destination warehouse": record.warehouseName,
                    Address: record.warehouseAddress,
                    Issued: dateOf(record.issueDate),
                    "Closing date": record.closingDate ? dateOf(record.closingDate) : "No closing date",
                    "Requested by": record.adminName,
                  }}
                />
                <h3>Materials & target unit prices</h3>
                <DataTable
                  headers={["Material", "Code", "Unit", "Target unit price"]}
                  rowKeys={record.items.map((i) => i.materialCode)}
                  rows={record.items.map((i) => [i.materialName, i.materialCode, i.unit || "—", money(i.targetUnitPrice)])}
                />
                {record.activeOfferId ? (
                  <div className="ws-portal-actions-row">
                    {record.canSubmitOffer && (
                      <button type="button" className="wasla-primary ws-portal-fit" onClick={() => open("offerEdit", record.activeOfferId)}>
                        Edit your offer
                      </button>
                    )}
                    <OpenLink onClick={() => open("offers", record.activeOfferId)}>View your offer</OpenLink>
                  </div>
                ) : record.canSubmitOffer ? (
                  <button type="button" className="wasla-primary ws-portal-fit" onClick={() => open("offerForm", record.id)}>
                    Submit offer
                  </button>
                ) : null}
              </>
            )}

            {lookupKind === "offers" && (
              <>
                <Facts
                  values={{
                    [asOrder ? "Order" : "Offer"]: record.displayRef,
                    Request: record.companyRequestRef,
                    "Delivery warehouse": record.warehouseName,
                    Submitted: dateOf(record.submissionDate),
                    "Validity (days)": record.validityDays,
                    "Valid until": dateOf(record.validUntilDate),
                    "Total amount": money(record.totalAmount),
                  }}
                />
                {asOrder && (
                  <>
                    <h3>Order progress</h3>
                    <OrderProgress status={record.status} />
                    <div className="ws-portal-actions-row">
                      {record.nextStep ? (
                        <button type="button" className="wasla-primary ws-portal-fit" onClick={() => open("orderStep", record.id)}>
                          {record.nextStep.label}
                        </button>
                      ) : (
                        <p className="sp-readonly-note">This order was delivered. Nothing more to do.</p>
                      )}
                      <OpenLink onClick={() => open("complaintForm", record.id)}>Report a problem with this order</OpenLink>
                    </div>
                  </>
                )}
                <h3>{asOrder ? "Ordered materials" : "Offer lines"}</h3>
                <DataTable
                  headers={["Material", "Code", asOrder ? "Quantity" : "Offered quantity", "Unit price", "Line total"]}
                  rowKeys={record.items.map((i) => i.materialCode)}
                  rows={record.items.map((i) => [
                    i.materialName,
                    i.materialCode,
                    `${i.qty} ${i.unit}`.trim(),
                    money(i.unitPrice),
                    money(i.lineTotal),
                  ])}
                />
                {record.isOrder && (
                  <>
                    <h3>Payments for this order</h3>
                    <DataTable
                      headers={["Payment ref.", "Amount", "Payment date", "Status"]}
                      rowKeys={orderPayments.map((p) => p.payRef)}
                      rows={orderPayments.map((p) => [
                        <OpenLink onClick={() => open("payments", p.payRef)}>{p.payRef}</OpenLink>,
                        money(p.amount),
                        dateOf(p.date),
                        <Badge>{p.status}</Badge>,
                      ])}
                      empty="WASLA has not recorded a payment for this order yet."
                    />
                  </>
                )}
                {record.status === "Submitted" && (
                  <>
                    {!record.canEdit && (
                      <p className="sp-readonly-note">This request is closed. You can no longer edit or withdraw this offer.</p>
                    )}
                    <div className="ws-portal-actions-row">
                      {record.canEdit && (
                        <button type="button" className="wasla-primary ws-portal-fit" onClick={() => open("offerEdit", record.id)}>Edit offer</button>
                      )}
                      {record.canWithdraw && (
                        <button type="button" className="ad-secondary ws-portal-fit" onClick={() => open("offerWithdraw", record.id)}>Withdraw offer</button>
                      )}
                    </div>
                  </>
                )}
              </>
            )}

            {lookupKind === "payments" && (
              <>
                <Facts
                  values={{
                    "Payment ref.": record.payRef,
                    "Supplier offer": <OpenLink onClick={() => open("orders", record.supplierOfferId)}>{record.offerRef}</OpenLink>,
                    "Linked project": record.projectRef ?? "Not project-linked",
                    Amount: money(record.amount),
                    Date: dateOf(record.date),
                    Status: record.status,
                    "Recorded by": record.recorderName,
                    "Decision": record.status === "Pending" ? "Awaiting your verification" : `${record.status} by you`,
                    "Decided on": record.verificationDate ? dateOf(record.verificationDate) : "Pending verification",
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
                <p className="sp-readonly-note">WASLA records each payment; you verify it once the money arrives, or reject it, from the Payments page.</p>
              </>
            )}

            {lookupKind === "complaints" && (
              <>
                <Facts values={{ Reference: record.displayRef, Subject: record.subject, Submitted: dateOf(record.sentDate), Status: record.status }} />
                <DetailText title="Complaint details">{record.body}</DetailText>
              </>
            )}

            {lookupKind === "conversations" && <Conversation thread={record} apply={apply} />}
          </>
        )}
      </div>
    </Dialog>
  );
}
