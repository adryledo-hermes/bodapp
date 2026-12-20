import { describe, expect, it } from "vitest";
import {
  DEFAULT_MUSIC_GENRES,
  MAX_MUSIC_GENRES,
  countGenreUsage,
  musicGenresOf,
  normalizeMusicGenres,
  pruneMusicPrefs,
  removedGenreKeys,
  tallyMusic,
} from "../../src/lib/music";

const guest = (
  fullName: string,
  musicPrefs: string[] = [],
  favoriteSong: string | null = null
) => ({ fullName, musicPrefs, favoriteSong });

describe("normalizeMusicGenres", () => {
  it("trims, collapses spaces and drops blanks", () => {
    expect(normalizeMusicGenres(["  Pop ", "", "   ", "Rock  &  Roll"])).toEqual([
      "Pop",
      "Rock & Roll",
    ]);
  });

  it("dedupes case-insensitively, keeping the first spelling", () => {
    expect(normalizeMusicGenres(["Bachata", "bachata", "BACHATA"])).toEqual(["Bachata"]);
  });

  it("ignores non-strings and over-long entries", () => {
    expect(normalizeMusicGenres([1, null, "x".repeat(41), "Salsa"])).toEqual(["Salsa"]);
  });

  it("caps the list", () => {
    const many = Array.from({ length: 60 }, (_, i) => `G${i}`);
    expect(normalizeMusicGenres(many)).toHaveLength(MAX_MUSIC_GENRES);
  });

  it("is not an array → empty", () => {
    expect(normalizeMusicGenres("Pop")).toEqual([]);
    expect(normalizeMusicGenres(undefined)).toEqual([]);
  });
});

describe("musicGenresOf", () => {
  it("returns the couple's list when they configured one", () => {
    expect(musicGenresOf({ musicGenres: ["Bachata", "Salsa"] })).toEqual(["Bachata", "Salsa"]);
  });

  it("falls back to the defaults when empty or missing", () => {
    expect(musicGenresOf({ musicGenres: [] })).toEqual([...DEFAULT_MUSIC_GENRES]);
    expect(musicGenresOf(null)).toEqual([...DEFAULT_MUSIC_GENRES]);
    expect(musicGenresOf(undefined)).toEqual([...DEFAULT_MUSIC_GENRES]);
  });
});

describe("tallyMusic", () => {
  const genres = ["Pop", "Rock", "Bachata"];
  const guests = [
    guest("Ana", ["pop", "Rock"], "La Macarena"),
    guest("Luis", ["Rock"], "La Macarena"),
    guest("Marta", ["Bachata", "Tango"], "  Bailando  "),
    guest("Niño", [], null),
  ];

  it("counts every configured genre, zeros included, in list order", () => {
    const tally = tallyMusic(guests, genres);
    expect(tally.genres.map((g) => [g.name, g.count])).toEqual([
      ["Pop", 1],
      ["Rock", 2],
      ["Bachata", 1],
    ]);
    expect(tally.genres[1].guests).toEqual(["Ana", "Luis"]);
  });

  it("puts free-text genres the couple didn't configure under 'other'", () => {
    const tally = tallyMusic(guests, genres);
    expect(tally.other).toEqual([{ name: "Tango", count: 1, guests: ["Marta"] }]);
  });

  it("counts songs regardless of spacing and orders them by demand", () => {
    const tally = tallyMusic(guests, genres);
    expect(tally.songs).toEqual([
      { name: "La Macarena", count: 2, guests: ["Ana", "Luis"] },
      { name: "Bailando", count: 1, guests: ["Marta"] },
    ]);
  });

  it("counts guests with no answer at all", () => {
    const tally = tallyMusic(guests, genres);
    expect(tally.withoutGenre).toBe(1);
    expect(tally.withoutSong).toBe(1);
  });

  it("ignores blank entries", () => {
    const tally = tallyMusic([guest("Ana", ["  "], "   ")], genres);
    expect(tally.other).toEqual([]);
    expect(tally.songs).toEqual([]);
    expect(tally.withoutGenre).toBe(1);
    expect(tally.withoutSong).toBe(1);
  });
});

describe("genre removal pruning", () => {
  it("removedGenreKeys is the before-minus-after set, case-insensitive", () => {
    const removed = removedGenreKeys(["Pop", "Rock", "Jazz"], ["rock"]);
    expect([...removed].sort()).toEqual(["jazz", "pop"]);
  });

  it("pruneMusicPrefs strips only the removed genres, keeping free text", () => {
    const removed = new Set(["pop"]);
    expect(pruneMusicPrefs(["Pop", "Rock", "Mi otra cosa"], removed)).toEqual([
      "Rock",
      "Mi otra cosa",
    ]);
    expect(pruneMusicPrefs(["POP"], removed)).toEqual([]);
    expect(pruneMusicPrefs(null, removed)).toEqual([]);
  });

  it("countGenreUsage counts each guest once per genre, zeros included", () => {
    const usage = countGenreUsage(
      [
        { musicPrefs: ["pop", "Pop", "Rock"] },
        { musicPrefs: ["Rock"] },
        { musicPrefs: [] },
      ],
      ["Pop", "Rock", "Jazz"]
    );
    expect(usage).toEqual({ Pop: 1, Rock: 2, Jazz: 0 });
  });
});
