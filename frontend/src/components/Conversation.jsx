// This conversation view renders counterparty message threads with a Messenger-style layout and required SQL message subjects.
import { useEffect, useRef, useState } from "react";
import { Mail, SendHorizontal } from "lucide-react";
import { Panel, Select } from "./DashboardUI";
import { formatDateTime } from "../utils/dateFormat";
import "./Conversation.css";

function formatMessageTime(value) {
  return formatDateTime(value, String(value ?? ""));
}

export function initialsOf(name) {
  const parts = String(name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function ContactThreads({
  title = "Direct contacts",
  conversations = [],
  activeId,
  onSelect,
  pickerClass = "ws-portal-thread-picker",
  listClass = "ws-portal-threads",
  emptyText = "No direct messages yet.",
}) {
  const active = conversations.some((item) => item.id === activeId) ? activeId : conversations[0]?.id ?? "";

  return (
    <Panel title={title} icon={Mail} className="ws-contacts-panel">
      {conversations.length > 0 && (
        <Select
          className={pickerClass}
          label="Choose conversation"
          value={active}
          options={conversations.map((item) => ({ value: item.id, label: `${item.contact} · ${item.title}` }))}
          onChange={onSelect}
        />
      )}
      <ul className={listClass}>
        {conversations.map((item) => {
          const latest = item.messages?.[item.messages.length - 1];
          return (
            <li key={item.id}>
              <button type="button" className="ws-thread-btn" aria-pressed={item.id === active} onClick={() => onSelect(item.id)}>
                <span className="ws-thread-avatar" aria-hidden="true">{initialsOf(item.contact)}</span>
                <span className="ws-thread-meta">
                  <span className="ws-thread-top">
                    <b>{item.contact}</b>
                    {latest?.date && <time dateTime={latest.date}>{formatMessageTime(latest.date).split(",")[0]}</time>}
                  </span>
                  <small className="ws-thread-preview">{latest?.text ?? item.title}</small>
                  <span className="ws-thread-role">{item.role}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {!conversations.length && <p className="ad-empty">{emptyText}</p>}
    </Panel>
  );
}

export default function Conversation({ thread, apply, extra, feedbackCopy = "Message recorded." }) {
  const defaultSubject = String(thread.title ?? thread.subject ?? "General inquiry").slice(0, 255);
  const [subject, setSubject] = useState(defaultSubject);
  const [message, setMessage] = useState("");
  const [view, setView] = useState("All");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState("");
  const stageRef = useRef(null);

  useEffect(() => {
    setSubject(String(thread.title ?? thread.subject ?? "General inquiry").slice(0, 255));
    setMessage("");
    setError("");
    setSent("");
  }, [thread.id, thread.title, thread.subject]);

  const messages = (thread.messages ?? []).filter((item) => view === "All" || item.receive === (view === "Received"));

  useEffect(() => {
    const el = stageRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [thread.id, messages.length]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    try {
      await apply({
        action: "message",
        id: thread.id,
        values: { subject: subject.trim(), text: message },
      });
      setMessage("");
      setView("All");
      setError("");
      setSent(feedbackCopy);
    } catch (problem) {
      setError(problem?.message || "Unable to send message.");
      setSent("");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="cl-conversation">
      <header className="ws-chat-head">
        <div className="ws-chat-contact">
          <span className="ws-chat-avatar" aria-hidden="true">{initialsOf(thread.contact)}</span>
          <div>
            <h3>{thread.contact}</h3>
            <small>{thread.title && thread.title !== thread.role ? `${thread.title} · ${thread.role}` : thread.role}</small>
          </div>
        </div>
        <div className="ws-chat-head-actions">
          {extra}
          <div className="ws-chat-filter" role="group" aria-label="Message direction">
            {["All", "Received", "Sent"].map((label) => (
              <button key={label} type="button" aria-pressed={view === label} onClick={() => setView(label)}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="ws-chat-stage" ref={stageRef}>
        <ul className="cl-message-list" aria-label="Conversation messages">
          {messages.map((item) => (
            <li key={item.id} data-sent={!item.receive}>
              {item.receive && (
                <span className="ws-msg-avatar" aria-hidden="true">{initialsOf(item.author)}</span>
              )}
              <div className="ws-msg-bubble">
                {item.subject && <span className="ws-msg-subject">{item.subject}</span>}
                <p>{item.text}</p>
                <small className="ws-msg-meta">
                  {item.author} · <time dateTime={item.date}>{formatMessageTime(item.date)}</time>
                </small>
              </div>
            </li>
          ))}
        </ul>
        {!messages.length && <p className="ad-empty ws-chat-empty">No messages in this view.</p>}
      </div>

      <form className="cl-compose" onSubmit={handleSubmit}>
        <div className="ws-compose-subject">
          <label htmlFor={"subject-" + thread.id}>Subject</label>
          <input
            id={"subject-" + thread.id}
            name="subject"
            type="text"
            required
            maxLength={255}
            disabled={sending}
            value={subject}
            onChange={(event) => {
              setSubject(event.target.value);
              setSent("");
            }}
          />
        </div>
        <div className="ws-compose-bar">
          <label className="ad-sr" htmlFor={"compose-" + thread.id}>Write a message</label>
          <textarea
            id={"compose-" + thread.id}
            rows={1}
            required
            maxLength={2000}
            disabled={sending}
            placeholder="Write a message… (Enter to send)"
            value={message}
            onChange={(event) => {
              setMessage(event.target.value);
              setSent("");
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <button className="ad-primary ws-compose-send" type="submit" disabled={sending}>
            <SendHorizontal size={16} aria-hidden="true" />
            <span>{sending ? "Sending…" : "Send"}</span>
          </button>
        </div>
        {error && <p className="cl-error" role="alert">{error}</p>}
        {sent && <p role="status" className="cl-feedback">{sent}</p>}
      </form>
    </div>
  );
}
