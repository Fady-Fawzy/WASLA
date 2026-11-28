export default function QuotationNextStep({ status, project, expired, superseded, client = false }) {
  let message;
  if (project) message = "Project created. Follow progress in the project workspace.";
  else if (status === "Accepted") message = client ? "WASLA Administration will set up your project." : "Create the project for this accepted quotation.";
  else if (status === "Rejected") message = "Quotation declined. No decision is pending.";
  else if (superseded) message = "Another quotation was accepted for this request.";
  else if (expired) message = "The decision period has ended.";
  else if (status === "Pending") message = client ? "Review the scope and price, then accept or reject this quotation." : "Waiting for the client to review the scope and price.";
  if (!message) return null;
  return <div className="ws-next-step"><strong>Next step</strong><p>{message}</p></div>;
}
