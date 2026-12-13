import { describe, expect, it } from "vitest";
import { pickTemplate, type TemplateRef } from "@/lib/invitation-template-pick";

const t = (id: string, name: string): TemplateRef => ({
  id,
  name,
  version: 1,
  content: {},
  publishedAt: null,
});

describe("pickTemplate", () => {
  it("returns the template the invitation points at", () => {
    expect(pickTemplate([t("a", "Elegante"), t("b", "Rústica")], "b")?.id).toBe("b");
  });

  it("falls back to the first template by name when the id is missing/unknown", () => {
    expect(pickTemplate([t("a", "Elegante"), t("b", "Rústica")], null)?.id).toBe("a");
    expect(pickTemplate([t("a", "Elegante"), t("b", "Rústica")], "gone")?.id).toBe("a");
  });

  it("returns null for an empty list", () => {
    expect(pickTemplate([], "a")).toBeNull();
  });
});
