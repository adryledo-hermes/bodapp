import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = (rel: string) => readFileSync(new URL(`../../src/${rel}`, import.meta.url), "utf8");

/**
 * Saving an RSVP is gated on attendance. Guests reported the old grey hint
 * ("choose an option…") was easy to miss and that a save attempt with a
 * pending guest failed silently. These assertions pin the replacement: a
 * red banner with the attendance message, a save attempt that scrolls to
 * the first pending guest's attendance buttons instead of submitting, and
 * a save button that reads as disabled while anyone is pending.
 */
describe("rsvp save is gated on attendance", () => {
  const sheet = src("components/invite/InvitationSheet.tsx");

  it("uses the attendance message in both locales", () => {
    const i18n = src("lib/i18n.ts");
    expect(i18n).toContain(
      '"inv.pendingHint": "Confirma asistencia para poder guardar tu respuesta"'
    );
    expect(i18n).toContain('"inv.pendingHint": "Confirm attendance to save your response"');
    expect(i18n).not.toContain("Elige una opción para poder guardar tu respuesta");
  });

  it("renders the message as a red alert banner while anyone is pending", () => {
    expect(sheet).toContain('role="alert"');
    expect(sheet).toContain("bg-red-50");
    expect(sheet).toContain('t("inv.pendingHint")');
    // The old easy-to-miss grey hint under the button is gone.
    expect(sheet).not.toContain("text-slate-500\">{t(\"inv.pendingHint\")}");
  });

  it("blocks the submit while pending and scrolls to the attendance buttons", () => {
    expect(sheet).toContain("scrollIntoView");
    expect(sheet).toContain("scrollToPendingAttendance");
    expect(sheet).toContain("guest-attendance-");
    // The scroll target exists on both guest lists (adults and children).
    expect(sheet.match(/id=\{`guest-attendance-\$\{g\.id\}`\}/g)).toHaveLength(2);
  });

  it("marks the save button disabled while attendance is unconfirmed", () => {
    expect(sheet).toContain("aria-disabled={hasPending || submitting}");
  });

  it("makes save results show as banners, not bare text", () => {
    expect(sheet).toContain("bg-green-50");
    expect(sheet).toContain('role={message.kind === "success" ? "status" : "alert"}');
  });
});
