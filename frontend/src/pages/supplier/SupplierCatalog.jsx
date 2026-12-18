import { useState } from "react";
import { BookOpen } from "lucide-react";
import { DataTable, Dialog, Panel, dismissDialog } from "../../components/DashboardUI";
import { money } from "../admin/operations";

function CatalogEditor({ material, saved, close, apply }) {
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const values = { materialCode: material.code };
    if (!removing) {
      values.unitPrice = Number(fields.get("unitPrice"));
      values.deliveryDays = Number(fields.get("deliveryDays"));
    }
    setBusy(true);
    setError("");
    try {
      await apply({ action: removing ? "removeCatalog" : "saveCatalog", values },
        removing ? `${material.name} removed from your catalog.` : `${material.name} saved to your catalog.`);
      close();
    } catch (problem) {
      setError(problem.message || "Could not update your catalog.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title={removing ? "Remove from my catalog?" : saved ? "Edit catalog entry" : "Add to my catalog"} close={() => { if (!busy) close(); }}>
      <form className="ad-detail-body ws-portal-form" onSubmit={submit}>
        <strong>{material.name} · {material.code}</strong>
        {removing ? (
          <p>This removes your saved price and delivery time. Existing offers and purchase orders stay unchanged.</p>
        ) : (
          <div className="ws-portal-form-grid">
            <label>Unit price (EGP / {material.unitOfMeasure})
              <input name="unitPrice" type="number" inputMode="decimal" min="0" step="0.01" required defaultValue={saved?.unitPrice} />
            </label>
            <label>Delivery time (days)
              <input name="deliveryDays" type="number" inputMode="numeric" min="0" step="1" required defaultValue={saved?.deliveryDays} />
              <small>Enter 0 for same-day delivery.</small>
            </label>
          </div>
        )}
        {error && <p className="cl-error" role="alert">{error}</p>}
        <div className="ws-portal-actions-row">
          {saved && !removing && <button type="button" className="ad-secondary" disabled={busy} onClick={() => setRemoving(true)}>Remove entry</button>}
          <button type="button" className="ad-secondary" disabled={busy} onClick={(event) => dismissDialog(event, close)}>Cancel</button>
          <button type="submit" className={removing ? "ad-danger" : "wasla-primary"} disabled={busy}>
            {busy ? "Saving…" : removing ? "Confirm removal" : "Save entry"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export default function SupplierCatalog({ data, apply, reload }) {
  const [editing, setEditing] = useState(null);
  const [query, setQuery] = useState("");
  const byCode = new Map(data.catalog.map((item) => [item.materialCode, item]));
  const rows = data.materials.filter((item) => `${item.code} ${item.name}`.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <>
      <header className="ws-portal-title">
        <div>
          <h1>My catalog</h1>
          <p>Save your prices and delivery times for each material. New offers start with your saved price. Only you can see this list.</p>
        </div>
      </header>
      <Panel title="Material pricing" icon={BookOpen}>
        {data.catalogUnavailable ? (
          <div role="alert">Your catalog could not be loaded. <button type="button" className="ad-secondary" onClick={reload}>Try again</button></div>
        ) : (
          <>
            <div className="sp-catalog-search">
              <input type="search" aria-label="Search materials" placeholder="Search by name or code" value={query} onChange={(event) => setQuery(event.target.value)} />
            </div>
            <DataTable
              headers={["Material", "Unit", "My unit price", "Delivery time", "Action"]}
              rowKeys={rows.map((item) => item.code)}
              rows={rows.map((item) => {
                const saved = byCode.get(item.code);
                return [
                  <>{item.name}<small>{item.code}</small></>,
                  item.unitOfMeasure,
                  saved ? money(saved.unitPrice) : "Not set",
                  saved ? (saved.deliveryDays === 0 ? "Same day" : `${saved.deliveryDays} day${saved.deliveryDays === 1 ? "" : "s"}`) : "—",
                  <button type="button" className="ad-secondary" aria-label={`${saved ? "Edit" : "Add"} ${item.name}`} onClick={() => setEditing(item)}>
                    {saved ? "Edit entry" : "Add price"}
                  </button>,
                ];
              })}
              empty={query ? "No materials match your search." : "No materials are available yet."}
            />
          </>
        )}
      </Panel>
      {editing && <CatalogEditor material={editing} saved={byCode.get(editing.code)} apply={apply} close={() => setEditing(null)} />}
    </>
  );
}
