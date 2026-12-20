/**
 * Music preferences: the couple's own genre list plus the tallies the Guests
 * panel shows.
 *
 * The genre list used to be a frozen constant (`MUSIC_GENRES`), which meant a
 * couple planning a bachata wedding could only offer "Reguetón" and had to
 * type the rest into "otra". Genres now live on the Wedding row; an empty list
 * means "never configured" and falls back to the historical defaults, the same
 * convention `isSectionVisible` uses for template sections.
 */

/** Historical genre list — the fallback for weddings that never configured one. */
export const DEFAULT_MUSIC_GENRES = [
  "Pop",
  "Rock",
  "Indie",
  "Electrónica",
  "Flamenco",
  "Latino",
  "Reguetón",
  "Chiringuito",
  "Clásica",
  "Jazz",
  "Funk / Soul",
  "Sesión 80s",
  "Sesión 90s",
  "Baladas",
] as const;

/** Upper bound on a configured list — the form is a chip editor, not a CSV. */
export const MAX_MUSIC_GENRES = 40;
const MAX_GENRE_LENGTH = 40;

/**
 * Clean a user-supplied genre list: trim, drop blanks, drop duplicates
 * (case-insensitive, first spelling wins) and cap the size. Pure.
 */
export function normalizeMusicGenres(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of input) {
    if (typeof raw !== "string") continue;
    const name = raw.trim().replace(/\s+/g, " ");
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    if (name.length > MAX_GENRE_LENGTH) continue;
    seen.add(key);
    out.push(name);
    if (out.length === MAX_MUSIC_GENRES) break;
  }
  return out;
}

/**
 * The effective genre list for a wedding: what the couple configured, or the
 * defaults when they never did.
 */
export function musicGenresOf(
  wedding: { musicGenres?: string[] | null } | null | undefined
): string[] {
  const configured = normalizeMusicGenres(wedding?.musicGenres);
  return configured.length > 0 ? configured : [...DEFAULT_MUSIC_GENRES];
}

/** Lowercase keys of the genres present in `before` but gone from `after`. */
export function removedGenreKeys(before: string[], after: string[]): Set<string> {
  const kept = new Set(after.map((g) => g.toLowerCase()));
  return new Set(
    before.map((g) => g.toLowerCase()).filter((k) => !kept.has(k))
  );
}

/** A guest's picks with the removed genres stripped out. Pure. */
export function pruneMusicPrefs(prefs: unknown, removedKeys: Set<string>): string[] {
  if (!Array.isArray(prefs) || removedKeys.size === 0) {
    return Array.isArray(prefs) ? prefs.filter((m) => typeof m === "string") : [];
  }
  return prefs.filter(
    (m) => typeof m === "string" && !removedKeys.has(m.trim().toLowerCase())
  );
}

/**
 * How many guests picked each genre (keyed by the genre's own spelling in
 * `genres`, zeros included) — drives the "already selected" warning in the
 * profile editor. Pure.
 */
export function countGenreUsage(
  guests: Array<{ musicPrefs?: string[] | null }>,
  genres: string[]
): Record<string, number> {
  const usage: Record<string, number> = Object.fromEntries(
    normalizeMusicGenres(genres).map((g) => [g, 0])
  );
  const byKey = new Map(Object.keys(usage).map((g) => [g.toLowerCase(), g]));
  for (const guest of guests) {
    const seen = new Set<string>();
    for (const raw of guest.musicPrefs ?? []) {
      if (typeof raw !== "string") continue;
      const name = byKey.get(raw.trim().toLowerCase());
      if (name && !seen.has(name)) {
        seen.add(name);
        usage[name] += 1;
      }
    }
  }
  return usage;
}

/** One row of the music summary. */
export interface MusicCount {
  name: string;
  count: number;
  /** Who chose it, in stable display order. */
  guests: string[];
}

export interface MusicTally {
  /** Every configured genre, in the couple's order — zeros included. */
  genres: MusicCount[];
  /** Preferences that aren't in the configured list (free-text "otra"). */
  other: MusicCount[];
  /** Favourite songs, most requested first. */
  songs: MusicCount[];
  /** Guests who picked no genre at all. */
  withoutGenre: number;
  /** Guests with no favourite song. */
  withoutSong: number;
}

export interface MusicGuest {
  fullName: string;
  musicPrefs: string[];
  favoriteSong: string | null;
}

/** Add `name` to a tally list, keeping insertion order and the first spelling. */
function add(counts: MusicCount[], index: Map<string, MusicCount>, name: string, who: string) {
  const key = name.toLowerCase();
  const existing = index.get(key);
  if (existing) {
    existing.count += 1;
    existing.guests.push(who);
    return;
  }
  const row: MusicCount = { name, count: 1, guests: [who] };
  index.set(key, row);
  counts.push(row);
}

/**
 * Count what the guests actually asked for: each configured genre (including
 * the ones nobody picked, so the couple can see a genre nobody wants), the
 * free-text extras, and the favourite songs. Pure.
 */
export function tallyMusic(guests: MusicGuest[], genres: string[]): MusicTally {
  const genresList = normalizeMusicGenres(genres);
  const genresOut: MusicCount[] = genresList.map((name) => ({
    name,
    count: 0,
    guests: [],
  }));
  const genreIndex = new Map(genresOut.map((g) => [g.name.toLowerCase(), g]));
  const other: MusicCount[] = [];
  const otherIndex = new Map<string, MusicCount>();
  const songs: MusicCount[] = [];
  const songIndex = new Map<string, MusicCount>();

  let withoutGenre = 0;
  let withoutSong = 0;

  for (const g of guests) {
    const who = g.fullName;
    const picked = (g.musicPrefs ?? []).filter((m) => typeof m === "string" && m.trim());
    const known = picked.filter((m) => genreIndex.has(m.trim().toLowerCase()));
    const unknown = picked.filter((m) => !genreIndex.has(m.trim().toLowerCase()));

    for (const name of known) {
      const row = genreIndex.get(name.trim().toLowerCase())!;
      row.count += 1;
      row.guests.push(who);
    }
    for (const name of unknown) add(other, otherIndex, name.trim(), who);
    if (known.length === 0 && unknown.length === 0) withoutGenre += 1;

    const song = (g.favoriteSong ?? "").trim().replace(/\s+/g, " ");
    if (song) add(songs, songIndex, song, who);
    else withoutSong += 1;
  }

  const byCount = (a: MusicCount, b: MusicCount) =>
    b.count - a.count || a.name.localeCompare(b.name);

  return {
    genres: genresOut,
    other: other.sort(byCount),
    songs: songs.sort(byCount),
    withoutGenre,
    withoutSong,
  };
}
