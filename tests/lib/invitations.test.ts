import { describe, expect, it } from "vitest";
import {
  buildAcceptedPhones,
  invitationHasPhone,
  sendRecipients,
} from "../../src/lib/invitations";

describe("buildAcceptedPhones", () => {
  it("collects each guest's phone in guest order", () => {
    const guests = [
      { id: "g1", fullName: "Ana", phone: "+34611111111" },
      { id: "g2", fullName: "Luis", phone: "+34622222222" },
    ];
    expect(buildAcceptedPhones(guests)).toEqual([
      "+34611111111",
      "+34622222222",
    ]);
  });

  it("dedupes phones (a couple sharing a phone gets one entry)", () => {
    const guests = [
      { id: "g1", fullName: "Ana", phone: "+34611111111" },
      { id: "g2", fullName: "Luis", phone: "+34611111111" },
      { id: "g3", fullName: "Rosa", phone: "+34633333333" },
    ];
    expect(buildAcceptedPhones(guests)).toEqual([
      "+34611111111",
      "+34633333333",
    ]);
  });

  it("skips empty/whitespace phones and trims values", () => {
    const guests = [
      { id: "g1", fullName: "Ana", phone: "  +34611111111  " },
      { id: "g2", fullName: "Luis", phone: "" },
      { id: "g3", fullName: "Rosa", phone: "   " },
    ];
    expect(buildAcceptedPhones(guests)).toEqual(["+34611111111"]);
  });

  it("returns an empty list for no guests", () => {
    expect(buildAcceptedPhones([])).toEqual([]);
  });
});

describe("sendRecipients", () => {
  it("lists each distinct number once, in invitation order, skipping phoneless guests", () => {
    const guests = [
      { id: "g1", fullName: "Ana", phone: "+34600000001" },
      { id: "g2", fullName: "Luis", phone: null },
      { id: "g3", fullName: "María", phone: " +34600000001 " },
      { id: "g4", fullName: "Rosa", phone: "+34600000002" },
    ];
    expect(sendRecipients(guests)).toEqual([
      { guestId: "g1", name: "Ana", phone: "+34600000001" },
      { guestId: "g4", name: "Rosa", phone: "+34600000002" },
    ]);
  });

  it("is empty when nobody has a phone", () => {
    expect(sendRecipients([{ id: "g1", fullName: "Ana", phone: "" }])).toEqual([]);
    expect(sendRecipients([])).toEqual([]);
  });
});

describe("invitationHasPhone", () => {
  it("is true when any guest has a phone", () => {
    expect(invitationHasPhone([{ phone: null }, { phone: "+346****1111" }])).toBe(true);
  });

  it("is false when no guest has a phone (null, empty or whitespace)", () => {
    expect(invitationHasPhone([{ phone: null }, { phone: "" }, { phone: "   " }])).toBe(false);
    expect(invitationHasPhone([])).toBe(false);
  });
});