import { describe, expect, it } from "vitest";
import {
  fillInvitationContentFromTemplate,
  normalizeInvitationContent,
  invitationContentSchema,
} from "../../src/lib/invitation-inline";

describe("normalizeInvitationContent", () => {
  it("returns empty design defaults", () => {
    const c = normalizeInvitationContent(null);
    expect(c.imageUrl).toBeNull();
    expect(c.titleA).toBe("");
    expect(c.schedule).toBe("");
  });

  it("normalizes text, event logistics and image", () => {
    const c = normalizeInvitationContent({
      imageUrl: "  /api/photos/abc/file  ",
      message: "Os esperamos",
      schedule: "16:00 · Ceremonia",
      directions: "M-30",
      accommodation: "Hotel cercano",
    });
    expect(c.imageUrl).toBe("/api/photos/abc/file");
    expect(c.message).toBe("Os esperamos");
    expect(c.schedule).toBe("16:00 · Ceremonia");
    expect(c.directions).toBe("M-30");
    expect(c.accommodation).toBe("Hotel cercano");
  });

  it("normalizes the bankHelp override", () => {
    expect(normalizeInvitationContent({ bankHelp: "Aporta lo que puedas" }).bankHelp).toBe(
      "Aporta lo que puedas"
    );
    expect(normalizeInvitationContent({ bankHelp: 42 }).bankHelp).toBe("");
  });
});

describe("fillInvitationContentFromTemplate", () => {
  const template = {
    message: "Texto de la plantilla",
    date: "2026-09-12",
    time: "13:00",
    dressCode: "Elegante",
    schedule: "16:00 · Ceremonia",
    bankHelp: "Texto bajo la cuenta (plantilla)",
    titleA: "Nombre Plantilla",
    imageUrl: "/img-template.png",
  };

  it("fills blank fields from the selected template", () => {
    const c = fillInvitationContentFromTemplate(null, template);
    expect(c.message).toBe("Texto de la plantilla");
    expect(c.date).toBe("2026-09-12");
    expect(c.dressCode).toBe("Elegante");
    expect(c.schedule).toBe("16:00 · Ceremonia");
    expect(c.bankHelp).toBe("Texto bajo la cuenta (plantilla)");
  });

  it("keeps the invitation's own overrides over the template", () => {
    const c = fillInvitationContentFromTemplate({ message: "El mío" }, template);
    expect(c.message).toBe("El mío");
    expect(c.date).toBe("2026-09-12");
  });

  it("keeps a custom bankHelp over the template's", () => {
    const c = fillInvitationContentFromTemplate({ bankHelp: "El mío" }, template);
    expect(c.bankHelp).toBe("El mío");
  });

  it("never fills names or image from the template", () => {
    const c = fillInvitationContentFromTemplate(null, template);
    expect(c.titleA).toBe("");
    expect(c.imageUrl).toBeNull();
  });
});

describe("invitationContentSchema", () => {
  it("accepts the complete invitation content", () => {
    const r = invitationContentSchema.safeParse({
      imageUrl: "/api/photos/x/file",
      titleA: "Ana",
      titleB: "Luis",
      message: "Venid",
      date: "2026-09-12",
      time: "13:00",
      venue: "Finca",
      dressCode: "Elegante",
      schedule: "16:00 · Ceremonia",
      directions: "M-30",
      accommodation: "Hotel",
      bankHelp: "Aporta lo que puedas",
    });
    expect(r.success).toBe(true);
  });

  it("rejects an over-long bankHelp", () => {
    expect(
      invitationContentSchema.safeParse({ bankHelp: "x".repeat(501) }).success
    ).toBe(false);
  });

  it("rejects non-string content", () => {
    expect(invitationContentSchema.safeParse({ message: 42 }).success).toBe(false);
  });
});
