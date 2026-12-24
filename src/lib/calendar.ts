/**
 * Pure helpers for the invitation's "Save the date" action.
 *
 * The result is a standard iCalendar (.ics) payload: browsers and phones
 * recognize it as a calendar event and offer to add it to the guest's own
 * calendar (Apple Calendar, Google Calendar, Outlook, ...). No React,
 * Next or Prisma imports here so the formatting is unit-testable.
 */

export interface CalendarEventInput {
  title: string;
  /** Invitation date, as written by the date input: `YYYY-MM-DD`. */
  date: string;
  /** Optional invitation time (`HH:MM` or `HH:MM:SS`). Blank = all-day event. */
  time?: string | null;
  venue?: string | null;
  description?: string | null;
  url?: string | null;
}

export interface CalendarEvent extends Required<Omit<CalendarEventInput, "time">> {
  allDay: boolean;
  /** `YYYYMMDD` for all-day events, `YYYYMMDDTHHMMSS` (floating local) otherwise. */
  start: string;
  /** Exclusive end, same shape as `start`. */
  end: string;
  time: string;
}

/** Placeholder length of a timed invitation event (no end is stored on an invitation). */
export const CALENDAR_EVENT_DURATION_HOURS = 6;

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/;

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function formatBasicDate(d: Date): string {
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
}

function formatBasicDateTime(d: Date): string {
  return `${formatBasicDate(d)}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`;
}

function slugForUid(title: string): string {
  return (
    title
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "invitation"
  );
}

/**
 * Turn the invitation's date/time fields into a calendar event, or `null`
 * when the date is missing/invalid (nothing sensible can be saved then).
 * A blank time makes an all-day event on the invitation date; a timed
 * event blocks the following {@link CALENDAR_EVENT_DURATION_HOURS} hours.
 */
export function buildCalendarEvent(
  input: CalendarEventInput
): CalendarEvent | null {
  const dateMatch = DATE_RE.exec((input.date ?? "").trim());
  if (!dateMatch) return null;
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const base = new Date(Date.UTC(year, month - 1, day));
  if (
    base.getUTCFullYear() !== year ||
    base.getUTCMonth() !== month - 1 ||
    base.getUTCDate() !== day
  ) {
    return null;
  }

  const timeRaw = (input.time ?? "").trim();
  let allDay = true;
  let start: string;
  let end: string;
  let time = "";

  if (timeRaw) {
    const timeMatch = TIME_RE.exec(timeRaw);
    if (!timeMatch) return null;
    const hours = Number(timeMatch[1]);
    const minutes = Number(timeMatch[2]);
    const seconds = Number(timeMatch[3] ?? "0");
    if (hours > 23 || minutes > 59 || seconds > 59) return null;
    allDay = false;
    time = `${pad(hours)}:${pad(minutes)}`;
    start = formatBasicDateTime(
      new Date(Date.UTC(year, month - 1, day, hours, minutes, seconds))
    );
    end = formatBasicDateTime(
      new Date(
        Date.UTC(
          year,
          month - 1,
          day,
          hours + CALENDAR_EVENT_DURATION_HOURS,
          minutes,
          seconds
        )
      )
    );
  } else {
    start = formatBasicDate(base);
    end = formatBasicDate(new Date(Date.UTC(year, month - 1, day + 1)));
  }

  return {
    title: input.title.trim(),
    date: input.date.trim(),
    time,
    venue: (input.venue ?? "").trim(),
    description: (input.description ?? "").trim(),
    url: (input.url ?? "").trim(),
    allDay,
    start,
    end,
  };
}

/** Escape one iCalendar text value (RFC 5545 §3.3.11). */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/** Fold long content lines at 75 octets with a leading-space continuation (RFC 5545 §3.1). */
function foldLine(line: string): string {
  const chars = Array.from(line);
  if (chars.length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  let budget = 75;
  for (const ch of chars) {
    const octets = new TextEncoder().encode(ch).length;
    if (octets > budget) {
      parts.push(current);
      current = " " + ch;
      budget = 75 - 1 - octets;
    } else {
      current += ch;
      budget -= octets;
    }
  }
  if (current) parts.push(current);
  return parts.join("\r\n");
}

function formatProperty(name: string, value: string): string {
  return foldLine(`${name}:${value}`);
}

/**
 * Serialize the event as a complete iCalendar document (CRLF line endings).
 * `now` is injectable so tests can pin DTSTAMP.
 */
export function buildIcsCalendarEvent(
  event: CalendarEvent,
  now: Date = new Date()
): string {
  const dateType = event.allDay ? ";VALUE=DATE" : "";
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//bodapp//Save the date//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    formatProperty("UID", `${slugForUid(event.title)}-${event.date}@bodapp`),
    formatProperty("DTSTAMP", formatBasicDateTime(now) + "Z"),
    formatProperty("DTSTART" + dateType, event.start),
    formatProperty("DTEND" + dateType, event.end),
    formatProperty("SUMMARY", escapeIcsText(event.title)),
  ];
  if (event.venue) lines.push(formatProperty("LOCATION", escapeIcsText(event.venue)));
  if (event.description) {
    lines.push(formatProperty("DESCRIPTION", escapeIcsText(event.description)));
  }
  if (event.url) lines.push(formatProperty("URL", event.url));
  lines.push("END:VEVENT", "END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}

/** Download filename for the generated event, e.g. `boda-de-ana-y-luis-2026-09-27.ics`. */
export function calendarFilename(event: CalendarEvent): string {
  return `${slugForUid(event.title)}-${event.date}.ics`;
}

/** Google Maps search link for a free-text venue, or `""` when there is no venue. */
export function mapsSearchUrl(venue: string): string {
  const place = venue.trim();
  return place
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`
    : "";
}
