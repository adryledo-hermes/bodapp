import { describe, expect, it } from "vitest";
import {
  filterGuests,
  matchesGuestSearch,
  type GuestCardData,
} from "../../src/lib/guest-view";

function makeGuest(overrides: Partial<GuestCardData> = {}): GuestCardData {
  return {
    id: "g1",
    fullName: "María García",
    alias: null,
    isChild: false,
    relationshipContext: null,
    phone: "+346****3344",
    allergies: [],
    musicPrefs: [],
    paperInvitation: false,
    plusOneAllowed: false,
    plusOneName: null,
    rsvpStatus: "pending",
    notes: null,
    table: null,
    photoUrl: null,
    favoriteSong: null,
    ...overrides,
  };
}

const guests: GuestCardData[] = [
  makeGuest({
    id: "g1",
    fullName: "María García",
    alias: "Mari",
    rsvpStatus: "confirmed",
    allergies: ["frutos secos"],
    musicPrefs: ["rock", "pop"],
  }),
  makeGuest({
    id: "g2",
    fullName: "Juan Pérez",
    alias: null,
    rsvpStatus: "pending",
    allergies: ["gluten"],
    musicPrefs: ["cumbia"],
  }),
  makeGuest({
    id: "g3",
    fullName: "Ana López",
    alias: "Anita",
    rsvpStatus: "declined",
    allergies: [],
    musicPrefs: [],
  }),
];

describe("filterGuests", () => {
  it("returns all guests with no filters", () => {
    expect(filterGuests(guests, {})).toHaveLength(3);
  });

  it("searches by fullName case-insensitively", () => {
    expect(filterGuests(guests, { search: "maria" })).toEqual([guests[0]]);
  });

  it("searches by alias", () => {
    expect(filterGuests(guests, { search: "anita" })).toEqual([guests[2]]);
  });

  it("filters by rsvpStatus exactly", () => {
    expect(filterGuests(guests, { rsvpStatus: "confirmed" })).toEqual([
      guests[0],
    ]);
  });

  it("treats empty rsvpStatus as no filter", () => {
    expect(filterGuests(guests, { rsvpStatus: "" })).toHaveLength(3);
  });

  it("filters by allergy term case-insensitively", () => {
    expect(filterGuests(guests, { allergy: "GLUTEN" })).toEqual([guests[1]]);
  });

  it("combines search + rsvp + allergy", () => {
    const result = filterGuests(guests, {
      search: "a",
      rsvpStatus: "confirmed",
      allergy: "frutos",
    });
    expect(result).toEqual([guests[0]]);
  });

  it("filters by tableId exact", () => {
    const withTables = guests.map((g, i) =>
      makeGuest({ ...g, table: { id: `t${i + 1}`, label: `Mesa ${i + 1}` } })
    );
    expect(filterGuests(withTables, { tableId: "t2" })).toEqual([
      withTables[1],
    ]);
  });

  it("returns empty when nothing matches", () => {
    expect(filterGuests(guests, { search: "zzz" })).toEqual([]);
  });
});

describe("filterGuests — accommodation", () => {
  const rows: GuestCardData[] = [
    makeGuest({ id: "yes1", fullName: "Necesita cama", needsAccommodation: true }),
    makeGuest({ id: "yes2", fullName: "También cama", needsAccommodation: true }),
    makeGuest({ id: "no1", fullName: "No necesita", needsAccommodation: false }),
    makeGuest({ id: "unk1", fullName: "Sin responder", needsAccommodation: null }),
    makeGuest({ id: "unk2", fullName: "Sin dato" }),
  ];
  const ids = (f: Parameters<typeof filterGuests>[1]) =>
    filterGuests(rows, f).map((g) => g.id);

  it("keeps only guests who said yes", () => {
    expect(ids({ accommodation: "yes" })).toEqual(["yes1", "yes2"]);
  });

  it("keeps only guests who said no", () => {
    expect(ids({ accommodation: "no" })).toEqual(["no1"]);
  });

  it("treats missing and null answers as unanswered", () => {
    expect(ids({ accommodation: "unknown" })).toEqual(["unk1", "unk2"]);
  });

  it("keeps everyone when no accommodation filter is set", () => {
    expect(ids({})).toHaveLength(rows.length);
    expect(ids({ accommodation: "" })).toHaveLength(rows.length);
  });

  it("combines with the RSVP filter", () => {
    const confirmedYes = rows.map((g) =>
      g.needsAccommodation === true ? { ...g, rsvpStatus: "confirmed" } : g
    );
    expect(
      filterGuests(confirmedYes, { accommodation: "yes", rsvpStatus: "confirmed" }).map((g) => g.id)
    ).toEqual(["yes1", "yes2"]);
    expect(
      filterGuests(confirmedYes, { accommodation: "yes", rsvpStatus: "declined" })
    ).toEqual([]);
  });
});

describe("filterGuests — allergy status", () => {
  const rows = [
    makeGuest({ id: "none1", fullName: "Sin Alergias", allergies: [] }),
    makeGuest({ id: "none2", fullName: "Otra Sin Alergias", allergies: ["  "] }),
    makeGuest({ id: "any1", fullName: "Con Gluten", allergies: ["gluten"] }),
    makeGuest({ id: "any2", fullName: "Con Frutos", allergies: ["frutos secos"] }),
  ];
  const ids = (filters: Parameters<typeof filterGuests>[1]) =>
    filterGuests(rows, filters).map((g) => g.id);

  it("\"none\" keeps only guests with no allergy declared", () => {
    expect(ids({ allergyStatus: "none" })).toEqual(["none1", "none2"]);
  });

  it("\"any\" keeps only guests with at least one allergy", () => {
    expect(ids({ allergyStatus: "any" })).toEqual(["any1", "any2"]);
  });

  it("a specific term still matches within the allergy list", () => {
    expect(ids({ allergy: "gluten" })).toEqual(["any1"]);
  });

  it("an empty status keeps everyone", () => {
    expect(ids({ allergyStatus: "" })).toHaveLength(rows.length);
  });
});

describe("matchesGuestSearch", () => {
  const guest = { fullName: "Mari", alias: "María García" };

  it("matches the nickname diacritic-insensitively", () => {
    expect(matchesGuestSearch(guest, "mari")).toBe(true);
  });

  it("matches the name in invitation", () => {
    expect(matchesGuestSearch(guest, "garcía")).toBe(true);
    expect(matchesGuestSearch(guest, "GARCIA")).toBe(true);
  });

  it("matches everyone for an empty term and no one for a miss", () => {
    expect(matchesGuestSearch(guest, "")).toBe(true);
    expect(matchesGuestSearch(guest, "pedro")).toBe(false);
    expect(matchesGuestSearch({ fullName: "Solo", alias: null }, "solo")).toBe(true);
  });
});
