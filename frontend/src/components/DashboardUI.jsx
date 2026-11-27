// These small controls keep the dashboard panels and lists consistent.
import { useEffect, useRef } from "react";
import { ArrowUpRight, X } from "lucide-react";

export function Panel({ id, title, icon: Icon, extra, children, className = "" }) {
  return (
    <section id={id} tabIndex={id ? -1 : undefined} className={"ad-panel " + className}>
      <header className="ad-panel-head">
        <h2>
          {Icon && <Icon size={19} aria-hidden="true" />}
          {title}
        </h2>
        {extra}
      </header>
      {children}
    </section>
  );
}
export function Badge({ children }) {
  const tone = ["High", "On hold", "Open"].includes(children)
    ? "amber"
    : [
          "Verified",
          "Resolved",
          "Approved",
          "Accepted",
          "Received",
          "Completed",
          "In progress",
          "Selected",
        ].includes(children)
      ? "green"
      : "gray";
  return <span className={"ad-badge " + tone}>{children}</span>;
}
export function Select({ label, value, onChange, options }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((v) => (
        <option key={v}>{v}</option>
      ))}
    </select>
  );
}
// Consumers can provide durable domain IDs; legacy cell-array consumers retain their existing API.
export function DataTable({ headers, rows, rowKeys, empty = "No matching records." }) {
  if (!rows.length) return <p className="ad-empty">{empty}</p>;
  return (
    <div className="ad-table-wrap" role="region" aria-label={headers.join(", ")} tabIndex={0}>
      <table role="table">
        <thead role="rowgroup">
          <tr role="row">
            {headers.map((h) => (
              <th key={h} scope="col" role="columnheader">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((row, i) => (
            <tr key={rowKeys?.[i] ?? i} role="row">
              {row.map((value, j) => (
                <td key={j} role="cell">
                  <span className="ad-cell-label" aria-hidden="true">{headers[j]}</span>
                  <div className="ad-cell-value">{value}</div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function OpenLink({ children, onClick }) {
  return (
    <button type="button" className="ad-link" onClick={onClick}>
      {children}
      <ArrowUpRight size={14} aria-hidden="true" />
    </button>
  );
}
export function Facts({ values }) {
  return (
    <dl className="ad-facts">
      {Object.entries(values).map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
export function Progress({ value }) {
  return (
    <div className="ad-progress">
      <progress max="100" value={value} aria-label="Project completion" />
      <span>{value}%</span>
    </div>
  );
}
export function Dialog({ title, close, children, drawer = false, customHeader = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    document.documentElement.classList.add("ws-dialog-open");
    return () => {
      el.close();
      if (!document.querySelector("dialog[open]")) document.documentElement.classList.remove("ws-dialog-open");
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={drawer ? "ad-drawer" : "ad-modal"}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const b = e.currentTarget.getBoundingClientRect();
          if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
            close();
        }
      }}
    >
      {!customHeader && (
        <header className="ad-dialog-head">
          <h2>{title}</h2>
          <button className="ad-icon" aria-label="Close dialog" onClick={close}>
            <X size={20} />
          </button>
        </header>
      )}
      {children}
    </dialog>
  );
}
