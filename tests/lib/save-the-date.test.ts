import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = (rel: string) =>
  readFileSync(new URL(`../../src/${rel}`, import.meta.url), "utf8");

describe("Save the date button on the invitation sheet", () => {
  const sheet = src("components/invite/InvitationSheet.tsx");

  it("renders under the countdown numbers, inside the countdown section", () => {
    const minutes = sheet.indexOf("countdown.minutes");
    const button = sheet.indexOf('t("inv.saveTheDate")');
    const sectionEnd = sheet.indexOf("</section>", minutes);
    expect(minutes).toBeGreaterThan(-1);
    expect(button).toBeGreaterThan(minutes);
    expect(sectionEnd).toBeGreaterThan(button);
  });

  it("builds the event from the invitation date, time, venue and day details", () => {
    expect(sheet).toContain("buildCalendarEvent({");
    for (const fragment of [
      "date: content.date",
      "time: content.time",
      "venue: content.venue",
      "content.message",
      'labelled(t("inv.scheduleTitle"), content.schedule)',
      'labelled(t("inv.dressCodeLabel"), content.dressCode)',
      'labelled(t("inv.directionsTitle"), content.directions)',
      'labelled(t("inv.accommodationTitle"), content.accommodation)',
      't("inv.calendarTitle", { couple: coupleNames })',
    ]) {
      expect(sheet).toContain(fragment);
    }
  });

  it("opens a calendar picker instead of downloading .ics directly", () => {
    // The main button only discloses the destinations...
    expect(sheet).toContain("aria-expanded={showCalendarOptions}");
    expect(sheet).toContain('aria-controls="save-the-date-options"');
    expect(sheet).toContain('id="save-the-date-options"');
    expect(sheet).toContain("setShowCalendarOptions((prev) => !prev)");
    // ...Google and Outlook create the event in the guest's chosen calendar,
    expect(sheet).toContain("openCalendarProvider(buildGoogleCalendarUrl)");
    expect(sheet).toContain("openCalendarProvider(buildOutlookCalendarUrl)");
    expect(sheet).toContain('t("inv.calendarGoogle")');
    expect(sheet).toContain('t("inv.calendarOutlook")');
    // while Apple and the plain download remain .ics options.
    expect(sheet).toContain('t("inv.calendarApple")');
    expect(sheet).toContain('t("inv.calendarDownloadIcs")');
  });

  it("downloads a text/calendar .ics for the Apple/fallback options", () => {
    expect(sheet).toContain("onClick={handleDownloadCalendarFile}");
    expect(sheet).toContain("buildIcsCalendarEvent(event)");
    expect(sheet).toContain('type: "text/calendar;charset=utf-8"');
    expect(sheet).toContain("calendarFilename(event)");
  });
});
