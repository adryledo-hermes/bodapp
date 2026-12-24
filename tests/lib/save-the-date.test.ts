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

  it("downloads a text/calendar .ics when clicked", () => {
    expect(sheet).toContain("onClick={handleSaveTheDate}");
    expect(sheet).toContain("buildIcsCalendarEvent(event)");
    expect(sheet).toContain('type: "text/calendar;charset=utf-8"');
    expect(sheet).toContain("calendarFilename(event)");
  });
});
