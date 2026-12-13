import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SECTION_KEYS } from "../../src/lib/invitation";
import { messages } from "../../src/lib/i18n";

const read = (rel: string) =>
  readFileSync(new URL(`../../src/components/invitation/${rel}`, import.meta.url), "utf8");

/**
 * The visibility switches belong INSIDE each preview section — one per
 * section, in the preview, nowhere else. They sat in two wrong places before:
 * split between the editor form (seven) and the preview (three), then gathered
 * into a single panel above the phone. Both make the couple hunt for the switch
 * that owns a section.
 *
 * These are source assertions on purpose: the requirement is structural, and a
 * DOM test would not catch a switch quietly reappearing next to a form field.
 * They stay dependency-free too — importing the .tsx needs react, which the
 * unit tier does not have.
 */
describe("template section switches", () => {
  const editor = read("TemplateEditor.tsx");

  it("has exactly one switch, defined in the preview helper", () => {
    expect(editor.match(/<SectionToggle/g) ?? []).toHaveLength(1);
    const toggleAt = editor.indexOf("<SectionToggle");
    expect(toggleAt).toBeGreaterThan(editor.indexOf("const previewSection"));
    expect(toggleAt).toBeLessThan(editor.indexOf("{/* ---- Live preview"));
  });

  it("renders one section wrapper per key, inside the preview", () => {
    const calls = [...editor.matchAll(/previewSection\(\s*"([a-zA-Z]+)"/g)].map((m) => m[1]);
    expect(calls).toHaveLength(SECTION_KEYS.length);
    expect(new Set(calls).size).toBe(SECTION_KEYS.length);
    expect([...calls].sort()).toEqual([...SECTION_KEYS].sort());

    const previewAt = editor.indexOf("Live preview");
    expect(previewAt).toBeGreaterThan(-1);
    for (const m of editor.matchAll(/previewSection\(\s*"[a-zA-Z]+"/g)) {
      expect(m.index!).toBeGreaterThan(previewAt);
    }
  });

  it("keeps the switch when the section is hidden", () => {
    // The helper renders the header row (with the switch) before choosing
    // between body and the "hidden" note, so switching a section off cannot
    // take its own switch away.
    const helper = editor.slice(
      editor.indexOf("const previewSection"),
      editor.indexOf("{/* ---- Live preview")
    );
    expect(helper).toContain("<SectionToggle");
    expect(helper.indexOf("<SectionToggle")).toBeLessThan(helper.indexOf("tpl.sectionHidden"));
    expect(helper).toContain("tpl.sectionHidden");
  });

  it("mirrors the real invitation: venue and map are previewed", () => {
    expect(editor).toContain("inv.venueLabel");
    expect(editor).toContain("initialVenue");
    expect(editor).toContain("inv.mapTitle");
  });

  it("never lets the whitelist reach zero", () => {
    // An empty list means "show everything" on the public page, so removing
    // the last section would silently un-hide the whole invitation.
    expect(editor).toContain("d.sections.length === 1");
  });

  it("has a label for every switch in both locales", () => {
    for (const key of SECTION_KEYS) {
      const id = `tpl.section.${key}`;
      for (const locale of ["es", "en"] as const) {
        expect(messages[locale][id], `${locale}:${id}`).toBeTruthy();
        expect(messages[locale][id]).not.toBe(id);
      }
    }
  });
});
