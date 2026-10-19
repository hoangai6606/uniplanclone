import { addDays } from "./date.js";

const esc = text => String(text).replace(/([,;\\])/g, "\\$1").replace(/\n/g, "\\n");

/** events: [{ id, title, date, description }] */
export function buildICS(events) {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const body = events.map(e => [
    "BEGIN:VEVENT",
    `UID:${e.id}@uniplan`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${e.date.replace(/-/g, "")}`,
    `DTEND;VALUE=DATE:${addDays(e.date, 1).replace(/-/g, "")}`,
    `SUMMARY:${esc(e.title)}`,
    e.description ? `DESCRIPTION:${esc(e.description)}` : null,
    "END:VEVENT"
  ].filter(Boolean).join("\r\n"));
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//UniPlan//VI", "CALSCALE:GREGORIAN", ...body, "END:VCALENDAR"].join("\r\n");
}
