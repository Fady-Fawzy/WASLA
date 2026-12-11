// These unit tests verify consistent local-date generation and cross-portal display formatting (ISS-08).
import test from "node:test";
import assert from "node:assert/strict";
import {
  addIsoDays,
  formatDueDate,
  upcomingDayText,
  daysBetweenIsoDates,
  formatCalendarParts,
  formatDate,
  formatDateTime,
  localIsoDate,
  toIsoDatePart,
} from "./dateFormat.js";

test("localIsoDate formats local calendar dates without UTC day shift", () => {
  const sample = new Date(2026, 10, 27, 0, 15, 0); // 2026-11-27 00:15 local time
  assert.equal(localIsoDate(0, sample), "2026-11-27");
  assert.equal(localIsoDate(5, sample), "2026-12-02");
  assert.equal(localIsoDate(-2, sample), "2026-11-25");
});

test("toIsoDatePart extracts strict YYYY-MM-DD prefixes safely", () => {
  assert.equal(toIsoDatePart("2026-11-26"), "2026-11-26");
  assert.equal(toIsoDatePart("2026-11-26T14:30:00Z"), "2026-11-26");
  assert.equal(toIsoDatePart("2026-02-30"), null);
  assert.equal(toIsoDatePart("not-a-date"), null);
  assert.equal(toIsoDatePart(null), null);
});

test("an API timestamp shows the viewer's local day, not the UTC day, around midnight", () => {
  // 00:20 local on 10 Dec, sent by the API as a UTC instant (the day before in UTC east of Greenwich).
  const justAfterMidnight = new Date(2026, 11, 10, 0, 20, 0).toISOString();
  assert.equal(toIsoDatePart(justAfterMidnight), "2026-12-10");
  assert.equal(formatDate(justAfterMidnight), "10 Dec 2026");
  const justBeforeMidnight = new Date(2026, 11, 9, 23, 50, 0).toISOString();
  assert.equal(formatDate(justBeforeMidnight), "9 Dec 2026");
  // A plain calendar date is never shifted.
  assert.equal(toIsoDatePart("2026-12-10"), "2026-12-10");
});

test("formatDate renders uniform D MMM YYYY across date-only and ISO timestamp values", () => {
  assert.equal(formatDate("2026-11-26"), "26 Nov 2026");
  assert.equal(formatDate("2026-11-05T14:30:00Z"), "5 Nov 2026");
  assert.equal(formatDate("", "—"), "—");
  assert.equal(formatDate(null, "Pending"), "Pending");
  assert.equal(formatDate("invalid-value"), "—");
});

test("formatDateTime renders readable date and 24-hour time consistently across portals", () => {
  const localTs = new Date(2026, 10, 26, 14, 5, 0).toISOString();
  const formatted = formatDateTime(localTs);
  assert.match(formatted, /^\d{1,2}\s[A-Z][a-z]{2}\s2026,\s\d{2}:\d{2}$/);
  assert.equal(formatDateTime("2026-11-26"), "26 Nov 2026");
  assert.equal(formatDateTime("", "—"), "—");
});

test("formatCalendarParts, daysBetweenIsoDates and addIsoDays handle calendar arithmetic cleanly", () => {
  assert.deepEqual(formatCalendarParts("2026-12-04"), { day: 4, month: "Dec", monthYear: "Dec 2026" });
  assert.deepEqual(formatCalendarParts("bad"), { day: "—", month: "—", monthYear: "—" });
  assert.equal(daysBetweenIsoDates("2026-11-20", "2026-11-27"), 7);
  assert.equal(daysBetweenIsoDates("2026-11-27", "2026-11-20"), -7);
  assert.equal(addIsoDays("2026-11-25T10:00:00Z", 7), "2026-12-02");
  assert.equal(addIsoDays("2026-11-25", 0), "2026-11-25");
});

test("upcomingDayText describes near future dates only", () => {
  assert.equal(upcomingDayText("2026-12-04", "2026-12-04"), "today");
  assert.equal(upcomingDayText("2026-12-05", "2026-12-04"), "tomorrow");
  assert.equal(upcomingDayText("2026-12-11T09:00:00Z", "2026-12-04"), "in 7 days");
  assert.equal(upcomingDayText("2026-12-03", "2026-12-04"), "");
  assert.equal(upcomingDayText("2027-02-01", "2026-12-04"), "");
  assert.equal(upcomingDayText("2026-12-20", "2026-12-04", 10), "");
  assert.equal(upcomingDayText("not a date", "2026-12-04"), "");
  assert.equal(upcomingDayText(null, "2026-12-04"), "");
});

test("formatDueDate adds how soon a near date is and leaves others plain", () => {
  assert.equal(formatDueDate("2026-12-07", "2026-12-04"), "7 Dec 2026 (in 3 days)");
  assert.equal(formatDueDate("2026-11-30", "2026-12-04"), "30 Nov 2026");
  assert.equal(formatDueDate("", "2026-12-04"), "—");
});
