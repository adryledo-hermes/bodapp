import { describe, expect, it } from "vitest";
import {
  formatRgb,
  hexToRgb,
  normalizeHex,
  parseRgb,
  rgbToHex,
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
