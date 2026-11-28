// This drawer helps an admin return to pending requests and recent reviews.
import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { kinds } from "./demoData";
import { pending, reviewOrder } from "./operations";
import { Badge, Dialog } from "../../components/DashboardUI";

export default function ReviewInbox({ records, open, close }) {
  const [view, setView] = useState("Pending");
  const queues = {
    Pending: records.filter(pending).sort(reviewOrder),
    "Reviewed this visit": records
      .filter((r) => r.history?.length)
      .sort((a, b) => b.history.at(-1).at - a.history.at(-1).at),
  };
  const rows = queues[view];
  return (
    <Dialog drawer title="Review inbox" close={close}>
      <div className="ad-detail-body ad-inbox">
        <div className="ad-view-switch" role="group" aria-label="Inbox view">
          {Object.entries(queues).map(([name, items]) => (
            <button key={name} type="button" aria-pressed={view === name} onClick={() => setView(name)}>
              {name} ({items.length})
            </button>
          ))}
        </div>
        {rows.length === 0 && (
          <p className="ad-empty">
            {view === "Pending"
              ? "All requests have been reviewed."
              : "Requests you act on during this visit will appear here."}
          </p>
        )}
        <ul>
          {rows.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() =>
                  open(
                    "record",
                    r.id,
                    rows.map((item) => item.id),
                  )
                }
              >
                <small>
                  {r.id} · {kinds[r.kind][0]}
                </small>
                <strong>{r.title}</strong>
                <span>{view === "Pending" ? r.who : r.reviewer}</span>
                <Badge>{view === "Pending" ? r.priority : r.status}</Badge>
                <ArrowUpRight size={15} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
}
