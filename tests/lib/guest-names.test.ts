import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Structural pins for the guest name rename: the required main guest field is
 * the couple-only NICKNAME (`Guest.fullName`), the optional `Guest.alias` is
 * the NAME IN INVITATION shown publicly. The public plate resolves between
 * them (`invitationNameOf` in invitation-public.ts, unit-tested there); these
 * pins keep the panel labels and the create-invitation guest search wired to
 * the new vocabulary so they cannot silently drift back.
 */
const read = (rel: string) =>
  readFileSync(new URL(`../../src/${rel}`, import.meta.url), "utf8");

describe("guest nickname / name-in-invitation rename", () => {
  it("labels the fields nickname + invitation name in both guest forms", () => {
    for (const file of [
      "components/guests/GuestForm.tsx",
      "components/guests/GuestEditForm.tsx",
    ]) {
      const src = read(file);
      expect(src).toContain('t("guest.nickname")');
      expect(src).toContain('t("guest.invitationName")');
      expect(src).toContain('t("guest.nicknameHint")');
      expect(src).toContain('t("guest.invitationNameHint")');
      expect(src).not.toContain('t("guest.fullName")');
      expect(src).not.toContain('t("guest.alias")');
    }
  });

  it("has the renamed labels in both locales, without the old keys", () => {
    const i18n = read("lib/i18n.ts");
    expect(i18n).toContain('"guest.nickname": "Apodo"');
    expect(i18n).toContain('"guest.invitationName": "Nombre en la invitación"');
    expect(i18n).toContain('"guest.nickname": "Nickname"');
    expect(i18n).toContain('"guest.invitationName": "Name in invitation"');
    expect(i18n).not.toContain('"guest.fullName"');
    expect(i18n).not.toContain('"guest.alias"');
    expect(i18n).toContain('"invman.guestSearch"');
    expect(i18n).toContain('"invman.noGuestMatches"');
  });

  it("filters the create-invitation guest list through a search field", () => {
    const src = read("components/invitations/InvitationsManager.tsx");
    expect(src).toContain("matchesGuestSearch");
    expect(src).toContain("guestSearch");
    expect(src).toContain("filteredGuests");
    expect(src).toContain('t("invman.guestSearch")');
    expect(src).toContain('t("invman.noGuestMatches")');
    expect(src).not.toContain("guests.map((g) => {");
  });

  it("resolves the public name in publicPlateOf, once, at the redaction boundary", () => {
    const src = read("lib/invitation-public.ts");
    expect(src).toContain("fullName: invitationNameOf(g)");
    expect(src).toContain("export function invitationNameOf");
  });
});
