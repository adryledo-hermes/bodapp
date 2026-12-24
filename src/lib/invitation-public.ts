/**
 * Pure helpers that build the serializable public invitation view (Task 10).
 * No React/Next/Prisma imports here so this module is unit-testable. It turns
 * the wedding + template + the invitee Guest rows into the exact shape the
 * public page renders, while redacting any data a guest must not see.
 */
import {
  normalizeTemplateContent,
  type TemplateContent,
} from "./invitation";
import { normalizeInvitationContent } from "./invitation-inline";
import { isRsvpStatus, type RsvpStatus } from "./rsvp";
import { musicGenresOf } from "./music";

/**
 * The subset of a Guest row the public page may need as input. Kept as plain
 * fields (duck-typed against the Prisma query result) so the module has no
 * generated-client dependency in tests.
 */
export interface InviteeGuest {
  id: string;
  fullName: string;
  alias: string | null;
  phone: string | null;
  isChild: boolean;
  allergies: string[];
  musicPrefs: string[];
  favoriteSong: string | null;
  paperInvitation: boolean;
  plusOneAllowed: boolean;
  plusOneName: string | null;
  rsvpStatus: string;
  tableId: string | null;
  notes: string | null;
  /** Tri-state answer; older callers may omit it (treated as null). */
  needsAccommodation?: boolean | null;
}

/** The redacted guest plate — only what the invitee themselves may see. */
export interface PublicGuest {
  id: string;
  /**
   * The name AS SHOWN on the invitation: the guest's "name in invitation"
   * (`alias`) when filled in, otherwise their nickname (`fullName`, which is
   * couple-only and never sent to the client when an invitation name exists).
   */
  fullName: string;
  alias: string | null;
  isChild: boolean;
  allergies: string[];
  musicPrefs: string[];
  favoriteSong: string | null;
  plusOneAllowed: boolean;
  plusOneName: string | null;
  rsvpStatus: RsvpStatus;
  /** true = needs a room, false = does not, null = not answered. */
  needsAccommodation: boolean | null;
}

const SAFE_KEYS: (keyof PublicGuest)[] = [
  "id",
  "fullName",
  "alias",
  "isChild",
  "allergies",
  "musicPrefs",
  "favoriteSong",
  "plusOneAllowed",
  "plusOneName",
  "rsvpStatus",
  "needsAccommodation",
];

/**
 * Redact a guest row for the public renderer: drop phone, table, notes and all
 * internal/panel-only fields, and coerce the stored status to a known RSVP
 * status (unknown stored values fall back to "pending"). Never leaks a field a
 * guest shouldn't see — only the whitelisted keys are copied.
 * Children always have plusOneAllowed=false (cannot bring a plus one).
 */
export function publicPlateOf(g: InviteeGuest): PublicGuest {
  const plate: PublicGuest = {
    id: g.id,
    fullName: invitationNameOf(g),
    alias: g.alias,
    isChild: g.isChild ?? false,
    allergies: Array.isArray(g.allergies) ? g.allergies : [],
    musicPrefs: Array.isArray(g.musicPrefs) ? g.musicPrefs : [],
    favoriteSong: typeof g.favoriteSong === "string" && g.favoriteSong.trim() ? g.favoriteSong : null,
    plusOneAllowed: g.isChild ? false : g.plusOneAllowed,
    plusOneName: g.isChild ? null : g.plusOneName,
    rsvpStatus: isRsvpStatus(g.rsvpStatus) ? g.rsvpStatus : "pending",
    needsAccommodation: g.needsAccommodation ?? null,
  };
  // Safety net: never let an unexpected key slip through.
  for (const key of Object.keys(plate) as (keyof PublicGuest)[]) {
    if (!SAFE_KEYS.includes(key)) delete plate[key];
  }
  return plate;
}

/**
 * The name shown for a guest ON the invitation: their "name in invitation"
 * (`alias`) when filled in, otherwise their nickname (`fullName`) — the
 * nickname is couple-only panel vocabulary, so it only reaches the public
 * page through this fallback.
 */
export function invitationNameOf(g: {
  fullName: string;
  alias: string | null;
}): string {
  return g.alias?.trim() ? g.alias.trim() : g.fullName;
}

/**
 * Join invitee names the way Spanish/English prose does: commas between all
 * but the last pair, and the conjunction ("y" / "and", from i18n) before the
 * final name — "A", "A y B", "A, B y C". Empty/blank names are dropped.
 */
export function joinGuestNames(names: string[], conjunction: string): string {
  const clean = names.map((n) => n.trim()).filter(Boolean);
  if (clean.length === 0) return "";
  if (clean.length === 1) return clean[0];
  const conj = conjunction.trim() || "y";
  return `${clean.slice(0, -1).join(", ")} ${conj} ${clean[clean.length - 1]}`;
}

/** The couple's public identity. */
export interface PublicWedding {
  coupleNameA: string;
  coupleNameB: string;
}

/** The serializable object the public invitation page renders. */
export interface InvitationView {
  token: string;
  wedding: PublicWedding;
  content: TemplateContent;
  invitees: PublicGuest[];
  greeting: string;
  bankAccount: string | null;
  /** Per-invitation personalization image (design inherited from template). */
  inline: { imageUrl: string | null };
  /** The couple's own genre list; the RSVP form offers exactly these. */
  musicGenres: string[];
}

/** Build greeting — now returns empty (redundant with "For" label). */
function buildGreeting(_guests: PublicGuest[]): string {
  return "";
}

/**
 * Build the full public invitation view from the wedding, the (raw) template
 * content, the invitation and the invitee Guest rows. Pure, no Prisma.
 * - Normalizes the template content against DEFAULT_TEMPLATE.
 * - Applies publicPlateOf to each invitee so the page never sees secrets.
 * - Surfaces the couple's bank account for the "Transferencia" section.
 */
export function buildInvitationView(params: {
  wedding: {
    coupleNameA: string;
    coupleNameB: string;
    bankAccount: string | null;
    venue: string | null;
    /** Empty/absent = the couple never configured a list → defaults. */
    musicGenres?: string[] | null;
  };
  template: unknown;
  invitation: { id: string };
  inline?: unknown;
  guests: InviteeGuest[];
}): InvitationView {
  const base = normalizeTemplateContent(params.template);
  const inline = normalizeInvitationContent(params.inline);
  const titleA = inline.titleA || params.wedding.coupleNameA;
  const titleB = inline.titleB || params.wedding.coupleNameB;
  const venue = params.wedding.venue || "";
  const content = {
    ...base,
    titleA,
    titleB,
    message: inline.message || base.message,
    date: inline.date || base.date,
    time: inline.time || base.time,
    venue,
    dressCode: inline.dressCode || base.dressCode,
    schedule: inline.schedule || base.schedule,
    directions: inline.directions || base.directions,
    accommodation: inline.accommodation || base.accommodation,
    // Per-invitation bank-help override wins; blank follows the template
    // (which itself falls back to the localized default in the sheet).
    bankHelp: inline.bankHelp || base.bankHelp,
  };
  const invitees = params.guests.map(publicPlateOf);
  return {
    token: params.invitation.id,
    wedding: {
      coupleNameA: params.wedding.coupleNameA,
      coupleNameB: params.wedding.coupleNameB,
    },
    content,
    invitees,
    greeting: buildGreeting(invitees),
    bankAccount: params.wedding.bankAccount ?? null,
    inline: {
      // Per-invitation image wins; blank/absent inherits the template's
      // design image. (Testing `params.inline` truthiness instead dropped
      // the template image whenever the invitation carried any content
      // object at all — i.e. always.)
      imageUrl: inline.imageUrl || base.imageUrl,
    },
    musicGenres: musicGenresOf(params.wedding),
  };
}