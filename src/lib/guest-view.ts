/**
 * Pure helpers for the Pokémon-card guest view. No React/Next imports here so
 * this module is unit-testable and free of server/client concerns.
 */

export type RsvpStatus = "pending" | "confirmed" | "declined";

/** Minimal table shape surfaced on a guest card. */
export interface GuestTable {
  id: string;
  label: string;
}

/** The shape a guest card needs to render front + back faces. */
export interface GuestCardData {
  id: string;
  fullName: string;
  alias: string | null;
  isChild: boolean;
  relationshipContext: string | null;
  phone: string | null;
  allergies: string[];
  musicPrefs: string[];
  favoriteSong: string | null;
  paperInvitation: boolean;
  plusOneAllowed: boolean;
  plusOneName: string | null;
  rsvpStatus: string;
  notes: string | null;
  photoUrl: string | null;
  /** Tri-state answer to "do you need accommodation?" (null = not answered). */
  needsAccommodation?: boolean | null;
  table?: GuestTable | null;
}

/** Payload the edit form submits (mirrors GuestInput, minus computed fields). */
export type GuestEditableFields = Omit<
  GuestCardData,
  "id" | "rsvpStatus" | "table"
>;

export interface GuestFilters {
  search?: string;
  rsvpStatus?: RsvpStatus | "";
  allergy?: string;
  /** "any" = has at least one allergy, "none" = has none declared. */
  allergyStatus?: AllergyStatus | "";
  tableId?: string;
  /** Tri-state accommodation answer, or "" for everyone. */
  accommodation?: AccommodationFilter;
}

/** Whether the guest declared any allergy at all. */
export type AllergyStatus = "any" | "none";

/** "yes" needs a bed, "no" does not, "unknown" has not answered yet. */
export type AccommodationFilter = "" | "yes" | "no" | "unknown";

/** Lowercase + strip diacritics so "maria" matches "María". */
function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Whether a search term matches a guest's nickname (`fullName`) or "name in
 * invitation" (`alias`), diacritic- and case-insensitively. An empty term
 * matches everyone. Exported for the invitation create form, whose options
 * carry only those two name fields.
 */
export function matchesGuestSearch(
  g: { fullName: string; alias: string | null },
  term: string,
): boolean {
  const q = normalize(term);
  if (!q) return true;
  const name = normalize(g.fullName);
  const alias = normalize(g.alias ?? "");
  return name.includes(q) || alias.includes(q);
}

function matchesSearch(g: GuestCardData, term: string): boolean {
  return matchesGuestSearch(g, term);
}

function matchesRsvp(g: GuestCardData, status: string): boolean {
  if (!status) return true;
  return g.rsvpStatus === status;
}

function matchesAllergy(g: GuestCardData, term: string): boolean {
  const q = normalize(term.trim());
  if (!q) return true;
  return g.allergies.some((a) => normalize(a).includes(q));
}

/**
 * "any" = the guest declared at least one allergy, "none" = they declared
 * nothing. Distinct from the free-text term, which looks for a specific one.
 */
function matchesAllergyStatus(
  g: GuestCardData,
  status: AllergyStatus | ""
): boolean {
  if (!status) return true;
  const declared = g.allergies.some((a) => a.trim().length > 0);
  return status === "any" ? declared : !declared;
}

function matchesTable(g: GuestCardData, tableId: string): boolean {
  if (!tableId) return true;
  return g.table?.id === tableId;
}

function matchesAccommodation(
  g: GuestCardData,
  filter: AccommodationFilter
): boolean {
  if (!filter) return true;
  const answer = g.needsAccommodation ?? null;
  if (filter === "unknown") return answer === null;
  return answer === (filter === "yes");
}

/**
 * Filter guests by search (name/alias), exact RSVP status, allergy term,
 * table id and accommodation answer. Empty filter values act as "match all".
 * Kept pure + typed.
 */
export function filterGuests(
  guests: GuestCardData[],
  filters: GuestFilters
): GuestCardData[] {
  const {
    search = "",
    rsvpStatus = "",
    allergy = "",
    allergyStatus = "",
    tableId = "",
    accommodation = "",
  } = filters;
  return guests.filter(
    (g) =>
      matchesSearch(g, search) &&
      matchesRsvp(g, rsvpStatus) &&
      matchesAllergy(g, allergy) &&
      matchesAllergyStatus(g, allergyStatus) &&
      matchesTable(g, tableId) &&
      matchesAccommodation(g, accommodation)
  );
}