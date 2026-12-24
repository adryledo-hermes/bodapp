/**
 * Pure, typed helpers for the invitation template. No React/Next imports here
 * so this module is unit-testable and free of server/client concerns (mirrors
 * src/lib/seating.ts, src/lib/decorations.ts and src/lib/tasks.ts).
 *
 * Store bank account on the Wedding model (schema field `bankAccount`); the
 * template content itself carries the invitation copy (names, message, date,
 * venue, colours, custom sections).
 */
import { canonicalHexColor } from "./color";

export interface TemplateColors {
  /** Buttons + header background, and the envelope's own colour. */
  primary: string;
  /** Text on the primary (header/buttons), the wax seal, and the
   *  initials + date printed on the envelope. */
  accent: string;
  /** The invitation's background. */
  background: string;
  /** The rest of the invitation's text. */
  text: string;
}

export interface TemplateContent {
  titleA: string;
  titleB: string;
  message: string;
  date: string;
  time: string;
  venue: string;
  dressCode: string;
  schedule: string;
  directions: string;
  /** Google Maps embed URL shown in the "How to get there" section. */
  mapUrl: string;
  accommodation: string;
  bankAccount: string;
  /** Editable line shown under the bank account number on the invitation.
   *  Empty = the localized default (`inv.bankHelp`). */
  bankHelp: string;
  sections: string[];
  colors: TemplateColors;
  /** Optional hero image. */
  imageUrl: string | null;
}

/** The default (unpublished) template content, shown until the couple saves. */
export const DEFAULT_TEMPLATE: TemplateContent = {
  titleA: "",
  titleB: "",
  message: "",
  date: "",
  time: "",
  venue: "",
  dressCode: "",
  schedule: "",
  directions: "",
  mapUrl: "",
  accommodation: "",
  bankAccount: "",
  bankHelp: "",
  sections: [],
  colors: { primary: "#7A6A5A", accent: "#F3EFE8", background: "#FCFAF6", text: "#403B36" },
  imageUrl: null,
};

/** The version of the "no template persisted yet" state. Bumps on publish. */
export const DEFAULT_TEMPLATE_VERSION = 1;

/**
 * Merge arbitrary (possibly unknown/partial) content with the defaults so the
 * UI and the public render always have every field present and typed. Unknown
 * input is coerced safely: only strings are kept for text fields and only
 * string array members are kept for sections.
 */
export function normalizeTemplateContent(raw: unknown): TemplateContent {
  const r = (raw ?? {}) as Record<string, unknown>;

  const pickString = (key: string, fallback: string): string =>
    typeof r[key] === "string" ? (r[key] as string) : fallback;

  const colorsRaw =
    r.colors && typeof r.colors === "object"
      ? (r.colors as Record<string, unknown>)
      : {};

  // Stored colours are canonicalized to "#rrggbb" so every renderer
  // (sheet, page, envelope, wax) paints the chosen colour: legacy/backup
  // spellings without "#", shorthand, padded or alpha-suffixed values
  // previously failed the strict "#hex" gate on the real page and fell
  // back to a cream accent that read as the background colour, while the
  // editor swatch (which normalizes) still showed the chosen colour.
  const pickColor = (key: string, fallback: string): string => {
    const raw = colorsRaw[key];
    return typeof raw === "string"
      ? (canonicalHexColor(raw) ?? fallback)
      : fallback;
  };

  return {
    titleA: pickString("titleA", DEFAULT_TEMPLATE.titleA),
    titleB: pickString("titleB", DEFAULT_TEMPLATE.titleB),
    message: pickString("message", DEFAULT_TEMPLATE.message),
    date: pickString("date", DEFAULT_TEMPLATE.date),
    time: pickString("time", DEFAULT_TEMPLATE.time),
    venue: pickString("venue", DEFAULT_TEMPLATE.venue),
    dressCode: pickString("dressCode", DEFAULT_TEMPLATE.dressCode),
    schedule: pickString("schedule", DEFAULT_TEMPLATE.schedule),
    directions: pickString("directions", DEFAULT_TEMPLATE.directions),
    mapUrl: pickString("mapUrl", DEFAULT_TEMPLATE.mapUrl),
    accommodation: pickString("accommodation", DEFAULT_TEMPLATE.accommodation),
    bankAccount: pickString("bankAccount", DEFAULT_TEMPLATE.bankAccount),
    bankHelp: pickString("bankHelp", DEFAULT_TEMPLATE.bankHelp),
    sections: Array.isArray(r.sections)
      ? r.sections.filter((s): s is string => typeof s === "string")
      : [],
    colors: {
      primary: pickColor("primary", DEFAULT_TEMPLATE.colors.primary),
      accent: pickColor("accent", DEFAULT_TEMPLATE.colors.accent),
      background: pickColor("background", DEFAULT_TEMPLATE.colors.background),
      text: pickColor("text", DEFAULT_TEMPLATE.colors.text),
    },
    imageUrl:
      typeof r.imageUrl === "string" && r.imageUrl.trim()
        ? r.imageUrl.trim()
        : null,
  };
}

/** The next template version (the previous one plus one). */
export function incrementVersion(v: number): number {
  return v + 1;
}

/**
 * Matches a CSS hex color — #RGB, #RGBA, #RRGGBB or #RRGGBBAA — or an empty
 * string (no color). Used to gate which stored color values are ever applied as
 * a CSS style, so arbitrary DB content can't smuggle `background-image:url(…)`
 * or similar into the `style=` attribute.
 */
export const HEX_COLOR_RE = /^(#[0-9a-fA-F]{3}|#[0-9a-fA-F]{4}|#[0-9a-fA-F]{6}|#[0-9a-fA-F]{8}|)$/;

/** True when the value is a valid hex color (or empty). */
export function isValidHexColor(value: string): boolean {
  return HEX_COLOR_RE.test(value);
}

/** Sections of the invitation the couple can show or hide. */
export const SECTION_KEYS = [
  "message",
  "countdown",
  "details",
  "dressCode",
  "schedule",
  "directions",
  "accommodation",
  "accommodationQuestion",
  "bank",
  "rsvp",
] as const;

export type SectionKey = (typeof SECTION_KEYS)[number];

/**
 * Whitelist of sections shown before the couple has ever saved. Accommodation
 * starts hidden: it is enabled once the hotel is arranged.
 */
export const DEFAULT_VISIBLE_SECTIONS: SectionKey[] = SECTION_KEYS.filter(
  (k) => k !== "accommodation"
);

/**
 * True when `key` should render on the public invitation.
 *
 * - `sections` is the stored whitelist (template content).
 * - An EMPTY list — or a list with no known SECTION_KEYS member at all, which
 *   is what legacy/never-configured templates carry — means "show
 *   everything", so already-published invitations keep today's behaviour.
 * - Unknown stored values are ignored; they never match a key.
 */
export function isSectionVisible(
  sections: string[],
  key: SectionKey
): boolean {
  const known = sections.filter((s): s is SectionKey =>
    (SECTION_KEYS as readonly string[]).includes(s)
  );
  if (known.length === 0) return true;
  return known.includes(key);
}
