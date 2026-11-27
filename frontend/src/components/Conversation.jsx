// This conversation view renders counterparty message threads with required SQL message subjects.
import { useEffect, useState } from "react";
import "./Conversation.css";

const timestamp = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

function formatMessageTime(value) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? String(value ?? "") : timestamp.format(parsed);
}

export default function Conversation({ thread, apply, feedbackCopy = "Message recorded." }) {
  const defaultSubject = String(thread.title ?? thread.subject ?? "General inquiry").slice(0, 255);
  const [subject, setSubject] = useState(defaultSubject);
  const [message, setMessage] = useState("");
  const [view, setView] = useState("All");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState("");

  useEffect(() => {
    setSubject(String(thread.title ?? thread.subject ?? "General inquiry").slice(0, 255));
    setMessage("");
    setError("");
    setSent("");
  }, [thread.id, thread.title, thread.subject]);

  const messages = (thread.messages ?? []).filter((item) => view === "All" || item.receive === (view === "Received"));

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
      <div className="cl-thread-title">
        <h3>{thread.contact}</h3>
        <small>{thread.role}</small>
      </div>
      <div className="ad-tabs cl-tabs" role="group" aria-label="Message direction">
        {["All", "Received", "Sent"].map((label) => (
          <button key={label} type="button" aria-pressed={view === label} onClick={() => setView(label)}>
            {label}
          </button>
        ))}
      </div>
      <ul className="cl-message-list" aria-label="Conversation messages">
        {messages.map((item) => (
          <li key={item.id} data-sent={!item.receive}>
            <small>
              {item.author}
              {item.subject ? ` · ${item.subject}` : ""} ·{" "}
              <time dateTime={item.date}>{formatMessageTime(item.date)}</time>
            </small>
            <p>{item.text}</p>
          </li>
        ))}
      </ul>
      {!messages.length && <p className="cl-muted">No messages in this view.</p>}
      <form className="cl-compose" onSubmit={handleSubmit}>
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
        <label htmlFor={"compose-" + thread.id}>Write a message</label>
        <textarea
          id={"compose-" + thread.id}
          rows={3}
          required
          maxLength={2000}
          disabled={sending}
          value={message}
          onChange={(event) => {
            setMessage(event.target.value);
            setSent("");
          }}
        />
        {error && <p className="cl-error" role="alert">{error}</p>}
        <button className="ad-primary cl-fit" type="submit" disabled={sending}>
          {sending ? "Sending…" : "Send message"}
        </button>
        {sent && <p role="status" className="cl-feedback">{sent}</p>}
      </form>
    </div>
  );
}
