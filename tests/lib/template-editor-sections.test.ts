import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SECTION_KEYS } from "../../src/lib/invitation";
import { messages } from "../../src/lib/i18n";

const read = (rel: string) =>
  readFileSync(new URL(`../../src/components/invitation/${rel}`, import.meta.url), "utf8");

/**
 * The section switches must live in ONE place: the preview panel. They used to
 * be split — seven next to the editor's field labels, three inline in the
 * preview — which meant hunting for the switch that owns a section, and a
 * switch inside a hidden section vanishing exactly when it was needed.
 *
 * These are source assertions on purpose: the requirement is structural ("all
 * of them, in the preview, none in the editor"), and a DOM test would not catch
 * a switch quietly reappearing next to a form field. They also stay dependency
 * free — importing the .tsx would need react, which the unit tier does not have.
 */
describe("template section switches", () => {
  const editor = read("TemplateEditor.tsx");
  const panel = read("SectionsPanel.tsx");

  // PREVIEW_ORDER, extracted from the source rather than imported (see above).
  const orderSource = panel.slice(
    panel.indexOf("export const PREVIEW_ORDER"),
    panel.indexOf("];", panel.indexOf("export const PREVIEW_ORDER"))
  );
  const order = [...orderSource.matchAll(/"([a-zA-Z]+)"/g)].map((m) => m[1]);

  it("renders no switch in the editor form", () => {
    expect(editor).not.toContain("SectionToggle");
  });

  it("renders the panel inside the preview, once", () => {
    expect(editor.match(/<SectionsPanel/g) ?? []).toHaveLength(1);

    // …and after the "Live preview" marker, i.e. in the preview pane.
    const previewAt = editor.indexOf("Live preview");
    expect(previewAt).toBeGreaterThan(-1);
    expect(editor.indexOf("<SectionsPanel")).toBeGreaterThan(previewAt);
  });

  it("has exactly one switch per section key", () => {
    expect(order).toHaveLength(SECTION_KEYS.length);
    expect(new Set(order).size).toBe(SECTION_KEYS.length);
    expect([...order].sort()).toEqual([...SECTION_KEYS].sort());
    expect(panel.match(/PREVIEW_ORDER\.map/g)).toHaveLength(1);
    expect(panel).toContain("<SectionToggle");
  });

  it("orders the switches like the invitation reads top to bottom", () => {
    expect(order[0]).toBe("message");
    expect(order.at(-1)).toBe("accommodationQuestion");
    expect(order.indexOf("details")).toBeLessThan(order.indexOf("schedule"));
    expect(order.indexOf("rsvp")).toBeLessThan(order.indexOf("accommodationQuestion"));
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
