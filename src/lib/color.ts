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
