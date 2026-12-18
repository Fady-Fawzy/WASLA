// This conversation view renders counterparty message threads with a Messenger-style layout and required SQL message subjects.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { m, useReducedMotion } from "motion/react";
import { EASE_OUT, staggerDelay } from "../utils/motion";
import { Mail, SendHorizontal, Sparkles } from "lucide-react";
import { Panel, Select, TabButton, nudgeInvalidField } from "./DashboardUI";
import { formatDateTime } from "../utils/dateFormat";
import { readChatDraft, writeChatDraft } from "../utils/chatDrafts";
import "./Conversation.css";

// On touch screens there is no Shift+Enter or physical Enter key to mention; the return key is labelled Send instead.
const TOUCH = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;

const QUICK_REPLIES = [
  "Confirmed, thank you.",
  "Please share a quick status update.",
  "Ready for site review.",
];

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
  const reduced = useReducedMotion();
  const filterGroupId = useId();
  const defaultSubject = String(thread.title ?? thread.subject ?? "General inquiry").slice(0, 255);
  const [subject, setSubject] = useState(defaultSubject);
  // What was typed and not sent comes back after leaving the page or switching conversations.
  const [message, setMessage] = useState(() => readChatDraft(thread.id));
  const [view, setView] = useState("All");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState("");
  const stageRef = useRef(null);
  const textareaRef = useRef(null);
  // Only the first paint of the thread is staggered; a message sent later appears at once.
  const staggerRef = useRef(true);
  useEffect(() => {
    staggerRef.current = false;
  }, []);

  useEffect(() => {
    setSubject(String(thread.title ?? thread.subject ?? "General inquiry").slice(0, 255));
    setMessage(readChatDraft(thread.id));
    setError("");
    setSent("");
  }, [thread.id]);

  function updateMessage(text) {
    setMessage(text);
    writeChatDraft(thread.id, text);
  }

  // A quick reply goes in where the cursor is, beside what was already typed. The browser's own insert
  // keeps Ctrl+Z working, so the earlier text can always be brought back.
  function insertQuickReply(snippet) {
    setSent("");
    setError("");
    const el = textareaRef.current;
    if (!el) {
      updateMessage(snippet);
      return;
    }
    el.focus();
    const { selectionStart: start, selectionEnd: end, value } = el;
    const before = value.slice(0, start);
    const after = value.slice(end);
    const text = (before && !/\s$/.test(before) ? " " : "") + snippet + (after && !/^\s/.test(after) ? " " : "");
    if (!document.execCommand?.("insertText", false, text)) {
      updateMessage((before + text + after).slice(0, 2000));
    }
  }

  useEffect(() => {
    setSubject(String(thread.title ?? thread.subject ?? "General inquiry").slice(0, 255));
  }, [thread.title, thread.subject]);

  const inboundOffset = typeof document !== "undefined" && document.documentElement.dir === "rtl" ? 16 : -16;
  // Messages already in the thread (including ones hidden by the Sent / Received filter) are not "new".
  const knownIds = useRef({ threadId: thread.id, ids: new Set((thread.messages ?? []).map((item) => item.id)) });
  if (knownIds.current.threadId !== thread.id) {
    knownIds.current = { threadId: thread.id, ids: new Set((thread.messages ?? []).map((item) => item.id)) };
  }
  useEffect(() => {
    for (const item of thread.messages ?? []) knownIds.current.ids.add(item.id);
  });
  const messages = useMemo(
    () => (thread.messages ?? []).filter((item) => view === "All" || item.receive === (view === "Received")),
    [thread.messages, view],
  );

  // Opening a thread jumps to the latest message; a new message in the open thread is followed smoothly.
  const scrolledThread = useRef(null);
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const sameThread = scrolledThread.current === thread.id;
    scrolledThread.current = thread.id;
    el.scrollTo({ top: el.scrollHeight, behavior: sameThread && !reduced ? "smooth" : "auto" });
  }, [thread.id, messages.length, reduced]);

  // The list is rebuilt only when the messages or the filter change, not on every key typed below it.
  // On opening, only the latest few messages rise in; older ones are already in place above the fold.
  const messageList = useMemo(() => (
    <ul className="cl-message-list" aria-label="Conversation messages">
      {messages.map((item, idx) => (
        <m.li
          key={item.id}
          data-sent={!item.receive}
          // Your messages rise from the compose bar; replies come in from the other person's side.
          initial={
            reduced
              ? false
              : staggerRef.current && idx < messages.length - 8
                ? false
                : staggerRef.current || knownIds.current.ids.has(item.id)
                ? { opacity: 0, y: 6, x: 0, scale: 1 }
                : item.receive
                  ? { opacity: 0, y: 0, x: inboundOffset, scale: 1 }
                  : { opacity: 0, y: 28, x: 0, scale: 0.94 }
          }
          animate={{ opacity: 1, y: 0, x: 0, scale: 1 }}
          transition={
            reduced
              ? { duration: 0 }
              : { duration: 0.22, delay: staggerRef.current ? staggerDelay(Math.max(0, idx - (messages.length - 8)), 0.03) : 0, ease: EASE_OUT }
          }
        >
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
        </m.li>

      ))}
    </ul>
    // eslint-disable-next-line react-hooks/exhaustive-deps -- staggerRef/knownIds only shape a row's first frame.
  ), [messages, reduced, inboundOffset]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    const sentThreadId = thread.id;
    try {
      await apply({
        action: "message",
        id: sentThreadId,
        values: { subject: subject.trim(), text: message },
      });
      writeChatDraft(sentThreadId, "");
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
              <TabButton
                key={label}
                active={view === label}
                layoutId={`chat-filter-${filterGroupId}`}
                variant="pill"
                onClick={() => setView(label)}
              >
                {label}
              </TabButton>
            ))}
          </div>
        </div>
      </header>

      <div className="ws-chat-stage" ref={stageRef}>
        {messageList}
        {!messages.length && <p className="ad-empty ws-chat-empty">No messages in this view.</p>}
      </div>

      <form className="cl-compose" onSubmit={handleSubmit} onInvalidCapture={(event) => nudgeInvalidField(event.target)}>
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
        <div className="ws-quick-replies" aria-label="Quick replies">
          {QUICK_REPLIES.map((snippet) => (
            <button
              key={snippet}
              type="button"
              className="ws-quick-reply-chip"
              disabled={sending}
              onClick={() => insertQuickReply(snippet)}
            >
              <Sparkles size={12} aria-hidden="true" />
              {snippet}
            </button>
          ))}
        </div>
        <div className="ws-compose-bar">
          <label className="ad-sr" htmlFor={"compose-" + thread.id}>Write a message</label>
          <textarea
            ref={textareaRef}
            id={"compose-" + thread.id}
            rows={1}
            required
            maxLength={2000}
            disabled={sending}
            placeholder={TOUCH ? "Write a message…" : "Write a message… (Enter to send)"}
            enterKeyHint="send"
            value={message}
            onChange={(event) => {
              updateMessage(event.target.value);
              setSent("");
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <button className="wasla-primary ws-compose-send" type="submit" disabled={sending}>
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
