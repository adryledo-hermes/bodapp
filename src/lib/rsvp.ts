/**
 * Pure, typed helpers for guest RSVP (Task 10). No React/Next/Prisma imports
 * here so this module is unit-testable and free of server concerns (mirrors
 * src/lib/invitation.ts and src/lib/guest-view.ts).
 */

/** The 3 possible RSVP states, mirroring the Prisma RSVPStatus enum. */
export type RsvpStatus = "confirmed" | "declined" | "pending";

/** All known statuses, kept in display order. */
export const RSVP_STATUS_VALUES: RsvpStatus[] = [
  "confirmed",
  "declined",
  "pending",
];

/** Spanish labels for each status (used by the RSVP controls). */
export const RSVP_STATUSES: { value: RsvpStatus; label: string }[] = [
  { value: "confirmed", label: "Confirmo asistencia" },
  { value: "declined", label: "No podré asistir" },
  { value: "pending", label: "Pendiente" },
];

/** The cleaned, safe shape for ONE guest's RSVP submission. */
export interface NormalizedRsvp {
  id: string;
  rsvpStatus: RsvpStatus;
  plusOneName: string | null;
  allergies: string[];
  musicPrefs: string[];
  /** Song the guest asked for; null when they left it blank. */
  favoriteSong: string | null;
  /** true = needs a room, false = does not, null = not answered. */
  needsAccommodation: boolean | null;
}

/** The full RSVP POST body — an array of per-guest updates. */
export interface NormalizedRsvpBody {
  guests: NormalizedRsvp[];
}

export function isRsvpStatus(v: unknown): v is RsvpStatus {
  return (
    typeof v === "string" && (RSVP_STATUS_VALUES as string[]).includes(v)
  );
}

/**
 * Coerce an arbitrary (unknown) value into a clean list of trimmed, non-empty,
 * de-duplicated strings — used for allergies and musicPrefs.
 */
function toStringList(raw: unknown): string[] {
  const source: unknown[] = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? [raw]
      : [];
  const cleaned: string[] = [];
  for (const item of source) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (!cleaned.includes(trimmed)) cleaned.push(trimmed);
  }
  return cleaned;
}

/**
 * Validate and clean a single guest's RSVP entry. Falls back to "pending"
 * for unknown statuses.
 */
export function normalizeRsvpEntry(raw: unknown): NormalizedRsvp {
  const r = (raw ?? {}) as Record<string, unknown>;
  const id = typeof r.id === "string" ? r.id : "";
  const status = isRsvpStatus(r.rsvpStatus) ? r.rsvpStatus : "pending";
  return {
    id,
    rsvpStatus: status,
    plusOneName: typeof r.plusOneName === "string" ? r.plusOneName : null,
    allergies: toStringList(r.allergies),
    musicPrefs: toStringList(r.musicPrefs),
    favoriteSong:
      typeof r.favoriteSong === "string" && r.favoriteSong.trim()
        ? r.favoriteSong.trim().slice(0, 200)
        : null,
    needsAccommodation:
      r.needsAccommodation === true
        ? true
        : r.needsAccommodation === false
          ? false
          : null,
  };
}

/**
 * Validate and clean the full RSVP POST body (array of per-guest updates).
 */
export function normalizeRsvpBody(raw: unknown): NormalizedRsvpBody {
  const r = (raw ?? {}) as Record<string, unknown>;
  const rawGuests = Array.isArray(r.guests) ? r.guests : [];
  return {
    guests: rawGuests.map(normalizeRsvpEntry).filter((g) => g.id),
  };
}

/**
 * Legacy wrapper — normalizes { rsvpStatus, allergies, musicPrefs } without id.
 * Kept for backwards compatibility during migration.
 * @deprecated Use normalizeRsvpEntry or normalizeRsvpBody.
 */
export function normalizeRsvpInput(raw: unknown): NormalizedRsvp {
  return normalizeRsvpEntry(raw);
}

/**
 * Simple transition guard. Guests are expected to be able to change their
 * RSVP at any time (even a "confirmed" guest might later decline), so any
 * valid next status is allowed from any current status. Returns false only
 * for an invalid next status.
 */
export function allowedRsvpTransitions(
  _current: RsvpStatus,
  next: string
): boolean {
  return isRsvpStatus(next);
}

/** Guest row subset needed to count accommodation demand. */
export interface AccommodationRow {
  rsvpStatus: string;
  needsAccommodation: boolean | null;
  plusOneName?: string | null;
}

export interface AccommodationTally {
  /** Confirmed guests who said yes. */
  yes: number;
  /** … of those, how many bring a plus one (so `yes + yesWithPlusOne` people). */
  yesWithPlusOne: number;
  /** Confirmed guests who said no. */
  no: number;
  /** Confirmed guests who have not answered yet. */
  unknown: number;
}

/**
 * Accommodation demand among CONFIRMED guests only: pending and declined
 * guests do not need beds. A "yes" guest's plus one is counted separately so
 * the couple can read both party leaders (`yes`) and total people
 * (`yes + yesWithPlusOne`).
 */
export function countAccommodationNeeds(
  rows: AccommodationRow[]
): AccommodationTally {
  const tally: AccommodationTally = {
    yes: 0,
    yesWithPlusOne: 0,
    no: 0,
    unknown: 0,
  };
  for (const row of rows) {
    if (row.rsvpStatus !== "confirmed") continue;
    if (row.needsAccommodation === true) {
      tally.yes += 1;
      if (row.plusOneName?.trim()) tally.yesWithPlusOne += 1;
    } else if (row.needsAccommodation === false) {
      tally.no += 1;
    } else {
      tally.unknown += 1;
    }
  }
  return tally;
}
