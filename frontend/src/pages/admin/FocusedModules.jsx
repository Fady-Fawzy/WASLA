// These views keep procurement and communication destinations focused on schema-aligned records.
import { useEffect, useRef, useState } from "react";
import { Mail } from "lucide-react";
import Conversation, { initialsOf } from "../../components/Conversation";
import { formatDateTime } from "../../utils/dateFormat";
import { filterModuleRows, procurementView } from "../../services/demoWorkspace";
import { dateText, material, money, requestMaterialLines } from "./operations";
import { OfferComparison } from "./OverviewPanels";
import { Badge, CellLines, DataTable, DueDate, OpenLink, Panel, Select } from "../../components/DashboardUI";
import { IssueMaterialRequestDialog } from "./AdminForms";

function useFilters(rows, fields) {
  const [{ query, status, sort }, setFilters] = useState({ query: "", status: "All statuses", sort: "Newest first" });
  const change = (key, value) => setFilters((current) => ({ ...current, [key === "q" ? "query" : key]: value }));
  return { rows: filterModuleRows(rows, { query, status, sort, fields }), query, status, sort, change };
}

function Filters({ filters, rows, search, price = false }) {
  return (
    <div className="ad-filters ad-module-filters">
      <input
        type="search"
        autoCapitalize="none"
        autoCorrect="off"
        name="module-search"
        aria-label={search}
        placeholder={search + "…"}
        autoComplete="off"
        value={filters.query}
        onChange={(e) => filters.change("q", e.target.value)}
      />
      <Select
        label="Filter status"
        value={filters.status}
        onChange={(v) => filters.change("status", v)}
        options={[...new Set(["All statuses", filters.status, ...rows.map((r) => r.status)])]}
      />
      <Select
        label="Sort records"
        value={filters.sort}
        onChange={(v) => filters.change("sort", v)}
        options={["Newest first", "Oldest first", "Reference", ...(price ? ["Price: low first"] : [])]}
      />
      <span role="status">{filters.rows.length} of {rows.length} records</span>
    </div>
  );
}

/** Company procurement requests, with an issuing form when the page is connected to the server. */
export function CompanyRequests({ db, open, live = false, command }) {
  const [issuing, setIssuing] = useState(false);
  const { requests } = procurementView(db);
  const rows = requests.map((r) => {
    const lines = requestMaterialLines(db, r);
    // Search matches any of the request's materials, by name or code.
    return { ...r, lines, materialsText: lines.flat().join(" ") };
  });
  const filters = useFilters(rows, ["id", "materialsText", "warehouse", "requestedBy"]);
  const issueButton = live && (
    <button type="button" className="ad-primary" onClick={() => setIssuing(true)}>
      Issue request
    </button>
  );
  return (
    <>
      <Panel title="Company procurement requests" extra={issueButton}>
        <Filters filters={filters} rows={rows} search="Search company requests" />
        <DataTable
          headers={["Request reference", "Warehouse", "Materials and target prices", "Issued", "Closing", "Status"]}
          rows={filters.rows.map((r) => [
            <OpenLink onClick={() => open("companyRequest", r.id)}>{r.id}</OpenLink>,
            r.warehouse ?? "Central warehouse",
            <CellLines lines={r.lines} />,
            dateText(r.date),
            !r.closingDate ? "—" : r.status === "Open" ? <DueDate value={r.closingDate} /> : dateText(r.closingDate),
            <Badge>{r.status}</Badge>,
          ])}
        />
      </Panel>
      {issuing && <IssueMaterialRequestDialog db={db} command={command} close={() => setIssuing(false)} />}
    </>
  );
}

export function SupplierOffers({ db, open }) {
  const { requests, offers } = procurementView(db);
  const [requestId, setRequestId] = useState(requests[0]?.id ?? "");
  const request = requests.find((r) => r.id === requestId);
  const rows = offers.map((o) => ({ ...o, materialName: material(o.code)?.name }));
  const filters = useFilters(rows, ["id", "supplier", "requestId", "code", "materialName"]);
  const review = db.records.find((r) => r.id === request?.reviewId);
  return (
    <>
      <Panel title="Supplier submissions">
        <Filters filters={filters} rows={rows} search="Search supplier offers" price />
        <DataTable
          headers={["Offer reference", "Supplier", "Company request", "Material", "Offered quantity", "Unit price", "Total price", "Valid until", "Offer status"]}
          rows={filters.rows.map((o) => [
            <OpenLink onClick={() => open("supplierOffer", o.id)}>{o.id}</OpenLink>,
            o.supplier,
            <OpenLink onClick={() => open("companyRequest", o.requestId)}>{o.requestId}</OpenLink>,
            o.materialName + " · " + o.code,
            o.qty + " " + (material(o.code)?.unit ?? ""),
            money(o.price),
            money(o.price * o.qty),
            dateText(o.valid),
            <Badge>{o.status}</Badge>,
          ])}
        />
      </Panel>
      <Panel title="Compare supplier offers" extra={review && <OpenLink onClick={() => open("record", review.id)}>Review request offers</OpenLink>}>
        {requests.length > 1 && (
          <div className="ad-filters">
            <Select label="Comparison request" value={requestId} onChange={setRequestId} options={requests.map((r) => r.id)} />
          </div>
        )}
        {request ? (
          <>
            <p className="ad-note">{request.id} · Target {money(request.target)} / {material(request.code)?.unit ?? "unit"}. Selection requires a valid offer and confirmation.</p>
            <OfferComparison request={request} offers={offers.filter((o) => o.requestId === request.id)} selected={review?.offer} />
          </>
        ) : (
          <p className="ad-empty">No requests available for comparison.</p>
        )}
      </Panel>
    </>
  );
}

export function Complaints({ db, open }) {
  const rows = db.records.filter((r) => r.kind === "complaint");
  const filters = useFilters(rows, ["id", "title", "who"]);
  return (
    <Panel title="Complaint management">
      <Filters filters={filters} rows={rows} search="Search complaints" />
      <DataTable
        headers={["Complaint", "Submitted by", "Submitted date", "Status", "Last update"]}
        rows={filters.rows.map((r) => [
          <OpenLink onClick={() => open("record", r.id)}>{r.id} · {r.title}</OpenLink>,
          r.who,
          dateText(r.date),
          <Badge>{r.status}</Badge>,
          r.updatedAt ? formatDateTime(r.updatedAt) : "No updates yet",
        ])}
      />
      <p className="ad-note">Open a complaint to inspect supporting details and update its resolution status.</p>
    </Panel>
  );
}

export function MessageInbox({ db, profile, command, open }) {
  const [active, setActive] = useState(null);
  const threadPanelRef = useRef(null);
  const rows = db.messages.filter((m) => [m.from, m.to].includes(profile.name)).map((m) => ({ ...m, status: m.unread ? "Unread" : "Read" }));
  const filters = useFilters(rows, ["id", "from", "to", "name", "subject", "body"]);
  const selected = rows.find((m) => m.id === active);
  useEffect(() => {
    if (!active || !threadPanelRef.current) return undefined;
    const id = requestAnimationFrame(() => {
      const el = threadPanelRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.top > window.innerHeight * 0.65 || rect.bottom < 0) {
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
      }
    });
    return () => cancelAnimationFrame(id);
  }, [active]);
  const thread = selected && {
    id: selected.id,
    contact: selected.from === profile.name ? selected.to : selected.from,
    role: selected.subject ?? selected.name,
    subject: selected.subject ?? selected.name,
    messages: selected.thread.map((m) => ({ ...m, author: m.from, receive: m.from !== profile.name })),
  };
  return (
    <div className="ws-messenger-layout">
      <Panel title="Message inbox" icon={Mail} className="ws-contacts-panel">
        <Filters filters={filters} rows={rows} search="Search messages" />
        <ul className="ad-inbox-list" aria-label="Conversations">
          {filters.rows.map((m) => {
            const contact = m.from === profile.name ? m.to : m.from;
            return (
              <li key={m.id}>
                <button
                  type="button"
                  className="ws-thread-btn"
                  aria-pressed={active === m.id}
                  onClick={() => {
                    // Marking a conversation read is cosmetic; a refusal must not block opening it.
                    command({ action: "readMessage", id: m.id }).catch(() => {});
                    setActive(m.id);
                  }}
                >
                  <span className="ws-thread-avatar" aria-hidden="true">{initialsOf(contact)}</span>
                  <span className="ws-thread-meta">
                    <span className="ws-thread-top">
                      <b>{contact}</b>
                      <Badge>{m.status}</Badge>
                    </span>
                    <small className="ws-thread-preview">{m.subject ?? m.name} · {m.body}</small>
                    <span className="ws-thread-role">{formatDateTime(m.date)}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {!filters.rows.length && <p className="ad-empty">No matching conversations.</p>}
      </Panel>
      <section ref={threadPanelRef} style={{ scrollMarginTop: "72px" }} className="ad-panel ws-chat-panel" aria-label={selected ? (selected.subject ?? selected.name) : "Conversation"}>
        {selected ? (
          <Conversation
            key={selected.id}
            thread={thread}
            extra={<OpenLink onClick={() => open("message", selected.id)}>Message details</OpenLink>}
            apply={(c) => command({ action: "sendMessage", id: selected.id, subject: c.values?.subject, text: c.values?.text })}
          />
        ) : (
          <div className="ws-chat-placeholder" role="status">
            <Mail size={26} aria-hidden="true" />
            <strong>Choose a conversation</strong>
            <p>Select a message thread from your inbox to read history and reply.</p>
          </div>
        )}
      </section>
    </div>
  );
}
