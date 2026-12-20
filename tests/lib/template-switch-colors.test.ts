import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = (rel: string) => readFileSync(new URL(`../../src/${rel}`, import.meta.url), "utf8");

/**
 * Two template-editor bugs pinned structurally (the components cannot be
 * imported in the unit tier):
 *
 * 1. Switching template kept the previous template's text. The page passes
 *    the newly selected template as `initialContent`, but the editor seeds
 *    its draft (and version, and colour fields) from those props ONCE, in
 *    useState initializers — and a `?template=` navigation reuses the same
 *    component instance. The fix is remounting on switch via `key`, so the
 *    chosen template's data actually fills the form.
 *
 * 2. The native colour picker's hue/saturation/value sliders opened at the
 *    left instead of on the chosen colour. The field now renders its own
 *    panel whose sliders' values are derived from the stored hex on every
 *    render, next to curated wedding suggestions.
 */
describe("template switch fills the chosen template's data", () => {
  it("remounts the editor when the selected template changes", () => {
    const page = src("app/(panel)/invitacion/page.tsx");
    expect(page).toContain("key={selected?.id ?? \"none\"}");
    expect(page).toContain("<TemplateEditor");
  });

  it("seeds the draft from the selected template's content", () => {
    const page = src("app/(panel)/invitacion/page.tsx");
    expect(page).toContain("initialContent={content}");
    const editor = src("components/invitation/TemplateEditor.tsx");
    expect(editor).toContain("toDraft(initialContent, initialBankAccount)");
    expect(editor).toContain("useState(initialVersion)");
  });
});

describe("colour field: suggestions + derived HSV sliders", () => {
  const field = src("components/invitation/ColorField.tsx");

  it("no longer relies on the native colour input", () => {
    expect(field).not.toContain('type="color"');
  });

  it("derives every slider's value from the current colour", () => {
    expect(field).toContain("const derivedHsv = rgbToHsv(rgb);");
    expect(field).toContain("value={hsv.h}");
    expect(field).toContain("value={hsv.s}");
    expect(field).toContain("value={hsv.v}");
    // Displayed HSV = slider working state, falling back to the derived one.
    expect(field).toContain("const hsv = hsvOverride ?? derivedHsv;");
  });

  it("keeps untouched channels exact while sliding (no hex round-trip)", () => {
    expect(field).toContain("withHsvChannel(hsv, partial)");
    expect(field).toContain("setHsvOverride(next)");
    expect(field).toContain("ownHexRef.current = nextHex");
    // An external colour change drops the override back to derived values.
    expect(field).toContain("hex !== ownHexRef.current");
    expect(field).toContain("setHsvOverride(null)");
  });

  it("offers the curated wedding suggestions", () => {
    expect(field).toContain("WEDDING_COLOR_SUGGESTIONS.map");
    expect(field).toContain("onClick={() => onChange(suggestion)}");
  });

  it("wires the suggestion/custom/hue labels through the editor", () => {
    const editor = src("components/invitation/TemplateEditor.tsx");
    for (const key of [
      "tpl.colorSuggestions",
      "tpl.colorCustom",
      "tpl.hueLabel",
      "tpl.saturationLabel",
      "tpl.valueLabel",
    ]) {
      expect(editor.match(new RegExp(key, "g"))).toHaveLength(4);
    }
  });
});
