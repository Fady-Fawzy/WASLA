// This file applies local client actions and filters demo records by account.
import { day } from "../admin/demoData.js";
import { requestTypes } from "./demoData.js";

export const demoPolicy = {
  requestEditable: (record) => record.status === "Pending" && record.editable,
  inspectionRequest: (record) => record.status !== "Cancelled",
  inspectionDateChange: (record) => record.status === "Scheduled" && record.canReschedule,
  quoteDecision: (record) => record.status === "Pending" && record.canRespond,
};

const collections = ["requests", "inspections", "quotes", "projects", "payments", "conversations", "complaints", "notifications"];

export function clientView(state, clientId) {
  return Object.fromEntries(collections.map((key) => [key, state[key].filter((record) => record.clientId === clientId)]));
}

function required(value, message) {
  if (typeof value !== "string" || !value.trim()) throw Error(message);
  return value.trim();
}

function requireDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value))) throw Error("Enter a valid date.");
  if (new Date(value).toISOString().slice(0, 10) !== value) throw Error("Enter a valid date.");
  return value;
}

const activityForAction = {
  saveRequest: ["requests", "Request submitted", "Request updated"],
  cancelRequest: ["requests", "Request cancelled"],
  inspection: ["inspections", "Inspection date requested", "Inspection date change requested"],
  confirmInspection: ["inspections", "Site visit confirmed"],
  quote: ["quotes", "Quotation updated"],
  payment: ["payments", "Payment proof submitted"],
  message: ["messages", "Message sent"],
  complaint: ["complaints", "Complaint submitted"],
};

export function updateDemo(state, clientId, command) {
  const next = applyAction(state, clientId, command);
  const activity = activityForAction[command.action];
  if (!activity) return next;

  const [kind, defaultTitle, editTitle] = activity;
  const collection = kind === "messages" ? "conversations" : kind;
  const record = command.id ? next[collection].find((item) => item.id === command.id) : next[collection][0];
  const title = command.id && editTitle ? editTitle : defaultTitle;
  return {
    ...next,
    notifications: [
      { id: "CN-" + (200 + next.notifications.length), clientId, kind, recordId: record.id,
        title: title + " · " + (record.title ?? record.reference), date: day(), unread: false },
      ...next.notifications,
    ],
  };
}

function applyAction(state, clientId, { action, id, values = {}, decision }) {
  function find(key, recordId = id) {
    const record = state[key].find((item) => item.id === recordId && item.clientId === clientId);
    if (!record) throw Error("This record is unavailable in your demo workspace.");
    return record;
  }
  function replace(key, record, changes) {
    return { ...state, [key]: state[key].map((item) => item === record ? { ...item, ...changes } : item) };
  }
  function add(key, prefix, record) {
    const recordId = prefix + "-" + (200 + state[key].length);
    return { ...state, [key]: [{ ...record, id: recordId, clientId }, ...state[key]] };
  }

  switch (action) {
    case "saveRequest": {
      const { type, area, notes, attachment } = values;
      if (!requestTypes.includes(type)) throw Error("Choose a request type.");
      const description = required(values.description, "Describe the work you need.");
      const location = required(values.location, "Enter the requested location.");
      const changes = { type, description, location, area, notes, attachment };
      if (id) {
        const record = find("requests");
        if (!demoPolicy.requestEditable(record)) throw Error("This request is no longer editable.");
        return replace("requests", record, changes);
      }
      const title = description.split("\n")[0];
      return add("requests", "CR", { ...changes, title: title.length > 56 ? title.slice(0, 53) + "…" : title,
        status: "Pending", date: day(), editable: true });
    }
    case "cancelRequest": {
      const record = find("requests");
      if (!demoPolicy.requestEditable(record)) throw Error("This request is no longer eligible for cancellation.");
      return replace("requests", record, { status: "Cancelled", editable: false });
    }
    case "inspection": {
      const desiredDate = requireDate(values.desiredDate);
      if (id) {
        const record = find("inspections");
        if (!demoPolicy.inspectionDateChange(record)) throw Error("A date change is unavailable for this inspection.");
        return replace("inspections", record, { desiredDate });
      }
      const request = find("requests", values.requestId);
      if (!demoPolicy.inspectionRequest(request)) throw Error("Choose an active work request.");
      return add("inspections", "CI", { title: request.title, requestId: request.id, status: "Pending", date: day(),
        desiredDate, location: request.location });
    }
    case "confirmInspection": {
      const inspection = find("inspections");
      if (!inspection.needsConfirmation || inspection.status !== "Scheduled") throw Error("This visit does not need confirmation.");
      return replace("inspections", inspection, { needsConfirmation: false, confirmed: true });
    }
    case "quote": {
      const quote = find("quotes");
      if (!demoPolicy.quoteDecision(quote) || !["Accepted", "Rejected", "Changes requested"].includes(decision)) {
        throw Error("This quotation is unavailable for a decision.");
      }
      const revisionNote = decision === "Changes requested" ? required(values.note, "Describe the requested changes.") : undefined;
      return replace("quotes", quote, { status: decision, canRespond: false, revisionNote });
    }
    case "payment": {
      const { projectId, date, attachment } = values;
      find("projects", projectId);
      const amount = Number(values.amount);
      if (!Number.isFinite(amount) || amount <= 0) throw Error("Enter a positive payment amount.");
      if (!attachment || (typeof attachment !== "string" && !attachment.name)) throw Error("Attach payment proof.");
      const reference = required(values.reference, "Enter the transaction reference.");
      return add("payments", "PAY", { projectId, amount, date: requireDate(date), reference, attachment, status: "Pending" });
    }
    case "message": {
      const thread = find("conversations");
      const text = required(values.text, "Write a message.");
      const message = { id: thread.id + "-" + thread.messages.length, author: "You", receive: false, date: new Date().toISOString(), text };
      return replace("conversations", thread, { messages: [...thread.messages, message] });
    }
    case "complaint": {
      const title = required(values.title, "Enter a subject.");
      const description = required(values.description, "Describe your complaint.");
      return add("complaints", "CC", { title, description, status: "Open", date: day() });
    }
    case "notification": {
      const record = find("notifications");
      return replace("notifications", record, { unread: false });
    }
    case "notifications":
      return { ...state, notifications: state.notifications.map((notice) => notice.clientId === clientId ? { ...notice, unread: false } : notice) };
    case "preferences":
      return { ...state, preferences: { ...state.preferences, [clientId]: values } };
    default:
      throw Error("This action is unavailable.");
  }
}
