// The sidebar destinations reuse overview data for focused local views.
import { clients, suppliers, staff, materials, tasks, warehouse } from "./demoData";
import { available, dateText, profiles, siteName } from "./operations";
import {
  Projects,
  StaffDirectory,
  Finance,
  Inventory,
} from "./OverviewPanels";
import { CompanyRequests, SupplierOffers, Complaints, MessageInbox } from "./FocusedModules";
import Reports from "./Reports";
import { DataTable, OpenLink, Panel } from "../../components/DashboardUI";
import { ReviewQueue } from "./Reviews";

export function Module({ name, db, open, profile, command }) {
  const kind = {
    "Work Requests": "work",
    "Job Applications": "job",
    "Material Transfers": "transfer",
    "Material Surplus": "surplus",
  };
  if (kind[name])
    return <ReviewQueue key={name} records={db.records.filter((r) => r.kind === kind[name])} open={open} />;
  if (name === "Projects") return <Projects db={db} open={open} />;
  if (name === "Staff") return <StaffDirectory open={open} />;
  if (name === "Payments") return <Finance db={db} open={open} />;
  if (name === "Company Material Requests") return <CompanyRequests db={db} open={open} />;
  if (name === "Supplier Offers") return <SupplierOffers db={db} open={open} />;
  if (name === "Complaints") return <Complaints db={db} open={open} />;
  if (name === "Messages") return <MessageInbox db={db} open={open} profile={profile} command={command} />;
  if (name === "Reports") return <Reports db={db} />;
  if (name === "Project Material Requests") return <Inventory db={db} open={open} />;
  let headers, rows;
  switch (name) {
    case "Clients":
      headers = ["Client", "Type", "Contact"];
      rows = clients.map((c) => [
        <OpenLink onClick={() => open("client", c.name)}>{c.name}</OpenLink>,
        c.type,
        c.email,
      ]);
      break;
    case "Suppliers":
      return (
        <>
          <Panel title="Supplier directory">
            <DataTable
              headers={["Supplier", "Contact", "Material code"]}
              rows={suppliers.map((s) => [
                <OpenLink onClick={() => open("supplier", s.name)}>{s.name}</OpenLink>,
                s.contact,
                s.code,
              ])}
            />
          </Panel>
          <ReviewQueue records={db.records.filter((r) => r.kind === "registration")} open={open} />
        </>
      );
    case "Materials":
      headers = ["Material", "Code", "Unit"];
      rows = materials.map((m) => [
        <OpenLink onClick={() => open("material", m.code)}>{m.name}</OpenLink>,
        m.code,
        m.unit,
      ]);
      break;
    case "Warehouses":
    case "Project Stock":
      headers = ["Location", "Material", "Available", "Reserved"];
      rows = db.stocks
        .filter((s) => (s.site === warehouse) === (name === "Warehouses"))
        .map((s) => [
          siteName(db, s.site),
          <OpenLink onClick={() => open("material", s.code)}>{s.code}</OpenLink>,
          available(s),
          s.reserved,
        ]);
      break;
    case "Site Inspections":
      headers = ["Inspection / location", "Assigned engineer"];
      rows = staff.filter((s) => s.inspection).map((s) => [s.inspection, s.name]);
      break;
    case "Tasks & Assignments":
      headers = ["Task", "Project", "Supervisor", "Worker", "Assigned", "Due"];
      rows = tasks.map((t) => [
        t.name,
        siteName(db, t.project),
        t.supervisor,
        t.worker,
        dateText(t.assigned),
        dateText(t.due),
      ]);
      break;
    case "Quotations":
      headers = ["Quotation", "Project brief", "Client", "Status", "Project"];
      rows = db.quotations.map((q) => [
        <OpenLink onClick={() => open("quotation", q.id)}>{q.id}</OpenLink>,
        q.name,
        q.client,
        q.status,
        q.project ?? "Awaiting creation",
      ]);
      break;
    case "User Accounts & Permissions":
      headers = ["Demo profile", "Responsibility", "Visible groups"];
      rows = Object.values(profiles).map((p) => [p.name, p.role, p.groups?.join(", ") ?? "Full workspace"]);
      break;
    default:
      return (
        <Panel title="Page unavailable">
          <p className="ad-empty">Choose a section from the sidebar.</p>
        </Panel>
      );
  }
  return (
    <Panel title={name}>
      <DataTable headers={headers} rows={rows} />
    </Panel>
  );
}
