import { describe, expect, it } from "vitest";
import {
  canonicalHexColor,
  WEDDING_COLOR_SUGGESTIONS,
  formatRgb,
  hexToRgb,
  hsvToHex,
  hsvToRgb,
  normalizeHex,
  normalizeSavedColors,
  parseRgb,
  rgbToHex,
  rgbToHsv,
  withHsvChannel,
} from "@/lib/color";

describe("normalizeHex", () => {
  it("accepts 6-digit hex with and without the hash", () => {
    expect(normalizeHex("#7A6A5A")).toBe("#7a6a5a");
    expect(normalizeHex("7a6a5a")).toBe("#7a6a5a");
    expect(normalizeHex("  #FFFFFF  ")).toBe("#ffffff");
  });

  it("expands 3-digit shorthand", () => {
    expect(normalizeHex("#abc")).toBe("#aabbcc");
    expect(normalizeHex("f0a")).toBe("#ff00aa");
  });

  it("rejects anything that is not a full colour", () => {
    expect(normalizeHex("")).toBeNull();
    expect(normalizeHex("#12345")).toBeNull();
    expect(normalizeHex("#gggggg")).toBeNull();
    expect(normalizeHex("rgb(1,2,3)")).toBeNull();
  });
});

describe("canonicalHexColor", () => {
  it("canonicalizes every picker/legacy spelling to #rrggbb", () => {
    expect(canonicalHexColor("7C3746")).toBe("#7c3746");
    expect(canonicalHexColor("#abc")).toBe("#aabbcc");
    expect(canonicalHexColor("  #A1B2C3  ")).toBe("#a1b2c3");
    // Alpha digits are dropped so all renderers share one opaque value.
    expect(canonicalHexColor("#abcf")).toBe("#aabbcc");
    expect(canonicalHexColor("#7c374680")).toBe("#7c3746");
  });

  it("rejects empty and non-hex values", () => {
    expect(canonicalHexColor("")).toBeNull();
    expect(canonicalHexColor("red")).toBeNull();
    expect(canonicalHexColor("#12345")).toBeNull();
  });
});

describe("hexToRgb", () => {
  it("converts both notations", () => {
    expect(hexToRgb("#7a6a5a")).toEqual({ r: 122, g: 106, b: 90 });
    expect(hexToRgb("#fff")).toEqual({ r: 255, g: 255, b: 255 });
    expect(hexToRgb("#000")).toEqual({ r: 0, g: 0, b: 0 });
  });

  it("returns null for invalid input", () => {
    expect(hexToRgb("nope")).toBeNull();
  });
});

describe("rgbToHex", () => {
  it("round-trips with hexToRgb", () => {
    expect(rgbToHex(122, 106, 90)).toBe("#7a6a5a");
    expect(hexToRgb(rgbToHex(1, 2, 3))).toEqual({ r: 1, g: 2, b: 3 });
  });

  it("clamps and rounds out-of-range channels", () => {
    expect(rgbToHex(300, -10, 12.6)).toBe("#ff000d");
    expect(rgbToHex(Number.NaN, 0, 0)).toBe("#000000");
  });
});

describe("parseRgb", () => {
  it("accepts comma, space and rgb() forms", () => {
    expect(parseRgb("122, 106, 90")).toEqual({ r: 122, g: 106, b: 90 });
    expect(parseRgb("122 106 90")).toEqual({ r: 122, g: 106, b: 90 });
    expect(parseRgb("rgb(122, 106, 90)")).toEqual({ r: 122, g: 106, b: 90 });
  });

  it("rejects the wrong arity or out-of-range values", () => {
    expect(parseRgb("122, 106")).toBeNull();
    expect(parseRgb("122, 106, 90, 1")).toBeNull();
    expect(parseRgb("300, 0, 0")).toBeNull();
    expect(parseRgb("a, b, c")).toBeNull();
  });
});

describe("formatRgb", () => {
  it("renders the editable form", () => {
    expect(formatRgb({ r: 122, g: 106, b: 90 })).toBe("122, 106, 90");
  });
});

describe("rgbToHsv / hsvToRgb", () => {
  it("converts the primaries exactly", () => {
    expect(rgbToHsv({ r: 255, g: 0, b: 0 })).toEqual({ h: 0, s: 100, v: 100 });
    expect(rgbToHsv({ r: 0, g: 255, b: 0 })).toEqual({ h: 120, s: 100, v: 100 });
    expect(rgbToHsv({ r: 0, g: 0, b: 255 })).toEqual({ h: 240, s: 100, v: 100 });
    expect(hsvToRgb(0, 100, 100)).toEqual({ r: 255, g: 0, b: 0 });
    expect(hsvToRgb(120, 100, 100)).toEqual({ r: 0, g: 255, b: 0 });
    expect(hsvToRgb(240, 100, 100)).toEqual({ r: 0, g: 0, b: 255 });
  });

  it("reports greys with zero saturation (hue is meaningless there)", () => {
    expect(rgbToHsv({ r: 128, g: 128, b: 128 })).toEqual({ h: 0, s: 0, v: 50 });
    expect(rgbToHsv({ r: 0, g: 0, b: 0 })).toEqual({ h: 0, s: 0, v: 0 });
    expect(hsvToRgb(200, 0, 50)).toEqual({ r: 128, g: 128, b: 128 });
  });

  it("round-trips the wedding defaults within slider rounding", () => {
    for (const hex of ["#7a6a5a", "#b76e79", "#97a68d", "#44546b", "#f3efe8"]) {
      const rgb = hexToRgb(hex)!;
      const hsv = rgbToHsv(rgb);
      const back = hsvToRgb(hsv.h, hsv.s, hsv.v);
      expect(Math.abs(back.r - rgb.r), hex).toBeLessThanOrEqual(3);
      expect(Math.abs(back.g - rgb.g), hex).toBeLessThanOrEqual(3);
      expect(Math.abs(back.b - rgb.b), hex).toBeLessThanOrEqual(3);
      expect(hsvToHex(hsv.h, hsv.s, hsv.v)).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("opens on the chosen colour, not at zero: sliders derive from the stored hex", () => {
    // #7a6a5a is the default primary — its sliders must not sit at 0/0/0.
    const hsv = rgbToHsv(hexToRgb("#7a6a5a")!);
    expect(hsv).toEqual({ h: 30, s: 26, v: 48 });
  });

  it("wraps hue and clamps saturation/value", () => {
    expect(hsvToRgb(360, 100, 100)).toEqual(hsvToRgb(0, 100, 100));
    expect(hsvToRgb(-120, 100, 100)).toEqual({ r: 0, g: 0, b: 255 });
    expect(hsvToRgb(0, 250, 100)).toEqual({ r: 255, g: 0, b: 0 });
    expect(hsvToRgb(Number.NaN, Number.NaN, Number.NaN)).toEqual({
      r: 0,
      g: 0,
      b: 0,
    });
  });
});

describe("withHsvChannel", () => {
  const base = { h: 210, s: 40, v: 60 };

  it("replaces only the moved channel, untouched ones exact", () => {
    expect(withHsvChannel(base, { h: 90 })).toEqual({ h: 90, s: 40, v: 60 });
    expect(withHsvChannel(base, { s: 10 })).toEqual({ h: 210, s: 10, v: 60 });
    expect(withHsvChannel(base, { v: 95 })).toEqual({ h: 210, s: 40, v: 95 });
  });

  it("preserves hue through grey/black, which the hex round-trip destroys", () => {
    // The old slider path re-derived HSV from hex after every move:
    // saturation 0 (grey) and value 0 (black) both report hue 0.
    expect(rgbToHsv(hsvToRgb(210, 0, 60)).h).toBe(0);
    expect(rgbToHsv(hsvToRgb(210, 40, 0)).h).toBe(0);
    // The channel-preserving path keeps it.
    expect(withHsvChannel(base, { s: 0 })).toEqual({ h: 210, s: 0, v: 60 });
    expect(withHsvChannel(base, { v: 0 })).toEqual({ h: 210, s: 40, v: 0 });
    // …and bringing saturation back restores the same hue, not red.
    const grey = withHsvChannel(base, { s: 0 });
    expect(withHsvChannel(grey, { s: 40 })).toEqual(base);
  });

  it("wraps hue and clamps the percents", () => {
    expect(withHsvChannel(base, { h: 360 })).toEqual({ h: 0, s: 40, v: 60 });
    expect(withHsvChannel(base, { h: -30 })).toEqual({ h: 330, s: 40, v: 60 });
    expect(withHsvChannel(base, { s: 140, v: -5 })).toEqual({
      h: 210,
      s: 100,
      v: 0,
    });
  });
});

describe("WEDDING_COLOR_SUGGESTIONS", () => {
  it("are valid, unique hex colours", () => {
    expect(WEDDING_COLOR_SUGGESTIONS.length).toBeGreaterThanOrEqual(10);
    expect(new Set(WEDDING_COLOR_SUGGESTIONS).size).toBe(
      WEDDING_COLOR_SUGGESTIONS.length
    );
    for (const hex of WEDDING_COLOR_SUGGESTIONS) {
      expect(normalizeHex(hex), hex).toBe(hex);
    }
  });

  it("stay muted for a wedding palette (no neon saturation)", () => {
    for (const hex of WEDDING_COLOR_SUGGESTIONS) {
      const { s } = rgbToHsv(hexToRgb(hex)!);
      expect(s, hex).toBeLessThanOrEqual(65);
    }
  });

  it("includes the house defaults so the current colour can be re-picked", () => {
    expect(WEDDING_COLOR_SUGGESTIONS).toContain("#b76e79");
    expect(WEDDING_COLOR_SUGGESTIONS).toContain("#f3efe8");
  });
});

describe("normalizeSavedColors", () => {
  it("normalizes, de-duplicates (first wins) and drops junk", () => {
    expect(
      normalizeSavedColors(["#B76E79", "b76e79", " #97A68D ", "red", "#12345", 42, null])
    ).toEqual(["#b76e79", "#97a68d"]);
  });

  it("returns [] for non-arrays and empty input", () => {
    expect(normalizeSavedColors(undefined)).toEqual([]);
    expect(normalizeSavedColors(null)).toEqual([]);
    expect(normalizeSavedColors("#b76e79")).toEqual([]);
    expect(normalizeSavedColors([])).toEqual([]);
  });

  it("caps the palette at MAX_SAVED_COLORS", () => {
    const many = Array.from({ length: 40 }, (_, i) =>
      `#${(i * 37 % 0xffffff).toString(16).padStart(6, "0")}`
    );
    const out = normalizeSavedColors(many);
    expect(out.length).toBeLessThanOrEqual(24);
    expect(new Set(out).size).toBe(out.length);
    for (const hex of out) expect(normalizeHex(hex)).toBe(hex);
  });
});
