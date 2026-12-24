import { describe, expect, it } from "vitest";
import {
  CALENDAR_EVENT_DURATION_HOURS,
  buildCalendarEvent,
  buildGoogleCalendarUrl,
  buildIcsCalendarEvent,
  buildOutlookCalendarUrl,
  calendarFilename,
  escapeIcsText,
  mapsSearchUrl,
} from "../../src/lib/calendar";

const base = {
  title: "Boda de Ana & Luis",
  date: "2026-09-27",
  time: "17:30",
  venue: "Finca Las Margaritas, Córdoba",
  description: "Fecha: 27 de septiembre de 2026\nHora: 17:30",
  url: "https://bodapp.example/inv/wedding?invitation=one",
};

describe("buildCalendarEvent", () => {
  it("builds a timed event with a 6-hour placeholder end and carries the details", () => {
    const event = buildCalendarEvent(base);
    expect(event).toMatchObject({
      title: base.title,
      venue: base.venue,
      description: base.description,
      url: base.url,
      allDay: false,
      start: "20260927T173000",
      end: "20260927T233000",
    });
    expect(CALENDAR_EVENT_DURATION_HOURS).toBe(6);
  });

  it("rolls the end into the next day/month/year when the block crosses midnight", () => {
    const event = buildCalendarEvent({ ...base, date: "2026-12-31", time: "21:00" });
    expect(event?.start).toBe("20261231T210000");
    expect(event?.end).toBe("20270101T030000");
  });

  it("builds an all-day event when there is no time", () => {
    const event = buildCalendarEvent({ ...base, time: "" });
    expect(event).toMatchObject({
      allDay: true,
      start: "20260927",
      end: "20260928",
    });
  });

  it("accepts HH:MM:SS times and normalizes single-digit hours", () => {
    expect(buildCalendarEvent({ ...base, time: "9:05:07" })?.start).toBe(
      "20260927T090507"
    );
  });

  it("returns null for a missing, malformed or impossible date/time", () => {
    for (const input of [
      { ...base, date: "" },
      { ...base, date: "27/09/2026" },
      { ...base, date: "2026-02-31" },
      { ...base, date: "2026-13-01" },
      { ...base, time: "25:00" },
      { ...base, time: "17:75" },
      { ...base, time: "a las cinco" },
    ]) {
      expect(buildCalendarEvent(input)).toBeNull();
    }
  });
});

describe("buildIcsCalendarEvent", () => {
  const now = new Date(Date.UTC(2026, 0, 15, 10, 30, 45));

  it("serializes a complete VEVENT with title, location, description and URL", () => {
    const ics = buildIcsCalendarEvent(buildCalendarEvent(base)!, now);
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("VERSION:2.0");
    expect(ics).toContain("DTSTAMP:20260115T103045Z");
    expect(ics).toContain("DTSTART:20260927T173000");
    expect(ics).toContain("DTEND:20260927T233000");
    expect(ics).toContain("SUMMARY:Boda de Ana & Luis");
    expect(ics).toContain("LOCATION:Finca Las Margaritas\\, Córdoba");
    expect(ics).toContain("DESCRIPTION:Fecha: 27 de septiembre de 2026\\nHora: 17:30");
    expect(ics).toContain(`URL:${base.url}`);
    expect(ics).toContain("UID:boda-de-ana-luis-2026-09-27@bodapp");
  });

  it("uses VALUE=DATE for all-day events and omits empty optional fields", () => {
    const event = buildCalendarEvent({
      title: "Boda",
      date: "2026-09-27",
      time: "",
      venue: "",
      description: "",
      url: "",
    })!;
    const ics = buildIcsCalendarEvent(event, now);
    expect(ics).toContain("DTSTART;VALUE=DATE:20260927");
    expect(ics).toContain("DTEND;VALUE=DATE:20260928");
    expect(ics).not.toContain("LOCATION:");
    expect(ics).not.toContain("DESCRIPTION:");
    expect(ics).not.toContain("URL:");
  });

  it("escapes backslashes, semicolons, commas and newlines in text values", () => {
    expect(escapeIcsText("a\\b;c,d\ne")).toBe("a\\\\b\\;c\\,d\\ne");
  });

  it("folds long lines to at most 75 octets with CRLF continuations", () => {
    const longVenue = "Finca " + "María José ".repeat(20);
    const ics = buildIcsCalendarEvent(
      buildCalendarEvent({ ...base, venue: longVenue })!,
      now
    );
    for (const line of ics.split("\r\n")) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
    expect(ics).toContain("\r\n ");
  });
});

describe("hosted calendar template URLs", () => {
  it("builds a Google Calendar TEMPLATE link with title, dates, details and location", () => {
    const url = new URL(buildGoogleCalendarUrl(buildCalendarEvent(base)!));
    expect(url.origin + url.pathname).toBe(
      "https://calendar.google.com/calendar/render"
    );
    expect(url.searchParams.get("action")).toBe("TEMPLATE");
    expect(url.searchParams.get("text")).toBe(base.title);
    expect(url.searchParams.get("dates")).toBe("20260927T173000/20260927T233000");
    expect(url.searchParams.get("location")).toBe(base.venue);
    expect(url.searchParams.get("details")).toContain(base.url);
    expect(url.searchParams.get("details")).toContain("Fecha: 27 de septiembre de 2026");
  });

  it("builds an Outlook compose deeplink with ISO local datetimes", () => {
    const url = new URL(buildOutlookCalendarUrl(buildCalendarEvent(base)!));
    expect(url.origin + url.pathname).toBe(
      "https://outlook.live.com/calendar/0/deeplink/compose"
    );
    expect(url.searchParams.get("path")).toBe("/calendar/action/compose");
    expect(url.searchParams.get("rru")).toBe("addevent");
    expect(url.searchParams.get("subject")).toBe(base.title);
    expect(url.searchParams.get("startdt")).toBe("2026-09-27T17:30:00");
    expect(url.searchParams.get("enddt")).toBe("2026-09-27T23:30:00");
    expect(url.searchParams.get("location")).toBe(base.venue);
    expect(url.searchParams.get("body")).toContain(base.url);
    expect(url.searchParams.has("allday")).toBe(false);
  });

  it("uses date-only ranges and allday=true for all-day events", () => {
    const event = buildCalendarEvent({ ...base, time: "" })!;
    const google = new URL(buildGoogleCalendarUrl(event));
    expect(google.searchParams.get("dates")).toBe("20260927/20260928");
    const outlook = new URL(buildOutlookCalendarUrl(event));
    expect(outlook.searchParams.get("startdt")).toBe("2026-09-27T00:00:00");
    expect(outlook.searchParams.get("enddt")).toBe("2026-09-28T00:00:00");
    expect(outlook.searchParams.get("allday")).toBe("true");
  });

  it("omits empty details/location instead of sending blank params", () => {
    const event = buildCalendarEvent({
      title: "Boda",
      date: "2026-09-27",
      time: "12:00",
      venue: "",
      description: "",
      url: "",
    })!;
    for (const built of [buildGoogleCalendarUrl(event), buildOutlookCalendarUrl(event)]) {
      const url = new URL(built);
      expect(url.searchParams.has("location")).toBe(false);
      expect(url.searchParams.has("details")).toBe(false);
      expect(url.searchParams.has("body")).toBe(false);
    }
  });
});

describe("calendarFilename / mapsSearchUrl", () => {
  it("names the download by title slug and date", () => {
    expect(calendarFilename(buildCalendarEvent(base)!)).toBe(
      "boda-de-ana-luis-2026-09-27.ics"
    );
  });

  it("builds a Google Maps search URL from the venue, empty without one", () => {
    expect(mapsSearchUrl("Finca Las Margaritas, Córdoba")).toBe(
      "https://www.google.com/maps/search/?api=1&query=Finca%20Las%20Margaritas%2C%20C%C3%B3rdoba"
    );
    expect(mapsSearchUrl("  ")).toBe("");
  });
});
