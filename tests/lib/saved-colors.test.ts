import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = (rel: string) => readFileSync(new URL(`../../src/${rel}`, import.meta.url), "utf8");
const file = (rel: string) => readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

/**
 * Saving custom colours, pinned structurally (the editor/field/route cannot
 * be imported in the unit tier): the palette lives on the Wedding
 * (schema + migration, mirroring musicGenres), is read/written through
 * /api/wedding/colors scoped to the session, seeded into the editor from
 * the panel page, shared by both colour fields, and offered in the picker
 * panel with a save button in the Customised section.
 */
describe("saved custom colours: storage", () => {
  it("stores the palette on the Wedding with a migration", () => {
    expect(file("prisma/schema.prisma")).toContain("savedColors String[] @default([])");
    const migration = file(
      "prisma/migrations/20261220_wedding_saved_colors/migration.sql"
    );
    expect(migration).toContain('ALTER TABLE "Wedding" ADD COLUMN "savedColors"');
  });

  it("exposes a session-scoped GET/PATCH route that normalizes on write", () => {
    const route = src("app/api/wedding/colors/route.ts");
    expect(route).toContain("requireSession()");
    expect(route).toContain("normalizeSavedColors(parsed.data.savedColors)");
    expect(route).toContain("where: { id: auth.session.weddingId }");
    expect(route).toContain("data: { savedColors }");
  });

  it("loads the palette on the panel page and seeds the editor", () => {
    const page = src("app/(panel)/invitacion/page.tsx");
    expect(page).toContain("savedColors: true");
    expect(page).toContain("initialSavedColors={wedding?.savedColors ?? []}");
  });
});

describe("saved custom colours: editor + picker wiring", () => {
  const editor = src("components/invitation/TemplateEditor.tsx");
  const field = src("components/invitation/ColorField.tsx");

  it("persists saves/removals through the API with revert on failure", () => {
    expect(editor).toContain('fetch("/api/wedding/colors"');
    expect(editor).toContain('method: "PATCH"');
    expect(editor).toContain("setSavedColors(previous)");
    expect(editor).toContain("normalizeSavedColors(initialSavedColors)");
  });

  it("shares one palette with all four colour fields", () => {
    expect(editor.match(/savedColors=\{savedColors\}/g)).toHaveLength(4);
    expect(editor.match(/onSaveColor=\{saveCustomColor\}/g)).toHaveLength(4);
    expect(editor.match(/onRemoveSavedColor=\{removeSavedColor\}/g)).toHaveLength(4);
  });

  it("offers saved swatches (click applies, × removes) above the suggestions", () => {
    expect(field).toContain("savedColors.map((saved) => (");
    expect(field).toContain("onClick={() => onChange(saved)}");
    expect(field).toContain("onClick={() => onRemoveSavedColor(saved)}");
  });

  it("has a save button in Customised that disables once the colour is saved", () => {
    expect(field).toContain("const isSaved = savedColors.includes(hex);");
    expect(field).toContain("disabled={isSaved}");
    expect(field).toContain("onClick={() => onSaveColor(hex)}");
  });
});
