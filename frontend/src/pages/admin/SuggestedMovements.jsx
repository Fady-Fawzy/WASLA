// The Material Transfers page's "Suggested movements" section: what the system prepared from open requests
// and closed projects' leftover stock. An administrator only approves or rejects; each decision is confirmed.
import { useState } from "react";
import { ArrowRight, PackageCheck } from "lucide-react";
import { Badge, DataTable, Dialog, dismissDialog, Panel } from "../../components/DashboardUI";
import { quantityText } from "./movementModel";

const DECISIONS = {
  Approve: { past: "approved", button: "Approve movement", style: "wasla-primary", note: "Approving records the movement. The material moves when you complete it afterwards." },
  Reject: { past: "rejected", button: "Reject movement", style: "ad-danger", note: "Rejecting records the decision, and the system will not suggest this movement again." },
};

function LineList({ lines }) {
  return (
    <ul className="ad-mv-lines">
      {lines.map((line) => (
        <li key={line.code}>
          <span>
            {line.name}
            <small>{line.code}</small>
          </span>
          <b>{quantityText(line.quantity, line.unit)}</b>
        </li>
      ))}
    </ul>
  );
}

/** Each source of a request with the quantity it gives, warehouse first. The material is named only when the card has several. */
function SourceRows({ rows, showMaterial }) {
  return (
    <ul className="ad-mv-sources">
      {rows.map((row) => (
        <li key={row.key}>
          <strong>
            {row.label}
            {showMaterial && <small>{row.name}</small>}
          </strong>
          <b>{quantityText(row.quantity, row.unit)}</b>
        </li>
      ))}
    </ul>
  );
}

function SuggestionCard({ suggestion, busy, saving, onDecide }) {
  return (
    <li className="ad-mv-card" data-priority={suggestion.priority ?? undefined} aria-busy={saving ? true : undefined}>
      <header>
        <span className="ad-mv-tags">
          <Badge>{suggestion.typeLabel}</Badge>
          {suggestion.priority && <Badge>{suggestion.priority}</Badge>}
        </span>
        <small>{suggestion.reason}</small>
      </header>
      <div className="ad-mv-route">
        <div>
          <small>From</small>
          {suggestion.sourceRows.length ? <SourceRows rows={suggestion.sourceRows} showMaterial={suggestion.lines.length > 1} /> : <strong>{suggestion.from}</strong>}
        </div>
        <ArrowRight size={18} aria-hidden="true" />
        <div>
          <small>To</small>
          <strong>{suggestion.to}</strong>
        </div>
      </div>
      <LineList lines={suggestion.lines} />
      <div className="ad-actions">
        <button type="button" className="ad-secondary" disabled={busy} onClick={() => onDecide(suggestion, "Reject")}>
          {saving === "Reject" ? "Saving…" : "Reject"}
        </button>
        <button type="button" className="wasla-primary" disabled={busy} onClick={() => onDecide(suggestion, "Approve")}>
          {saving === "Approve" ? "Saving…" : "Approve"}
        </button>
      </div>
    </li>
  );
}

/**
 * `movement` is the workspace's view of the queue (see movementModel.buildMovementView); `command` runs an
 * admin action and rejects with the reason it failed. A failure is shown here, above the list, so it
 * stays on screen even when the queue reloads and the card it belonged to is gone.
 */
export default function SuggestedMovements({ movement, command }) {
  const [confirming, setConfirming] = useState(null);
  // The suggestion being saved and which decision: { key, decision } or null.
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const { suggestions, shortages, awaiting } = movement;

  async function decide() {
    const { suggestion, decision } = confirming;
    setConfirming(null);
    setBusy({ key: suggestion.key, decision });
    setError("");
    try {
      await command({
        action: "decideSuggestion",
        key: suggestion.key,
        decision,
        lines: suggestion.seen,
        sources: suggestion.seenSources,
        previewNotice: `Movement ${DECISIONS[decision].past}.`,
      });
    } catch (problem) {
      setError(problem?.message || "The server could not save this decision.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <Panel
        title="Suggested movements"
        icon={PackageCheck}
        id="suggested-movements"
        extra={suggestions.length > 0 && <span className="ad-count" data-tone="pending">{suggestions.length} to review</span>}
      >
        <p className="wasla-note">
          Prepared by the system from open material requests and from stock left on closed projects. You only approve or reject.
        </p>
        {error && <p className="cl-error ad-mv-error" role="alert">{error}</p>}
        {suggestions.length ? (
          <ul className="ad-mv-list" aria-label="Suggested movements">
            {suggestions.map((s) => (
              <SuggestionCard
                key={s.key}
                suggestion={s}
                busy={busy != null}
                saving={busy?.key === s.key ? busy.decision : null}
                onDecide={(suggestion, decision) => setConfirming({ suggestion, decision })}
              />
            ))}
          </ul>
        ) : (
          <p className="ad-empty">No material movements are waiting for a decision.</p>
        )}
        {shortages.length > 0 && (
          <section className="ad-mv-section" aria-label="Shortages">
            <h3>Shortages</h3>
            <p className="wasla-note">Open requests the available stock cannot cover. Nothing is suggested for these quantities.</p>
            <DataTable
              headers={["Request", "Project", "Material", "Short by"]}
              rowKeys={shortages.map((s) => s.key)}
              rows={shortages.map((s) => [
                s.request,
                s.project,
                <>
                  {s.name}
                  <small>{s.code}</small>
                </>,
                <b className="ad-mv-short">{quantityText(s.quantity, s.unit)}</b>,
              ])}
            />
          </section>
        )}
        {awaiting.length > 0 && (
          <section className="ad-mv-section" aria-label="Surplus awaiting decision">
            <h3>Surplus awaiting decision</h3>
            <p className="wasla-note">Stock still on a closed project that no request needs and that is not being returned.</p>
            <DataTable
              headers={["Project", "Material", "Quantity", "Why it is waiting"]}
              rowKeys={awaiting.map((a) => a.key)}
              rows={awaiting.map((a) => [
                a.project,
                <>
                  {a.name}
                  <small>{a.code}</small>
                </>,
                quantityText(a.quantity, a.unit),
                a.reason,
              ])}
            />
          </section>
        )}
      </Panel>
      {confirming && (
        <Dialog compact title={`${confirming.decision} this movement?`} close={() => setConfirming(null)}>
          <div className="ad-detail-body">
            <p>
              {confirming.suggestion.typeLabel}: {confirming.suggestion.lines.map((l) => `${quantityText(l.quantity, l.unit)} of ${l.code}`).join(", ")} from{" "}
              {confirming.suggestion.from} to {confirming.suggestion.to}.
            </p>
            <p className="wasla-note">{DECISIONS[confirming.decision].note}</p>
            <div className="ad-actions">
              <button type="button" className="ad-secondary" onClick={(event) => dismissDialog(event, () => setConfirming(null))}>
                Cancel
              </button>
              <button type="button" className={DECISIONS[confirming.decision].style} onClick={decide}>
                {DECISIONS[confirming.decision].button}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
