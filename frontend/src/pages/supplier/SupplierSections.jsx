// This file renders the schema-aligned Supplier overview, CMRs, offers, payments, messages, complaints and account views.
import { useState } from "react";
import { Link } from "react-router";
import { ArrowRight, ChevronRight, Coins, FileCheck2, Mail, MessageSquareWarning, PackageCheck, PackageSearch, Plus } from "lucide-react";
import Conversation, { ContactThreads } from "../../components/Conversation";
import siteImage from "../../assets/construction-sunset.webp";
import { AnimatedNumber, Badge, CellLines, DataTable, DueDate, OpenLink, Panel, Select } from "../../components/DashboardUI";
import { formatDate, formatDueDate } from "../../utils/dateFormat";
import { money } from "../admin/operations";

const dateOf = (value) => formatDate(value);

export function Overview({ account, data, open, pathFor, showHomeActivity }) {
  const openRequests = data.companyRequests.filter((r) => r.canSubmitOffer);
  const submittedOffers = data.offers.filter((o) => o.status === "Submitted");
  const openOrders = data.offers.filter((o) => o.isOrder && o.nextStep);
  const pendingPayments = data.payments.filter((p) => p.status === "Pending");
  // A request you already bid on is edited, not bid on twice.
  const nextRequest = openRequests.find((r) => !r.activeOfferId) ?? openRequests[0];
  const openRequestRow = (r) => [
    <OpenLink onClick={() => open("requests", r.id)}>{r.displayRef}</OpenLink>,
    r.warehouseName,
    <CellLines lines={r.items.map((i) => [i.materialName ?? i.materialCode, `${i.materialCode} · Target ${money(i.targetUnitPrice)}`])} />,
    <DueDate value={r.closingDate} pastLabel="Closed" />,
    r.canSubmitOffer
      ? <OpenLink onClick={() => open("offerForm", r.id)}>{r.activeOfferId ? "Edit offer" : "Submit offer"}</OpenLink>
      : <OpenLink onClick={() => open("requests", r.id)}>View request</OpenLink>,
  ];

  const kpis = [
    ["Open company requests", openRequests.length, PackageSearch, "requests"],
    ["Active submitted offers", submittedOffers.length, FileCheck2, "offers"],
    ["Purchase orders to action", openOrders.length, PackageCheck, "orders"],
    ["Payments pending verification", pendingPayments.length, Coins, "payments"],
  ];

  return (
    <>
      <section className="ws-portal-briefing sp-briefing">
        <img className="ws-briefing-bg" src={siteImage} width="1280" height="853" alt="" fetchPriority="high" />
        <div className="sp-briefing-copy">
          <span>{account.displayRef} · Approved vendor</span>
          <h1>Welcome, {account.name}</h1>
          <p>
            See what WASLA needs and the price it is aiming for, send your offer, then follow your purchase orders and payments.
          </p>
          <div className="ws-portal-actions-row">
            <button
              type="button"
              className="wasla-primary"
              disabled={!nextRequest || Boolean(nextRequest.activeOfferId)}
              onClick={() => open("offerForm", nextRequest?.id)}
            >
              <Plus size={18} aria-hidden="true" /> Submit offer
            </button>
            <button type="button" className="ad-secondary" onClick={() => open("complaintForm")}>
              Send a complaint
            </button>
          </div>
        </div>
        <div className="sp-briefing-card">
          {nextRequest ? (
            <button type="button" className="ws-brief-priority" onClick={() => open("requests", nextRequest.id)}>
              <PackageSearch size={20} aria-hidden="true" />
              <span>
                <small>{nextRequest.displayRef} · Closes {formatDueDate(nextRequest.closingDate)}</small>
                <strong>{nextRequest.warehouseName}</strong>
                <small>{nextRequest.items.length} {nextRequest.items.length === 1 ? "material" : "materials"} open for bidding</small>
              </span>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          ) : (
            <div className="ws-brief-priority">
              <PackageSearch size={20} aria-hidden="true" />
              <span>No open company requests right now.</span>
            </div>
          )}
        </div>
      </section>

      <div className="ws-portal-kpis" aria-label="Supplier procurement summary">
        {kpis.map(([label, value, Icon, target]) => (
          <Link key={label} to={pathFor(target)}>
            <span className="ws-portal-kpi-icon"><Icon size={20} aria-hidden="true" /></span>
            <strong><AnimatedNumber value={value} /></strong>
            <span>{label}</span>
          </Link>
        ))}
      </div>

      <div className="sp-overview-grid">
        <Panel
          title="Open company material requests"
          extra={<Link className="sp-text-link" to={pathFor("requests")}>All requests <ArrowRight size={15} aria-hidden="true" /></Link>}
        >
          <DataTable
            headers={["Request", "Receiving warehouse", "Materials & target price", "Closing date", "Action"]}
            rowKeys={openRequests.map((r) => r.id)}
            rows={openRequests.map(openRequestRow)}
            settle={{
              rowOf: (id) => {
                const request = data.companyRequests.find((r) => r.id === id);
                return request && !request.canSubmitOffer ? openRequestRow(request) : null;
              },
              note: "Offer submitted",
            }}
            empty="No open company material requests right now."
          />
        </Panel>

        <Panel
          title="My recent offers"
          extra={<Link className="sp-text-link" to={pathFor("offers")}>All offers <ArrowRight size={15} aria-hidden="true" /></Link>}
        >
          <DataTable
            headers={["Offer", "Request", "Total amount", "Valid until", "Status"]}
            rowKeys={data.offers.map((o) => o.id)}
            rows={data.offers.map((o) => [
              <OpenLink onClick={() => open("offers", o.id)}>{o.displayRef}</OpenLink>,
              o.companyRequestRef,
              money(o.totalAmount),
              o.status === "Submitted" ? <DueDate value={o.validUntilDate} pastLabel="Expired" /> : dateOf(o.validUntilDate),
              <Badge>{o.status}</Badge>,
            ])}
            empty="You have not submitted any offers yet."
          />
        </Panel>

        {showHomeActivity && (
          <Panel title="Procurement activity">
            <ul className="ws-portal-activity ws-portal-panel-list">
              {data.activityItems.map((item) => (
                <li key={item.id}>
                  <div>
                    <OpenLink onClick={() => open(item.kind, item.recordId)}>{item.title}</OpenLink>
                    <small>{dateOf(item.date)}</small>
                  </div>
                </li>
              ))}
            </ul>
            {!data.activityItems.length && <p className="ad-empty">No open activity items right now.</p>}
          </Panel>
        )}
      </div>
    </>
  );
}

export function CompanyRequests({ data, open }) {
  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>Material requests</h1>
          <p>Materials WASLA is buying, with its target price for each. Send an offer with the quantities you can supply.</p>
        </div>
      </header>
      <Panel title="Company requests" icon={PackageSearch}>
        <DataTable
          headers={["Request", "Receiving warehouse", "Materials & target unit price", "Issued", "Closing", "Status", "Action"]}
          rowKeys={data.companyRequests.map((r) => r.id)}
          rows={data.companyRequests.map((r) => [
            <OpenLink onClick={() => open("requests", r.id)}>{r.displayRef}</OpenLink>,
            <>
              {r.warehouseName}
              <small>{r.warehouseAddress}</small>
            </>,
            <CellLines lines={r.items.map((line) => [line.materialName, `${line.materialCode} · Target ${money(line.targetUnitPrice)} / ${line.unit || "unit"}`])} />,
            dateOf(r.issueDate),
            r.canSubmitOffer ? <DueDate value={r.closingDate} pastLabel="Closed" /> : dateOf(r.closingDate),
            <Badge>{r.status}</Badge>,
            r.activeOfferId && !r.canSubmitOffer ? (
              <OpenLink onClick={() => open("offers", r.activeOfferId)}>View offer</OpenLink>
            ) : r.activeOfferId ? (
              <OpenLink onClick={() => open("offerEdit", r.activeOfferId)}>Edit offer</OpenLink>
            ) : r.canSubmitOffer ? (
              <OpenLink onClick={() => open("offerForm", r.id)}>Submit offer</OpenLink>
            ) : (
              <OpenLink onClick={() => open("requests", r.id)}>View request</OpenLink>
            ),
          ])}
          empty="No company material requests available."
        />
      </Panel>
    </>
  );
}

export function Offers({ data, open }) {
  const biddable = data.companyRequests.filter((r) => r.canSubmitOffer && !r.activeOfferId);
  const offerActions = (o) =>
    o.canEdit || o.canWithdraw ? (
      <span className="ws-row-actions">
        {o.canEdit && <button type="button" className="ad-secondary" onClick={() => open("offerEdit", o.id)}>Edit offer</button>}
        {o.canWithdraw && <button type="button" className="ad-secondary" onClick={() => open("offerWithdraw", o.id)}>Withdraw</button>}
      </span>
    ) : o.isOrder ? (
      <OpenLink onClick={() => open("orders", o.id)}>View order</OpenLink>
    ) : (
      "—"
    );
  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>My offers</h1>
          <p>Your offer history. Until WASLA decides, you can edit an offer or withdraw it while its request is open. An accepted offer becomes a purchase order.</p>
        </div>
        {biddable.length > 0 && (
          <button type="button" className="wasla-primary" onClick={() => open("offerForm", biddable[0].id)}>
            <Plus size={18} aria-hidden="true" /> Submit offer
          </button>
        )}
      </header>
      <Panel title="Offer history" icon={FileCheck2}>
        <DataTable
          headers={["Offer", "Request", "Line items", "Total amount", "Submitted", "Valid until", "Status", "Action"]}
          rowKeys={data.offers.map((o) => o.id)}
          rows={data.offers.map((o) => [
            <OpenLink onClick={() => open("offers", o.id)}>{o.displayRef}</OpenLink>,
            <OpenLink onClick={() => open("requests", o.companyMaterialRequestId)}>{o.companyRequestRef}</OpenLink>,
            <CellLines lines={o.items.map((i) => [i.materialName ?? i.materialCode, `${i.materialCode} · ${i.qty} ${i.unit} × ${money(i.unitPrice)}`])} />,
            money(o.totalAmount),
            dateOf(o.submissionDate),
            o.status === "Submitted" ? <DueDate value={o.validUntilDate} pastLabel="Expired" /> : dateOf(o.validUntilDate),
            <Badge>{o.status}</Badge>,
            offerActions(o),
          ])}
          empty="No offers submitted under this supplier account yet."
        />
      </Panel>
    </>
  );
}

/** Purchase orders: offers WASLA accepted. The supplier accepts the order, then marks it shipped and delivered. */
export function Orders({ data, open }) {
  const orders = data.offers.filter((o) => o.isOrder);
  const paymentsOf = (order) => data.payments.filter((p) => p.supplierOfferId === order.id);
  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>Purchase orders</h1>
          <p>Offers WASLA accepted. Accept the order, then mark it shipped and delivered, adding delivery notes (expected date, carrier, tracking) as you go.</p>
        </div>
      </header>
      <Panel title="Purchase orders" icon={PackageCheck}>
        <DataTable
          headers={["Order", "Request", "Delivery warehouse", "Materials", "Total amount", "Payments", "Status", "Next step"]}
          rowKeys={orders.map((o) => o.id)}
          rows={orders.map((o) => {
            const paid = paymentsOf(o);
            return [
              <OpenLink onClick={() => open("orders", o.id)}>{o.displayRef}</OpenLink>,
              <OpenLink onClick={() => open("requests", o.companyMaterialRequestId)}>{o.companyRequestRef}</OpenLink>,
              o.warehouseName,
              <CellLines lines={o.items.map((i) => [i.materialName ?? i.materialCode, `${i.qty} ${i.unit} × ${money(i.unitPrice)}`])} />,
              money(o.totalAmount),
              paid.length ? `${paid.filter((p) => p.status === "Verified").length} of ${paid.length} verified` : "None yet",
              <Badge>{o.status}</Badge>,
              o.nextStep ? (
                <button type="button" className="wasla-primary" onClick={() => open("orderStep", o.id)}>{o.nextStep.label}</button>
              ) : (
                "Complete"
              ),
            ];
          })}
          empty="No purchase orders yet. When WASLA accepts one of your offers it appears here."
        />
      </Panel>
    </>
  );
}

/** WASLA administrators record payments for your offers; you confirm each one arrived (Verify) or not (Reject). */
export function Payments({ data, open, apply }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function decide(payRef, status) {
    setBusy(payRef);
    setError("");
    try {
      await apply({ action: "verifyPayment", id: payRef, status }, `Payment ${payRef} ${status.toLowerCase()}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  const decision = (p) =>
    p.status !== "Pending" ? (
      "—"
    ) : (
      <span className="ws-row-actions">
        <button type="button" className="wasla-primary" disabled={Boolean(busy)} onClick={() => decide(p.payRef, "Verified")}>
          Verify
        </button>
        <button type="button" className="ad-secondary" disabled={Boolean(busy)} onClick={() => decide(p.payRef, "Rejected")}>
          Reject
        </button>
      </span>
    );

  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>Payments</h1>
          <p>Payments WASLA recorded for your purchase orders. Verify each one once the money arrives, or reject it if it did not.</p>
        </div>
      </header>
      {error && <p className="cl-error" role="alert">{error}</p>}
      <Panel title="Supplier payment ledger" icon={Coins}>
        <DataTable
          headers={["Payment ref.", "Purchase order", "Linked project", "Amount", "Payment date", "Verified on", "Status", "Decision"]}
          rowKeys={data.payments.map((p) => p.payRef)}
          rows={data.payments.map((p) => [
            <OpenLink onClick={() => open("payments", p.payRef)}>{p.payRef}</OpenLink>,
            <OpenLink onClick={() => open("orders", p.supplierOfferId)}>{p.offerRef}</OpenLink>,
            p.projectRef ?? "—",
            money(p.amount),
            dateOf(p.date),
            p.verificationDate ? dateOf(p.verificationDate) : "Awaiting your verification",
            <Badge>{p.status}</Badge>,
            decision(p),
          ])}
          empty="No payments have been recorded for your purchase orders yet."
        />
      </Panel>
    </>
  );
}

export function Messages({ data, apply, open }) {
  const [selectedId, setSelectedId] = useState(data.conversations[0]?.id);
  const active = data.conversations.some((c) => c.id === selectedId) ? selectedId : data.conversations[0]?.id;
  const thread = data.conversations.find((item) => item.id === active);

  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>Messages</h1>
          <p>Your conversations with WASLA procurement and finance. Add a short subject to each message.</p>
        </div>
        {data.recipients.length > 0 && (
          <button type="button" className="wasla-primary" onClick={() => open("newMessageForm")}>
            <Plus size={18} aria-hidden="true" /> New message
          </button>
        )}
      </header>
      <div className="ws-messenger-layout">
        <ContactThreads
          title="Administrator contacts"
          conversations={data.conversations}
          activeId={active}
          onSelect={setSelectedId}
          emptyText="No direct messages yet."
        />
        <section className="wasla-panel ws-chat-panel" aria-label={thread ? `${thread.contact} · ${thread.title}` : "Conversation"}>
          {thread ? (
            <Conversation thread={thread} key={thread.id} apply={apply} />
          ) : (
            <div className="ws-chat-placeholder" role="status">
              <Mail size={26} aria-hidden="true" />
              <strong>No conversation selected</strong>
              <p>Choose an administrator contact or start a new message thread.</p>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

export function Complaints({ data, open }) {
  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>Complaints</h1>
          <p>Send a complaint to the Super Admin and follow it until it’s resolved.</p>
        </div>
        <button type="button" className="wasla-primary" onClick={() => open("complaintForm")}>
          <Plus size={18} aria-hidden="true" /> Send a complaint
        </button>
      </header>
      <Panel title="Your complaints to the Super Admin" icon={MessageSquareWarning}>
        <DataTable
          headers={["Complaint", "Subject", "Submitted", "Status"]}
          rowKeys={data.complaints.map((c) => c.id)}
          rows={data.complaints.map((c) => [
            <OpenLink onClick={() => open("complaints", c.id)}>{c.displayRef}</OpenLink>,
            c.subject,
            dateOf(c.sentDate),
            <Badge>{c.status}</Badge>,
          ])}
          empty="You have not sent any complaints."
        />
      </Panel>
    </>
  );
}
