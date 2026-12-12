// Unsent chat messages, kept for this browser tab so leaving a conversation and coming back keeps them.
const PREFIX = "wasla.chatDraft:";

// The portal is part of the key, so two workspaces opened in one tab never share a draft.
function keyFor(threadId) {
  const portal = typeof window === "undefined" ? "app" : window.location.pathname.split("/")[1] || "app";
  return `${PREFIX}${portal}:${threadId}`;
}

export function readChatDraft(threadId) {
  try {
    return sessionStorage.getItem(keyFor(threadId)) ?? "";
  } catch {
    return "";
  }
}

export function writeChatDraft(threadId, text) {
  try {
    if (text) sessionStorage.setItem(keyFor(threadId), text);
    else sessionStorage.removeItem(keyFor(threadId));
  } catch {
    // Storage can be unavailable (private mode, quota); the draft then lives only while the page is open.
  }
}

/** Forgets every unsent message: on sign-out and when the preview switches to another account. */
export function clearChatDrafts() {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(PREFIX)) sessionStorage.removeItem(key);
    }
  } catch {
    // Nothing stored, nothing to clear.
  }
}
