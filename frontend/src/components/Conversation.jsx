// This conversation view is shared by Admin and Client workspaces.
import { useState } from "react";
import "./Conversation.css";
const timestamp = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

export default function Conversation({ thread, apply }) {
  const [message, setMessage] = useState("");
  const [view, setView] = useState("All");
  const [error, setError] = useState("");
  const [sent, setSent] = useState("");
  const messages = thread.messages.filter((item) => view === "All" || item.receive === (view === "Received"));
  return (
    <div className="cl-conversation">
      <div className="cl-thread-title"><h3>{thread.contact}</h3><small>{thread.role}</small></div>
      <div className="ad-tabs cl-tabs" role="group" aria-label="Message direction">
        {["All", "Received", "Sent"].map((label) => <button key={label} type="button" aria-pressed={view === label} onClick={() => setView(label)}>{label}</button>)}
      </div>
      <ul className="cl-message-list" aria-label="Conversation messages">
        {messages.map((item) => <li key={item.id} data-sent={!item.receive}><small>{item.author} · <time dateTime={item.date}>{timestamp.format(new Date(item.date))}</time></small><p>{item.text}</p></li>)}
      </ul>
      {!messages.length && <p className="cl-muted">No messages in this view.</p>}
      <form className="cl-compose" onSubmit={(event) => {
        event.preventDefault();
        try {
          apply({ action: "message", id: thread.id, values: { text: message } });
          setMessage("");
          setView("All");
          setError("");
          setSent("Message added to this demo conversation.");
        } catch (problem) { setError(problem.message); setSent(""); }
      }}>
        <label htmlFor={"compose-" + thread.id}>Write a message</label>
        <textarea id={"compose-" + thread.id} rows={3} required maxLength={2000} value={message} onChange={(event) => { setMessage(event.target.value); setSent(""); }} />
        {error && <p className="cl-error" role="alert">{error}</p>}
        <button className="ad-primary cl-fit" type="submit">Send message</button>
        {sent && <p role="status" className="cl-feedback">{sent}</p>}
      </form>
    </div>
  );
}
