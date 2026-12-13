import { describe, expect, it } from "vitest";
import {
  normalizeTemplateName,
  nextVersion,
  TEMPLATE_NAME_MAX,
} from "@/lib/template-names";

describe("normalizeTemplateName", () => {
  it("trims and collapses whitespace", () => {
    expect(normalizeTemplateName("  Rústica   elegante ")).toBe("Rústica elegante");
  });

  it("rejects empty, blanks and non-strings", () => {
    expect(normalizeTemplateName("")).toBeNull();
    expect(normalizeTemplateName("   ")).toBeNull();
    expect(normalizeTemplateName(null)).toBeNull();
    expect(normalizeTemplateName(42)).toBeNull();
  });

  it("rejects names longer than the max", () => {
    expect(normalizeTemplateName("a".repeat(TEMPLATE_NAME_MAX))).toBe(
      "a".repeat(TEMPLATE_NAME_MAX)
    );
    expect(normalizeTemplateName("a".repeat(TEMPLATE_NAME_MAX + 1))).toBeNull();
  });
});

describe("nextVersion", () => {
  it("starts at 1 and increments", () => {
    expect(nextVersion(null)).toBe(1);
    expect(nextVersion(undefined)).toBe(1);
    expect(nextVersion(0)).toBe(1);
    expect(nextVersion(4)).toBe(5);
  });
});
