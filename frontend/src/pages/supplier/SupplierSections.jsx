// This file renders the schema-aligned Supplier overview, CMRs, offers, payments, messages, complaints and account views.
import { useState } from "react";
import { Link } from "react-router";
import { ArrowRight, ChevronRight, Coins, FileCheck2, Mail, MessageSquareWarning, PackageSearch, Plus } from "lucide-react";
import Conversation from "../../components/Conversation";
import PasswordToggle from "../../components/auth/PasswordToggle";
import { Badge, DataTable, Facts, OpenLink, Panel } from "../../components/DashboardUI";
import { dateText, money } from "../admin/operations";

const dateOf = (value) => (value ? dateText(String(value).slice(0, 10)) : "—");

export function Overview({ account, data, open, pathFor, showHomeActivity }) {
  const openRequests = data.companyRequests.filter((r) => r.canSubmitOffer);
  const submittedOffers = data.offers.filter((o) => o.status === "Submitted");
  const pendingPayments = data.payments.filter((p) => p.status === "Pending");
  const nextRequest = openRequests[0];

  const kpis = [
    ["Open company requests", openRequests.length, PackageSearch, "requests"],
    ["Active submitted offers", submittedOffers.length, FileCheck2, "offers"],
    ["Payments pending verification", pendingPayments.length, Coins, "payments"],
    ["Open complaints", data.complaints.filter((c) => c.status === "Open").length, MessageSquareWarning, "complaints"],
  ];

  return (
    <>
      <section className="sp-briefing">
        <div className="sp-briefing-copy">
          <span>{account.displayRef} · Approved vendor</span>
          <h1>Welcome, {account.name}</h1>
          <p>
            Review open WASLA company material requests and target unit pricing, submit multi-line offers, and track verified supplier payments.
          </p>
          <div className="ws-portal-actions-row">
            <button
              type="button"
              className="ad-primary"
              disabled={!openRequests.length}
              onClick={() => open("offerForm", nextRequest?.id)}
            >
              <Plus size={18} aria-hidden="true" /> Submit supplier offer
            </button>
            <button type="button" className="ad-secondary" onClick={() => open("complaintForm")}>
              Submit complaint
            </button>
          </div>
        </div>
        <div className="sp-briefing-card">
          {nextRequest ? (
            <button type="button" className="sp-priority-card" onClick={() => open("requests", nextRequest.id)}>
              <PackageSearch size={20} aria-hidden="true" />
              <span>
                <small>{nextRequest.displayRef} · Closes {dateOf(nextRequest.closingDate)}</small>
                <strong>{nextRequest.warehouseName}</strong>
                <small>{nextRequest.items.length} material line(s) open for bidding</small>
              </span>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          ) : (
            <div className="sp-priority-empty">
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
            <strong>{value}</strong>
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
            headers={["Request", "Receiving warehouse", "Materials & Target price", "Closing date", "Action"]}
            rowKeys={openRequests.map((r) => r.id)}
            rows={openRequests.map((r) => [
              <OpenLink onClick={() => open("requests", r.id)}>{r.displayRef}</OpenLink>,
              r.warehouseName,
              r.items.map((i) => `${i.materialCode} (${money(i.targetUnitPrice)})`).join(" · "),
              dateOf(r.closingDate),
              <OpenLink onClick={() => open("offerForm", r.id)}>Submit offer</OpenLink>,
            ])}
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
              dateOf(o.validUntilDate),
              <Badge>{o.status}</Badge>,
            ])}
            empty="You have not submitted any offers yet."
          />
        </Panel>

        {showHomeActivity && (
          <Panel title="Derived procurement activity">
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
          <h1>Company Requests</h1>
          <p>Open WASLA procurement requests and target unit prices per material. Specify your supplied quantities when submitting an offer.</p>
        </div>
      </header>
      <Panel title="Company material requests" icon={PackageSearch}>
        <DataTable
          headers={["Request", "Receiving warehouse", "Materials & Target unit price", "Issued", "Closing", "Status", "Action"]}
          rowKeys={data.companyRequests.map((r) => r.id)}
          rows={data.companyRequests.map((r) => [
            <OpenLink onClick={() => open("requests", r.id)}>{r.displayRef}</OpenLink>,
            <>
              {r.warehouseName}
              <small>{r.warehouseAddress}</small>
            </>,
            r.items.map((line) => `${line.materialName} (${line.materialCode}): Target ${money(line.targetUnitPrice)} / ${line.unit || "unit"}`).join(" · "),
            dateOf(r.issueDate),
            dateOf(r.closingDate),
            <Badge>{r.status}</Badge>,
            r.canSubmitOffer ? <OpenLink onClick={() => open("offerForm", r.id)}>Submit offer</OpenLink> : <OpenLink onClick={() => open("requests", r.id)}>Inspect</OpenLink>,
          ])}
          empty="No company material requests available."
        />
      </Panel>
    </>
  );
}

export function Offers({ data, open }) {
  const openRequests = data.companyRequests.filter((r) => r.canSubmitOffer);
  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>My Offers</h1>
          <p>Submitted material supply quotations. Offer acceptance decisions are finalized by WASLA Administration.</p>
        </div>
        {openRequests.length > 0 && (
          <button type="button" className="ad-primary" onClick={() => open("offerForm", openRequests[0].id)}>
            <Plus size={18} aria-hidden="true" /> Submit supplier offer
          </button>
        )}
      </header>
      <Panel title="Submitted offers" icon={FileCheck2}>
        <DataTable
          headers={["Offer", "Request", "Line items", "Total amount", "Valid until", "Status"]}
          rowKeys={data.offers.map((o) => o.id)}
          rows={data.offers.map((o) => [
            <OpenLink onClick={() => open("offers", o.id)}>{o.displayRef}</OpenLink>,
            <OpenLink onClick={() => open("requests", o.companyMaterialRequestId)}>{o.companyRequestRef}</OpenLink>,
            o.items.map((i) => `${i.materialCode}: ${i.qty} ${i.unit} @ ${money(i.unitPrice)}`).join(" · "),
            money(o.totalAmount),
            dateOf(o.validUntilDate),
            <Badge>{o.status}</Badge>,
          ])}
          empty="No offers submitted under this supplier account yet."
        />
      </Panel>
    </>
  );
}

export function Payments({ data, open }) {
  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>Payments</h1>
          <p>Verified and pending payments recorded by Finance Administration against your supplier offers.</p>
        </div>
      </header>
      <Panel title="Supplier payment ledger" icon={Coins}>
        <DataTable
          headers={["Payment ref.", "Supplier offer", "Linked project", "Amount", "Payment date", "Verified on", "Status"]}
          rowKeys={data.payments.map((p) => p.payRef)}
          rows={data.payments.map((p) => [
            <OpenLink onClick={() => open("payments", p.payRef)}>{p.payRef}</OpenLink>,
            <OpenLink onClick={() => open("offers", p.supplierOfferId)}>{p.offerRef}</OpenLink>,
            p.projectRef ?? "—",
            money(p.amount),
            dateOf(p.date),
            p.verificationDate ? dateOf(p.verificationDate) : "Awaiting verification",
            <Badge>{p.status}</Badge>,
          ])}
          empty="No payments have been issued for your offers yet."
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
          <p>Direct messages with WASLA Procurement and Finance Administrators. Every message requires a subject.</p>
        </div>
        {data.recipients.length > 0 && (
          <button type="button" className="ad-primary" onClick={() => open("newMessageForm")}>
            <Plus size={18} aria-hidden="true" /> New message
          </button>
        )}
      </header>
      <div className="ws-portal-messages">
        <Panel title="Administrator contacts" icon={Mail}>
          {thread && (
            <select
              className="ws-portal-thread-picker"
              aria-label="Choose conversation"
              value={active}
              onChange={(event) => setSelectedId(event.target.value)}
            >
              {data.conversations.map((item) => (
                <option key={item.id} value={item.id}>{item.contact} · {item.title}</option>
              ))}
            </select>
          )}
          <ul className="ws-portal-threads">
            {data.conversations.map((item) => (
              <li key={item.id}>
                <button type="button" aria-pressed={item.id === active} onClick={() => setSelectedId(item.id)}>
                  <b>{item.contact}</b>
                  <small>{item.title} · {item.role}</small>
                </button>
              </li>
            ))}
          </ul>
          {!data.conversations.length && <p className="ad-empty">No direct messages yet.</p>}
        </Panel>
        {thread && (
          <Panel title={`${thread.contact} · ${thread.title}`}>
            <Conversation thread={thread} key={thread.id} apply={apply} />
          </Panel>
        )}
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
          <p>Submit formal vendor complaints directly to WASLA Administration and track status.</p>
        </div>
        <button type="button" className="ad-primary" onClick={() => open("complaintForm")}>
          <Plus size={18} aria-hidden="true" /> Submit complaint
        </button>
      </header>
      <Panel title="Submitted complaints" icon={MessageSquareWarning}>
        <DataTable
          headers={["Complaint", "Subject", "Submitted", "Status"]}
          rowKeys={data.complaints.map((c) => c.id)}
          rows={data.complaints.map((c) => [
            <OpenLink onClick={() => open("complaints", c.id)}>{c.displayRef}</OpenLink>,
            c.subject,
            dateOf(c.sentDate),
            <Badge>{c.status}</Badge>,
          ])}
          empty="You have not filed any complaints."
        />
      </Panel>
    </>
  );
}

export function Account({ section, account, showHomeActivity = true, apply }) {
  const [visible, setVisible] = useState(false);
  const [passwordResult, setPasswordResult] = useState(null);

  if (section === "profile") {
    return (
      <>
        <header className="ws-portal-title">
          <div>
            <h1>My Profile</h1>
            <p>Verified vendor account, tax registration, and business address details.</p>
          </div>
        </header>
        <div className="ws-portal-account">
          <Panel title="Supplier account record">
            <div className="ws-portal-panel-body">
              <div className="sp-identity">
                <span className="ws-portal-avatar">{account.initials}</span>
                <h3>{account.name}</h3>
                <Badge>{account.accStatus ?? "Active"}</Badge>
              </div>
              <Facts
                values={{
                  Reference: account.displayRef ?? "—",
                  "Supplier name": account.name,
                  Email: account.email,
                  Phone: account.phone ?? "Not provided",
                  "Tax registration": account.taxRegNo,
                  Rating: account.rating != null ? `${account.rating} / 5` : "Not yet rated",
                  "Business address": account.address,
                  "Account status": account.accStatus ?? "Active",
                }}
              />
            </div>
          </Panel>
        </div>
      </>
    );
  }

  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>Settings</h1>
          <p>Browser-local workspace display preferences and password form check.</p>
        </div>
      </header>
      <div className="ws-portal-account">
        <Panel title="Browser-local preferences">
          <form
            className="ws-portal-form ws-portal-panel-body"
            onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              apply(
                { action: "localPreferences", values: { home: fields.get("home") === "on" } },
                "Browser display preference updated (stored in this session only).",
              );
            }}
          >
            <label className="ws-portal-check">
              <input type="checkbox" name="home" defaultChecked={showHomeActivity} /> Show derived activity on overview
            </label>
            <button className="ad-primary ws-portal-fit" type="submit">Apply preference</button>
          </form>
        </Panel>
        <Panel title="Change password">
          <form
            className="ws-portal-form ws-portal-panel-body"
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const fields = new FormData(form);
              if (fields.get("new") !== fields.get("confirm")) {
                setPasswordResult({ error: true, text: "The new passwords do not match." });
                return;
              }
              setPasswordResult({ text: "Password change requires Backend authentication integration (Pending Backend)." });
              form.reset();
              setVisible(false);
            }}
          >
            <label>Current password<input type="password" name="current" autoComplete="current-password" required /></label>
            <label htmlFor="supplier-new-password">New password</label>
            <div className="ws-portal-password">
              <input id="supplier-new-password" type={visible ? "text" : "password"} name="new" required autoComplete="new-password" />
              <PasswordToggle visible={visible} onToggle={() => setVisible(!visible)} />
            </div>
            <label>Confirm new password<input type="password" name="confirm" required autoComplete="new-password" /></label>
            {passwordResult && (
              <p role={passwordResult.error ? "alert" : "status"} className={passwordResult.error ? "cl-error" : "cl-feedback"}>
                {passwordResult.text}
              </p>
            )}
            <button className="ad-secondary ws-portal-fit" type="submit">Check password form</button>
          </form>
        </Panel>
      </div>
    </>
  );
}
