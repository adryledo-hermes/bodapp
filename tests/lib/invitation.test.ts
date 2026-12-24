import { describe, expect, it } from "vitest";
import {
  DEFAULT_TEMPLATE,
  DEFAULT_TEMPLATE_VERSION,
  DEFAULT_VISIBLE_SECTIONS,
  SECTION_KEYS,
  incrementVersion,
  isSectionVisible,
  isValidHexColor,
  normalizeTemplateContent,
} from "../../src/lib/invitation";

describe("DEFAULT_TEMPLATE", () => {
  it("has the expected top-level content keys", () => {
    expect(DEFAULT_TEMPLATE).toHaveProperty("titleA");
    expect(DEFAULT_TEMPLATE).toHaveProperty("titleB");
    expect(DEFAULT_TEMPLATE).toHaveProperty("message");
    expect(DEFAULT_TEMPLATE).toHaveProperty("date");
    expect(DEFAULT_TEMPLATE).toHaveProperty("time");
    expect(DEFAULT_TEMPLATE).toHaveProperty("venue");
    expect(DEFAULT_TEMPLATE).toHaveProperty("dressCode");
    expect(DEFAULT_TEMPLATE).toHaveProperty("bankAccount");
    expect(DEFAULT_TEMPLATE).toHaveProperty("bankHelp");
    expect(DEFAULT_TEMPLATE).toHaveProperty("sections");
    expect(DEFAULT_TEMPLATE).toHaveProperty("colors");
  });

  it("colors carries the four roles as strings", () => {
    expect(typeof DEFAULT_TEMPLATE.colors.primary).toBe("string");
    expect(typeof DEFAULT_TEMPLATE.colors.accent).toBe("string");
    expect(typeof DEFAULT_TEMPLATE.colors.background).toBe("string");
    expect(typeof DEFAULT_TEMPLATE.colors.text).toBe("string");
  });

  it("message defaults to empty (names/venue come from Wedding row)", () => {
    expect(DEFAULT_TEMPLATE.message).toBe("");
  });
});

describe("DEFAULT_TEMPLATE_VERSION", () => {
  it("is 1", () => {
    expect(DEFAULT_TEMPLATE_VERSION).toBe(1);
  });
});

describe("normalizeTemplateContent", () => {
  it("fills all defaults when passed an empty object", () => {
    expect(normalizeTemplateContent({})).toEqual(DEFAULT_TEMPLATE);
  });

  it("fills all defaults for null/undefined input", () => {
    expect(normalizeTemplateContent(null)).toEqual(DEFAULT_TEMPLATE);
    expect(normalizeTemplateContent(undefined)).toEqual(DEFAULT_TEMPLATE);
  });

  it("does not clobber set values", () => {
    const norm = normalizeTemplateContent({
      titleA: "Ana",
      bankHelp: "Contribuye con lo que puedas, ¡gracias!",
      titleB: "Luis",
      message: "¡Venid!",
      colors: { primary: "#112233" },
      sections: ["Ceremonia", "Banquete"],
    });
    expect(norm.titleA).toBe("Ana");
    expect(norm.titleB).toBe("Luis");
    expect(norm.message).toBe("¡Venid!");
    expect(norm.bankHelp).toBe("Contribuye con lo que puedas, ¡gracias!");
    expect(norm.colors.primary).toBe("#112233");
    expect(norm.colors.accent).toBe(DEFAULT_TEMPLATE.colors.accent);
    // Legacy templates predate the background/text roles: defaults fill in.
    expect(norm.colors.background).toBe(DEFAULT_TEMPLATE.colors.background);
    expect(norm.colors.text).toBe(DEFAULT_TEMPLATE.colors.text);
    expect(norm.date).toBe(DEFAULT_TEMPLATE.date);
    expect(norm.sections).toEqual(["Ceremonia", "Banquete"]);
  });

  it("canonicalizes stored colour spellings so the accent paints as chosen", () => {
    const norm = normalizeTemplateContent({
      colors: {
        primary: " 44546B ",
        accent: "7C3746",
        background: "#abc",
        text: "#403b3680",
      },
    });
    expect(norm.colors.primary).toBe("#44546b");
    // No "#" must not fall back to the default cream accent (which reads
    // as the background colour on the wax and accent text).
    expect(norm.colors.accent).toBe("#7c3746");
    expect(norm.colors.background).toBe("#aabbcc");
    expect(norm.colors.text).toBe("#403b36");
    // Unparseable values still fall back to the role defaults.
    const bad = normalizeTemplateContent({ colors: { accent: "red" } });
    expect(bad.colors.accent).toBe(DEFAULT_TEMPLATE.colors.accent);
  });

  it("is safe for unknown input — non-string fields fall back to defaults", () => {
    const norm = normalizeTemplateContent({
      titleA: 42,
      date: null,
      sections: ["ok", 7, "also ok", null],
    });
    expect(norm.titleA).toBe(DEFAULT_TEMPLATE.titleA);
    expect(norm.date).toBe(DEFAULT_TEMPLATE.date);
    expect(norm.sections).toEqual(["ok", "also ok"]);
  });

  it("does not mutate the input object", () => {
    const input = { titleA: "Ana" };
    normalizeTemplateContent(input);
    expect(input).toEqual({ titleA: "Ana" });
  });
});

describe("incrementVersion", () => {
  it("returns v+1", () => {
    expect(incrementVersion(1)).toBe(2);
    expect(incrementVersion(5)).toBe(6);
  });
});

describe("isValidHexColor", () => {
  it("accepts 3, 6 and 8-digit hex colors", () => {
    expect(isValidHexColor("#ABC")).toBe(true);
    expect(isValidHexColor("#a1b2c3")).toBe(true);
    expect(isValidHexColor("#A1B2C3FF")).toBe(true);
  });

  it("accepts an empty string (no color)", () => {
    expect(isValidHexColor("")).toBe(true);
  });

  it("rejects non-hex values that could inject CSS", () => {
    expect(isValidHexColor("red")).toBe(false);
    expect(isValidHexColor("#12345")).toBe(false);
    expect(isValidHexColor("url(http://evil.test/x.png)")).toBe(false);
    expect(
      isValidHexColor("#fff; background-image: url(http://evil.test/x.png)")
    ).toBe(false);
  });
});

describe("isSectionVisible", () => {
  it("shows every section for a legacy template (empty list)", () => {
    for (const key of SECTION_KEYS) {
      expect(isSectionVisible([], key)).toBe(true);
    }
  });

  it("treats a list of only unknown keys as legacy (never configured)", () => {
    for (const key of SECTION_KEYS) {
      expect(isSectionVisible(["Ceremonia", "Banquete"], key)).toBe(true);
    }
  });

  it("honours an explicit whitelist", () => {
    const sections = ["message", "rsvp"];
    expect(isSectionVisible(sections, "message")).toBe(true);
    expect(isSectionVisible(sections, "rsvp")).toBe(true);
    expect(isSectionVisible(sections, "accommodation")).toBe(false);
    expect(isSectionVisible(sections, "bank")).toBe(false);
  });

  it("ignores unknown stored keys alongside known ones", () => {
    expect(isSectionVisible(["message", "not-a-section"], "message")).toBe(true);
    expect(isSectionVisible(["message", "not-a-section"], "bank")).toBe(false);
  });

  it("defaults to everything except accommodation for new templates", () => {
    expect(DEFAULT_VISIBLE_SECTIONS).toHaveLength(SECTION_KEYS.length - 1);
    expect(isSectionVisible(DEFAULT_VISIBLE_SECTIONS, "accommodation")).toBe(false);
    expect(isSectionVisible(DEFAULT_VISIBLE_SECTIONS, "message")).toBe(true);
  });

  it("gates dress code and the accommodation question independently", () => {
    const sections = ["details", "rsvp"];
    expect(isSectionVisible(sections, "details")).toBe(true);
    expect(isSectionVisible(sections, "dressCode")).toBe(false);
    expect(isSectionVisible(sections, "accommodationQuestion")).toBe(false);
    // Legacy templates (empty whitelist) keep showing both.
    expect(isSectionVisible([], "dressCode")).toBe(true);
    expect(isSectionVisible([], "accommodationQuestion")).toBe(true);
  });
});
