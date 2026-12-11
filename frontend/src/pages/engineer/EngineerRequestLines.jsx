// A request's materials with the status of each line (Awaiting approval, In transit, Delivered or Shortage).
import { Badge } from "../../components/DashboardUI";
import { requestLineStatus } from "./requestLineStatus";

export default function EngineerRequestLines({ request, unitOf }) {
  return (
    <ul className="ws-cell-lines en-line-status">
      {request.items.map((line) => (
        <li key={line.materialCode}>
          <span>
            {line.materialCode} ({line.quantity} {unitOf(line.materialCode)})
          </span>
          <Badge>{requestLineStatus(line, request.status)}</Badge>
        </li>
      ))}
    </ul>
  );
}
