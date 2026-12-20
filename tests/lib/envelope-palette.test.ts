import { describe, expect, it } from "vitest";
import {
  contrastRatio,
  envelopePaletteFor,
  mixHex,
  normalizeHex,
  relativeLuminance,
  withAlpha,
} from "@/lib/color";

/**
 * The envelope must inherit the ACTIVE TEMPLATE's two leading colours:
 * the envelope IS the primary, the wax (and the initials + date printed
 * on it) ARE the accent, and the accent must still separate from the
 * paper (≥ 2.7) — bought by nudging the paper, never the accent — while
 * the heading ink stays readable on the backdrop, for muted, saturated,
 * very light and very dark pairs alike.
 */
describe("envelopePaletteFor", () => {
  const cases: Array<[string, string]> = [
    ["#7A6A5A", "#F3EFE8"], // house default taupe/ivory
    ["#B76E79", "#F7E7CE"], // rose gold
    ["#7D8471", "#F3EFE8"], // sage
    ["#44546B", "#2E4057"], // slate on dark slate accent
    ["#E7C8BC", "#FBF3EC"], // very light blush primary
    ["#2E4057", "#E9EDF2"], // dark navy primary
  ];

  it("yields normalized hex for every slot, whatever the template", () => {
    for (const [primary, accent] of cases) {
      const p = envelopePaletteFor(primary, accent);
      for (const value of Object.values(p)) {
        expect(normalizeHex(value), `${primary}/${accent} -> ${value}`).toBe(value);
      }
    }
  });

  it("makes the wax the accent itself, visibly separated from the paper (contrast ≥ 2.7)", () => {
    for (const [primary, accent] of cases) {
      const p = envelopePaletteFor(primary, accent);
      expect(p.wax, `${primary}/${accent}`).toBe(normalizeHex(accent));
      expect(contrastRatio(p.wax, p.paper), `${primary}/${accent}`).toBeGreaterThanOrEqual(2.7);
      expect(relativeLuminance(p.waxLight)).toBeGreaterThan(relativeLuminance(p.wax));
      expect(relativeLuminance(p.waxDark)).toBeLessThan(relativeLuminance(p.wax));
    }
  });

  it("keeps the heading ink readable on the backdrop (contrast ≥ 4.5)", () => {
    for (const [primary, accent] of cases) {
      const p = envelopePaletteFor(primary, accent);
      expect(contrastRatio(p.ink, p.backdrop), `${primary}/${accent}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("uses the primary as the envelope colour, nudging the paper only for legibility", () => {
    // Rose/cream already contrast, so the paper IS the primary verbatim.
    const p = envelopePaletteFor("#B76E79", "#F7E7CE");
    expect(p.paper).toBe("#b76e79");
    expect(relativeLuminance(p.paperDeep)).toBeLessThan(relativeLuminance(p.paper));
    expect(relativeLuminance(p.flap)).toBeGreaterThan(relativeLuminance(p.paper));
    // A near-white primary on a near-white accent must move (paper only).
    const blush = envelopePaletteFor("#E7C8BC", "#FBF3EC");
    expect(blush.paper).not.toBe("#e7c8bc");
    expect(blush.wax).toBe("#fbf3ec");
  });

  it("changes when the template changes (no fixed palette)", () => {
    const rose = envelopePaletteFor("#B76E79", "#F7E7CE");
    const sage = envelopePaletteFor("#7D8471", "#F3EFE8");
    expect(rose.paper).not.toBe(sage.paper);
    expect(rose.wax).not.toBe(sage.wax);
    expect(rose.liner).not.toBe(sage.liner);
  });

  it("falls back to the house colours on invalid input", () => {
    const p = envelopePaletteFor("not-a-color", "");
    const fallback = envelopePaletteFor("#7A6A5A", "#F3EFE8");
    expect(p).toEqual(fallback);
  });
});

describe("mixHex / withAlpha / contrastRatio", () => {
  it("mixHex blends linearly and clamps the weight", () => {
    expect(mixHex("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(mixHex("#000000", "#ffffff", 0)).toBe("#ffffff");
    expect(mixHex("#000000", "#ffffff", 1)).toBe("#000000");
    expect(mixHex("#000000", "#ffffff", 2)).toBe("#000000");
  });

  it("withAlpha renders rgba() and clamps alpha", () => {
    expect(withAlpha("#b76e79", 0.5)).toBe("rgba(183, 110, 121, 0.5)");
    expect(withAlpha("#b76e79", 4)).toBe("rgba(183, 110, 121, 1)");
  });

  it("contrastRatio spans 1 (identical) to 21 (black on white)", () => {
    expect(contrastRatio("#808080", "#808080")).toBe(1);
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 1);
    expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21, 1);
  });
});
