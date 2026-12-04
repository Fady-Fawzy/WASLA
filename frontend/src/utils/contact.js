// Turns a displayed email address or phone number into a link a phone can act on (write / call).

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[\d\s().-]{6,}$/;

/**
 * kind: "email" or "phone". Returns a mailto:/tel: href, or null when the value isn't one
 * (empty, "—", free text), so callers show it as plain text.
 */
export function contactHref(kind, value) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (kind === "email" && EMAIL.test(text)) return `mailto:${text}`;
  if (kind === "phone" && PHONE.test(text) && (text.match(/\d/g) ?? []).length >= 6) {
    return `tel:${text.replace(/[^\d+]/g, "")}`;
  }
  return null;
}

/** Which kind of contact a fact's label names ("Client email" → "email"), if any. */
export function contactKindOf(label) {
  const name = String(label).toLowerCase();
  if (/\be-?mail\b/.test(name)) return "email";
  if (/\b(phone|mobile|tel)\b/.test(name)) return "phone";
  return null;
}
