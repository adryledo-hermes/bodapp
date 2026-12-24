/**
 * Colour conversions for the invitation template editor.
 *
 * Everything here is pure and total: invalid input returns null instead of
 * throwing, and channel values are clamped to 0-255. Keeping the maths out of
 * the component is what lets the sliders and the hex/RGB fields share one
 * source of truth — the stored hex string — so they always open on the
 * current colour instead of an empty or default one.
 */

export type Rgb = { r: number; g: number; b: number };

const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** "#ABC", "abc" or "#AABBCC" -> "#aabbcc". Anything else -> null. */
export function normalizeHex(input: string): string | null {
  const match = HEX_RE.exec(input.trim());
  if (!match) return null;
  const raw = match[1].toLowerCase();
  const full =
    raw.length === 3
      ? raw
          .split("")
          .map((c) => c + c)
          .join("")
      : raw;
  return `#${full}`;
}

const CANONICAL_HEX_RE = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/**
 * Canonical "#rrggbb" for any stored colour spelling the picker accepts
 * or legacy/backup data may carry: optional "#", 3/4/6/8 hex digits,
 * surrounding whitespace. Alpha digits (4th / last pair) are dropped so
 * every renderer — sheet, page, envelope palette, wax — derives from one
 * opaque value instead of some falling back to a default cream that
 * reads as the background colour. Anything else -> null.
 */
export function canonicalHexColor(input: string): string | null {
  const match = CANONICAL_HEX_RE.exec(input.trim());
  if (!match) return null;
  let raw = match[1].toLowerCase();
  if (raw.length === 4) raw = raw.slice(0, 3);
  if (raw.length === 8) raw = raw.slice(0, 6);
  const full =
    raw.length === 3
      ? raw
          .split("")
          .map((c) => c + c)
          .join("")
      : raw;
  return `#${full}`;
}

export function hexToRgb(input: string): Rgb | null {
  const hex = normalizeHex(input);
  if (!hex) return null;
  return {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16),
  };
}

function clampByte(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(255, Math.max(0, Math.round(value)));
}

export function rgbToHex(r: number, g: number, b: number): string {
  const byte = (n: number) => clampByte(n).toString(16).padStart(2, "0");
  return `#${byte(r)}${byte(g)}${byte(b)}`;
}

/** "122, 106, 90", "122 106 90" or "rgb(122, 106, 90)" -> Rgb. Else null. */
export function parseRgb(input: string): Rgb | null {
  const cleaned = input
    .trim()
    .replace(/^rgba?\(/i, "")
    .replace(/\)$/, "");
  const parts = cleaned.split(/[,\s]+/).filter(Boolean);
  if (parts.length !== 3) return null;
  const values = parts.map((part) => Number(part));
  if (values.some((n) => !Number.isFinite(n) || n < 0 || n > 255)) return null;
  const [r, g, b] = values;
  return { r, g, b };
}

export function formatRgb(rgb: Rgb): string {
  return `${rgb.r}, ${rgb.g}, ${rgb.b}`;
}

/** Upper bound on a couple's saved custom colours — a palette, not a dump. */
export const MAX_SAVED_COLORS = 24;

/**
 * Clean a user-supplied saved-colour list: keep only values that normalize
 * to "#rrggbb", drop duplicates (first occurrence wins) and cap the size.
 * Pure — the same normalization runs on the API write path and when the
 * template editor seeds its state from the stored list.
 */
export function normalizeSavedColors(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of input) {
    if (typeof raw !== "string") continue;
    const hex = normalizeHex(raw);
    if (!hex || seen.has(hex)) continue;
    seen.add(hex);
    out.push(hex);
    if (out.length === MAX_SAVED_COLORS) break;
  }
  return out;
}

/** Hue 0-359, saturation/value 0-100 (slider-friendly integers). */
export interface Hsv {
  h: number;
  s: number;
  v: number;
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

/** RGB -> HSV with integer slider values. Grey (delta 0) reports hue 0. */
export function rgbToHsv({ r, g, b }: Rgb): Hsv {
  const rn = clampByte(r) / 255;
  const gn = clampByte(g) / 255;
  const bn = clampByte(b) / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;

  let h = 0;
  if (delta !== 0) {
    if (max === rn) h = 60 * (((gn - bn) / delta) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / delta + 2);
    else h = 60 * ((rn - gn) / delta + 4);
  }
  if (h < 0) h += 360;

  return {
    h: Math.round(h) % 360,
    s: max === 0 ? 0 : clampPercent((delta / max) * 100),
    v: clampPercent(max * 100),
  };
}

/** HSV (h wraps at 360, s/v clamped 0-100) -> RGB bytes. */
export function hsvToRgb(h: number, s: number, v: number): Rgb {
  const hue = ((Number.isFinite(h) ? h : 0) % 360 + 360) % 360;
  const sat = clampPercent(s) / 100;
  const val = clampPercent(v) / 100;
  const c = val * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = val - c;

  let rn = 0;
  let gn = 0;
  let bn = 0;
  if (hue < 60) [rn, gn, bn] = [c, x, 0];
  else if (hue < 120) [rn, gn, bn] = [x, c, 0];
  else if (hue < 180) [rn, gn, bn] = [0, c, x];
  else if (hue < 240) [rn, gn, bn] = [0, x, c];
  else if (hue < 300) [rn, gn, bn] = [x, 0, c];
  else [rn, gn, bn] = [c, 0, x];

  return {
    r: clampByte((rn + m) * 255),
    g: clampByte((gn + m) * 255),
    b: clampByte((bn + m) * 255),
  };
}

export function hsvToHex(h: number, s: number, v: number): string {
  const { r, g, b } = hsvToRgb(h, s, v);
  return rgbToHex(r, g, b);
}

/**
 * HSV with ONE channel replaced, the other two carried over exactly.
 *
 * Slider edits must go through this instead of re-deriving every channel
 * from the resulting hex: hex->rgb->hsv is lossy, so a hue drag would
 * otherwise drift saturation/value by rounding, and dragging saturation
 * to 0 (grey) or value to 0 (black) would destroy the hue entirely.
 */
export function withHsvChannel(current: Hsv, partial: Partial<Hsv>): Hsv {
  const hue = partial.h ?? current.h;
  return {
    h: Math.round(((Number.isFinite(hue) ? hue : 0) % 360 + 360) % 360) % 360,
    s: clampPercent(partial.s ?? current.s),
    v: clampPercent(partial.v ?? current.v),
  };
}

/**
 * Curated wedding palette: muted, desaturated tones that sit well on ivory
 * paper and as button/heading colours — dusty rose, sage, eucalyptus,
 * champagne, clay, dusty blue, wine, mauve, olive and soft lights for
 * accents. Saturation stays modest by design (no neons); the custom HSV
 * sliders are there for anything outside this list.
 */
export const WEDDING_COLOR_SUGGESTIONS: readonly string[] = [
  "#b76e79", // dusty rose
  "#7c3746", // wine
  "#bc7a5f", // clay terracotta
  "#c2a15c", // champagne gold
  "#97a68d", // sage
  "#6f8272", // eucalyptus
  "#7d8471", // olive
  "#7c8da6", // dusty blue
  "#44546b", // slate navy
  "#a4879b", // mauve
  "#e7c8bc", // blush
  "#f3efe8", // ivory
  "#6b6257", // taupe
];

/* ---- Envelope palette: derive the opening-envelope colours from the
 * active template (primary + accent) so the sealed envelope always matches
 * the invitation it reveals. Pure; invalid input falls back to the house
 * defaults, so the envelope renders in the template's tones, never in a
 * fixed ivory/beige palette of the component's own. ---- */

/** Linear blend: weightA of `a`, the rest of `b`. Invalid → the other side/black. */
export function mixHex(a: string, b: string, weightA = 0.5): string {
  const ra = hexToRgb(a) ?? hexToRgb(b) ?? { r: 0, g: 0, b: 0 };
  const rb = hexToRgb(b) ?? ra;
  const w = Math.min(1, Math.max(0, weightA));
  return rgbToHex(
    Math.round(ra.r * w + rb.r * (1 - w)),
    Math.round(ra.g * w + rb.g * (1 - w)),
    Math.round(ra.b * w + rb.b * (1 - w))
  );
}

/** "#rrggbb" + alpha → "rgba(r, g, b, a)". Invalid hex → transparent black. */
export function withAlpha(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex) ?? { r: 0, g: 0, b: 0 };
  const a = Math.min(1, Math.max(0, alpha));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/** WCAG relative luminance (0 = black, 1 = white). Invalid input → 0. */
export function relativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

/** WCAG contrast ratio between two colours, 1 (identical) to 21 (black/white). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export interface EnvelopePalette {
  /** Envelope body / pocket front — the template primary itself, verbatim:
   *  the couple's chosen colour wins over any legibility nudge. */
  paper: string;
  /** Pocket lower gradient stop (a touch deeper than paper). */
  paperDeep: string;
  /** Closed flap front — a light tint of the paper, for definition. */
  flap: string;
  /** Rear panel behind the card (seen once the flap is open). */
  back: string;
  /** Inner flap face revealed on opening — an accent tint. */
  liner: string;
  /** The invitation card that rises out of the pocket — near-accent paper. */
  card: string;
  /** Page backdrop behind the envelope — the template background itself
   *  when supplied, else a light tint of the accent. */
  backdrop: string;
  /** Fold/edge shading tint, used at low opacity. */
  edge: string;
  /** Sealing wax: the accent itself (shaded only for the wax relief). */
  wax: string;
  waxLight: string;
  waxDark: string;
  /** Heading ink: the template text colour when supplied, else primary
   *  driven to readable contrast against the backdrop. */
  ink: string;
}

const FALLBACK_PRIMARY_HEX = "#7a6a5a";
const FALLBACK_ACCENT_HEX = "#f3efe8";

/** Scale HSV value (and optionally saturation) of a hex colour. */
function scaleHsv(hex: string, vScale: number, sDelta = 0): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const hsv = rgbToHsv(rgb);
  return hsvToHex(
    hsv.h,
    Math.min(100, Math.max(0, hsv.s + sDelta)),
    Math.min(100, Math.max(0, hsv.v * vScale))
  );
}

/** Deepen `hex` step by step until it contrasts with `background` or runs out. */
function deepenForContrast(hex: string, background: string, target: number): string {
  let out = hex;
  for (let i = 0; i < 12 && contrastRatio(out, background) < target; i++) {
    const next = scaleHsv(out, 0.85);
    if (next === out) break;
    out = next;
  }
  return out;
}

/**
 * The full envelope palette for a template's colours. The envelope IS the
 * primary and the wax (and the initials + date printed on the pocket) ARE
 * the accent — verbatim, never nudged: the preview shows these exact roles
 * (header/buttons), so the real envelope must wear the same colours the
 * couple chose. When the template's background/text roles are supplied,
 * they are used verbatim for the backdrop and the heading ink too; the
 * two-argument form keeps the derived accent-tint backdrop and
 * contrast-driven ink for legacy callers. The liner/back/card lean on the
 * primary/accent mix.
 */
export function envelopePaletteFor(
  primaryInput: string,
  accentInput: string,
  backgroundInput?: string | null,
  textInput?: string | null
): EnvelopePalette {
  const primary = canonicalHexColor(primaryInput) ?? FALLBACK_PRIMARY_HEX;
  const accent = canonicalHexColor(accentInput) ?? FALLBACK_ACCENT_HEX;
  const chosenBackground = canonicalHexColor(backgroundInput ?? "");
  const chosenText = canonicalHexColor(textInput ?? "");

  const paper = primary;
  const backdrop = chosenBackground ?? mixHex(accent, "#ffffff", 0.3);

  // Wax: the accent verbatim — its light/dark relief shades mix toward
  // white/black so they stay ordered even for near-white/black accents.
  const wax = accent;

  // Heading ink: the chosen text colour verbatim when supplied; otherwise
  // readable against the backdrop — deepen first, and if the backdrop
  // itself is dark, lighten instead.
  let ink = chosenText ?? primary;
  if (!chosenText) {
    ink = deepenForContrast(primary, backdrop, 4.5);
    if (contrastRatio(ink, backdrop) < 4.5) {
      let light = mixHex(primary, "#ffffff", 0.25);
      for (let i = 0; i < 12 && contrastRatio(light, backdrop) < 4.5; i++) {
        const next = scaleHsv(light, 1.18);
        if (next === light) break;
        light = next;
      }
      if (contrastRatio(light, backdrop) > contrastRatio(ink, backdrop)) ink = light;
    }
  }

  return {
    paper,
    paperDeep: mixHex(paper, "#000000", 0.82),
    flap: mixHex(paper, "#ffffff", 0.88),
    back: mixHex(accent, primary, 0.78),
    liner: mixHex(accent, primary, 0.88),
    card: mixHex(accent, "#ffffff", 0.45),
    backdrop,
    edge: mixHex(primary, "#000000", 0.5),
    wax,
    waxLight: mixHex(wax, "#ffffff", 0.72),
    waxDark: mixHex(wax, "#000000", 0.72),
    ink,
  };
}
