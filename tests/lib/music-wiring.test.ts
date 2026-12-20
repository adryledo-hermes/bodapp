import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = (rel: string) => readFileSync(new URL(`../../src/${rel}`, import.meta.url), "utf8");

/**
 * The genre list is the couple's, not the app's. These assertions keep the
 * frozen constant from creeping back into the places that render choices:
 * guests must pick from Wedding.musicGenres, and the panel must count against
 * the same list it offers.
 */
describe("music genres are per-wedding", () => {
  it("keeps MUSIC_GENRES only as a fallback re-export", () => {
    const guests = src("lib/guests.ts");
    expect(guests).toContain('export { DEFAULT_MUSIC_GENRES as MUSIC_GENRES } from "./music"');
    expect(guests).not.toMatch(/export const MUSIC_GENRES = \[/);
  });

  it("renders the configured list, never the constant, wherever genres are chosen", () => {
    for (const rel of [
      "components/guests/GuestForm.tsx",
      "components/guests/GuestEditForm.tsx",
      "components/invite/GuestCard.tsx",
    ]) {
      const text = src(rel);
      expect(text, rel).not.toContain("MUSIC_GENRES.map");
      expect(text, rel).toContain("genres.map");
    }
  });

  it("carries the list in the public view and uses it for the RSVP cards", () => {
    expect(src("lib/invitation-public.ts")).toContain("musicGenres: musicGenresOf(params.wedding)");
    expect(src("lib/invitation-public-db.ts")).toContain("musicGenres: true");
    const sheet = src("components/invite/InvitationSheet.tsx");
    expect(sheet).toContain("initDraft(g, genres)");
    expect(sheet).toContain("genres={genres}");
  });

  it("counts against the couple's list in the Guests panel", () => {
    const board = src("components/guests/GuestBoard.tsx");
    expect(board).toContain("musicGenres");
    expect(board).toContain("<MusicSummary");
    expect(src("components/guests/MusicSummary.tsx")).toContain("tallyMusic(");
    expect(src("app/(panel)/guests/page.tsx")).toContain("musicGenresOf(wedding)");
  });

  it("lets the couple edit the list from the profile page", () => {
    expect(src("app/(panel)/perfil/page.tsx")).toContain("<MusicGenresSection");
    const api = src("app/api/wedding/music/route.ts");
    expect(api).toContain("normalizeMusicGenres");
    // Tenant safety: the wedding id comes from the session, never the body.
    expect(api).toContain("auth.session.weddingId");
    expect(api).not.toMatch(/body\.weddingId/);
  });

  it("warns before deleting an in-use genre and prunes it from guest picks on save", () => {
    const section = src("components/perfil/MusicGenresSection.tsx");
    expect(section).toContain("perfil.music.removeUsedConfirm");
    expect(section).toContain("perfil.music.resetUsedConfirm");
    expect(section).toContain("onClick={() => removeGenre(g)}");
    const api = src("app/api/wedding/music/route.ts");
    expect(api).toContain("countGenreUsage");
    expect(api).toContain("pruneMusicPrefs");
    expect(api).toContain("usage: countGenreUsage(guests, newEffective)");
  });
});
