import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = (rel: string) =>
  readFileSync(new URL(`../../src/${rel}`, import.meta.url), "utf8");

/**
 * The invitation's four colour roles, pinned structurally (the components
 * cannot be imported in the unit tier):
 * - primary: header background, button backgrounds, envelope colour
 * - accent: header text, button text, wax seal, envelope initials + date
 * - background: the invitation background
 * - text: the rest of the invitation's text (inherited, not slate classes)
 */
describe("invitation four colour roles", () => {
  const sheet = src("components/invite/InvitationSheet.tsx");
  const guest = src("components/invite/GuestCard.tsx");
  const page = src("components/invite/InvitationPage.tsx");
  const editor = src("components/invitation/TemplateEditor.tsx");

  it("paints the header primary with accent text", () => {
    expect(sheet).toContain("style={{ backgroundColor: primary, color: accent }}");
    expect(sheet).not.toContain("backgroundColor: `${accent}66`");
  });

  it("paints the invitation background and main text from their roles", () => {
    expect(sheet).toContain("backgroundColor: background, color: mainText");
    expect(page).toContain("backgroundColor: background");
    // Every role is canonicalized in both renderers, so a stored accent
    // in any picker spelling paints as chosen — never as the default
    // cream that reads as the background colour.
    expect(sheet).toContain("canonicalHexColor(value) ?? fallback");
    expect(page).toContain("canonicalHexColor(value) ?? fallback");
    // No fixed slate/hex text colours left to override the role.
    expect(sheet).not.toContain("text-[#5D554D]");
    expect(sheet).not.toContain("text-[#403B36]");
    expect(sheet).not.toContain("text-slate-900");
    expect(guest).not.toContain("text-slate-");
  });

  it("paints buttons primary with accent text (sheet button + guest chips)", () => {
    expect(sheet).toContain("style={{ backgroundColor: primary, color: accent }}");
    expect(guest).toContain("{ backgroundColor: primary, color: accent }");
    expect(guest).toContain("accent: string");
    expect(sheet).toContain("accent={accent}");
  });

  it("offers background and main-text fields in the template editor", () => {
    expect(editor).toContain('t("tpl.backgroundLabel")');
    expect(editor).toContain('t("tpl.textLabel")');
    expect(editor).toContain("onChange={(hex) => set(\"background\", hex)}");
    expect(editor).toContain("onChange={(hex) => set(\"text\", hex)}");
    // Both the live preview and the save payload carry all four roles.
    expect(editor).toContain(
      "colors: { primary: draft.primary, accent: draft.accent, background: draft.background, text: draft.text }"
    );
  });

  it("validates the four roles server-side", () => {
    const schema = src("lib/invitation-schema.ts");
    expect(schema).toContain("background: z.string()");
    expect(schema).toContain("text: z.string()");
  });
});
