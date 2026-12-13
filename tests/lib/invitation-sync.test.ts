import { describe, expect, it } from "vitest";
import {
  hasInvitationText,
  invitationTextDiffers,
  stripInvitationText,
} from "@/lib/invitation-sync";

const SNAPSHOT = {
  message: "Hola",
  date: "2027-06-12",
  dressCode: "Formal",
  imageUrl: "/api/photos/1/file",
  titleA: "Ana",
  titleB: "Luis",
};

const TEMPLATE = {
  message: "Hola",
  date: "2027-06-12",
  dressCode: "Cocktail",
  imageUrl: null,
};

describe("stripInvitationText", () => {
  it("removes the text overrides and keeps personal fields", () => {
    expect(stripInvitationText(SNAPSHOT)).toEqual({
      imageUrl: "/api/photos/1/file",
      titleA: "Ana",
      titleB: "Luis",
    });
  });

  it("tolerates null and junk", () => {
    expect(stripInvitationText(null)).toEqual({});
    expect(stripInvitationText("nope")).toEqual({});
  });
});

describe("hasInvitationText", () => {
  it("detects overrides", () => {
    expect(hasInvitationText(SNAPSHOT)).toBe(true);
    expect(hasInvitationText({ imageUrl: "/x" })).toBe(false);
    expect(hasInvitationText(null)).toBe(false);
  });
});

describe("invitationTextDiffers", () => {
  it("is true when an overridden field differs from the template", () => {
    expect(invitationTextDiffers(SNAPSHOT, TEMPLATE)).toBe(true);
  });

  it("is false when every override equals the template", () => {
    expect(invitationTextDiffers(SNAPSHOT, { ...TEMPLATE, dressCode: "Formal" })).toBe(false);
  });

  it("is false when the invitation has no overrides (follows the template)", () => {
    expect(invitationTextDiffers({ imageUrl: "/x" }, TEMPLATE)).toBe(false);
    expect(invitationTextDiffers(null, TEMPLATE)).toBe(false);
  });
});
