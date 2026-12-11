// Shared calendar-date and timestamp formatting helpers for all WASLA workspaces.
// Stored ISO date ("YYYY-MM-DD") and ISO datetime strings remain untouched.

const ISO_DATE_PREFIX = /^(\d{4})-(\d{2})-(\d{2})/;

const DATE_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const MONTH_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  month: "short",
  timeZone: "UTC",
});

const MONTH_YEAR_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const DATETIME_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
});

export function localIsoDate(offsetDays = 0, now = new Date()) {
  const date = new Date(now.getTime());
  date.setDate(date.getDate() + Number(offsetDays || 0));
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

/** An ISO instant: a date and time with a zone ("Z" or "+02:00"), as the API sends timestamps. */
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/i;

/**
 * The calendar day of a value, "YYYY-MM-DD". A plain date is kept as it is; an instant is read in
 * the viewer's time zone, so a request sent at 00:20 Cairo time (22:20 UTC the day before) shows
 * the day it was sent there, not the UTC day.
 */
export function toIsoDatePart(value) {
  if (value == null) return null;
  let raw = String(value).trim();
  if (!raw) return null;
  if (ISO_INSTANT.test(raw)) {
    const instant = new Date(raw);
    if (Number.isFinite(instant.getTime())) raw = localIsoDate(0, instant);
  }
  const match = ISO_DATE_PREFIX.exec(raw);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    !Number.isFinite(check.getTime()) ||
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return `${match[1]}-${match[2]}-${match[3]}`;
}

function toUtcCalendarDate(value) {
  const part = toIsoDatePart(value);
  if (!part) return null;
  const [y, m, d] = part.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function formatDate(value, fallback = "—") {
  const utcDate = toUtcCalendarDate(value);
  if (!utcDate) return fallback;
  return DATE_FORMATTER.format(utcDate);
}

export function formatDateTime(value, fallback = "—") {
  if (value == null) return fallback;
  const raw = String(value).trim();
  if (!raw) return fallback;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return formatDate(raw, fallback);
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    return formatDate(raw, fallback);
  }
  return DATETIME_FORMATTER.format(parsed);
}

export function formatCalendarParts(value) {
  const utcDate = toUtcCalendarDate(value);
  if (!utcDate) return { day: "—", month: "—", monthYear: "—" };
  return {
    day: utcDate.getUTCDate(),
    month: MONTH_FORMATTER.format(utcDate),
    monthYear: MONTH_YEAR_FORMATTER.format(utcDate),
  };
}

export function daysBetweenIsoDates(fromValue, toValue) {
  const fromDate = toUtcCalendarDate(fromValue);
  const toDate = toUtcCalendarDate(toValue);
  if (!fromDate || !toDate) return 0;
  return Math.round((toDate.getTime() - fromDate.getTime()) / 86400000);
}

export function addIsoDays(isoDate, days) {
  const utcDate = toUtcCalendarDate(isoDate);
  if (!utcDate) return null;
  const next = new Date(
    Date.UTC(
      utcDate.getUTCFullYear(),
      utcDate.getUTCMonth(),
      utcDate.getUTCDate() + Number(days || 0),
    ),
  );
  return Number.isFinite(next.getTime()) && next.getUTCFullYear() <= 9999
    ? next.toISOString().slice(0, 10)
    : null;
}

/**
 * How far an upcoming date is from today, in words ("today", "tomorrow", "in 5 days").
 * Only dates from today up to `within` days ahead are described; past dates, far-off dates and
 * invalid values return "" so callers show the plain date alone.
 */
export function upcomingDayText(value, today = localIsoDate(), within = 30) {
  if (!toIsoDatePart(value) || !toIsoDatePart(today)) return "";
  const days = daysBetweenIsoDates(today, value);
  if (days < 0 || days > within) return "";
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  return `in ${days} days`;
}

/** A date for running text, with how soon it is when that is near: "7 Dec 2026 (in 3 days)". */
export function formatDueDate(value, today = localIsoDate(), fallback = "—") {
  const date = formatDate(value, fallback);
  const soon = upcomingDayText(value, today);
  return soon ? `${date} (${soon})` : date;
}
