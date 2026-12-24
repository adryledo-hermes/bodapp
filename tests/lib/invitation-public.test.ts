import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildInvitationView,
  invitationNameOf,
  joinGuestNames,
  publicPlateOf,
  type InviteeGuest,
} from "../../src/lib/invitation-public";

const baseGuest: InviteeGuest = {
  id: "guest-1",
  fullName: "Ana García",
  alias: null,
  isChild: false,
  phone: "+346****0001",
  allergies: [],
  musicPrefs: [],
  paperInvitation: false,
  plusOneAllowed: false,
  plusOneName: null,
  rsvpStatus: "pending",
  tableId: null,
  notes: null,
};

const wedding = {
  coupleNameA: "María",
  coupleNameB: "Pedro",
  bankAccount: "ES00",
  venue: "Finca El Paraíso",
};
const invitation = { id: "inv-1" };
const sampleGuest = (overrides: Partial<InviteeGuest> = {}): InviteeGuest => ({
  ...baseGuest,
  ...overrides,
});

describe("publicPlateOf", () => {
  it("redacts the guest phone", () => {
    expect(publicPlateOf(baseGuest)).not.toHaveProperty("phone");
  });

  it("carries the accommodation answer (tri-state)", () => {
    expect(publicPlateOf(sampleGuest({ needsAccommodation: true })).needsAccommodation).toBe(true);
    expect(publicPlateOf(sampleGuest({ needsAccommodation: false })).needsAccommodation).toBe(false);
    // Missing answer (older rows / fixtures) → null, never undefined.
    expect(publicPlateOf(baseGuest).needsAccommodation).toBeNull();
  });

  it("shows the name in invitation, never the couple-only nickname", () => {
    const plate = publicPlateOf(
      sampleGuest({ fullName: "Mari", alias: "María García" }),
    );
    expect(plate.fullName).toBe("María García");
    expect(plate.fullName).not.toBe("Mari");
  });

  it("falls back to the nickname when no name in invitation is filled", () => {
    expect(publicPlateOf(baseGuest).fullName).toBe("Ana García");
    expect(
      publicPlateOf(sampleGuest({ fullName: "Mari", alias: "  " })).fullName,
    ).toBe("Mari");
  });
});

describe("joinGuestNames", () => {
  it("joins with commas and the conjunction only before the last name", () => {
    expect(joinGuestNames([], "y")).toBe("");
    expect(joinGuestNames(["Ana"], "y")).toBe("Ana");
    expect(joinGuestNames(["Ana", "Luis"], "y")).toBe("Ana y Luis");
    expect(joinGuestNames(["Ana", "Luis", "María"], "y")).toBe("Ana, Luis y María");
    expect(joinGuestNames(["Ana", "Luis", "María", "Rosa"], "and")).toBe(
      "Ana, Luis, María and Rosa"
    );
  });

  it("drops blank names", () => {
    expect(joinGuestNames(["", " Ana ", "  "], "y")).toBe("Ana");
  });
});

describe("invitationNameOf", () => {
  it("prefers the trimmed invitation name over the nickname", () => {
    expect(invitationNameOf({ fullName: "Mari", alias: " María García " })).toBe(
      "María García",
    );
  });

  it("falls back to the nickname for null/blank invitation names", () => {
    expect(invitationNameOf({ fullName: "Mari", alias: null })).toBe("Mari");
    expect(invitationNameOf({ fullName: "Mari", alias: "" })).toBe("Mari");
  });
});

describe("buildInvitationView", () => {
  it("carries the template sections whitelist through untouched", () => {
    const view = buildInvitationView({
      wedding,
      template: { sections: ["message", "rsvp"] },
      invitation,
      guests: [baseGuest],
    });
    expect(view.content.sections).toEqual(["message", "rsvp"]);
  });

  it("fills new template defaults", () => {
    const view = buildInvitationView({ wedding, template: {}, invitation, guests: [baseGuest] });
    // titleA/B and venue come from Wedding, not the template
    expect(view.content.titleA).toBe(wedding.coupleNameA);
    expect(view.content.titleB).toBe(wedding.coupleNameB);
    expect(view.content.venue).toBe(wedding.venue);
    expect(view.inline.imageUrl).toBeNull();
  });

  it("uses wedding names as default and inline can override", () => {
    const view = buildInvitationView({
      wedding,
      template: { date: "2026-09-12", time: "13:00", schedule: "16:00 · Ceremonia", directions: "M-30", accommodation: "Hotel" },
      invitation,
      guests: [sampleGuest({ fullName: "Ana" }), sampleGuest({ id: "g2", fullName: "Luis" })],
    });
    // titleA/B come from Wedding.coupleNameA/B (not the template)
    expect(view.content.titleA).toBe(wedding.coupleNameA);
    expect(view.content.venue).toBe(wedding.venue);
    expect(view.content.schedule).toContain("Ceremonia");
    expect(view.greeting).toBe("");
  });

  it("allows invitation-specific text/image overrides", () => {
    const view = buildInvitationView({
      wedding,
      template: { message: "Base", imageUrl: "/base.jpg" },
      invitation,
      inline: { message: "Personal", imageUrl: "/own.jpg" },
      guests: [baseGuest],
    });
    expect(view.content.message).toBe("Personal");
    expect(view.inline.imageUrl).toBe("/own.jpg");
  });

  it("inherits the template image when the invitation has none of its own", () => {
    const tpl = { imageUrl: "/base.jpg", mapUrl: "https://maps.example/embed" };
    // An invitation content object with no image must not shadow it.
    const emptyInline = buildInvitationView({
      wedding,
      template: tpl,
      invitation,
      inline: { message: "Personal" },
      guests: [baseGuest],
    });
    expect(emptyInline.inline.imageUrl).toBe("/base.jpg");
    expect(emptyInline.content.mapUrl).toBe("https://maps.example/embed");
    const noInline = buildInvitationView({
      wedding,
      template: tpl,
      invitation,
      guests: [baseGuest],
    });
    expect(noInline.inline.imageUrl).toBe("/base.jpg");
  });

  it("bankHelp: the invitation override wins, blank follows the template", () => {
    const tpl = { bankHelp: "Texto de la plantilla" };
    const following = buildInvitationView({
      wedding,
      template: tpl,
      invitation,
      guests: [baseGuest],
    });
    expect(following.content.bankHelp).toBe("Texto de la plantilla");

    const overridden = buildInvitationView({
      wedding,
      template: tpl,
      invitation,
      inline: { bankHelp: "Texto propio" },
      guests: [baseGuest],
    });
    expect(overridden.content.bankHelp).toBe("Texto propio");
  });
});

describe("real page template resolution wiring", () => {
  it("loads the invitation's templateId so the linked template renders", () => {
    const src = readFileSync(
      new URL("../../src/lib/otp-flow-db.ts", import.meta.url),
      "utf8"
    );
    // Without templateId in the select, loadPublicInvitationView always
    // fell back to the wedding's first-by-name template (default grey/
    // white, no image, no map) regardless of the invitation's link.
    expect(src).toContain("templateId: true");
    expect(src).toContain("templateId: string | null");
  });

  it("feeds the template image to the detail preview's inline slot", () => {
    const src = readFileSync(
      new URL(
        "../../src/components/invitations/InvitationDetail.tsx",
        import.meta.url
      ),
      "utf8"
    );
    expect(src).toContain(
      "content.imageUrl || normalizeTemplateContent(templateContent).imageUrl"
    );
  });
});
