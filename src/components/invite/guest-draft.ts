/**
 * The per-guest RSVP form state, shared by the guest page and the previews.
 * Kept out of the components so `GuestCard` and `InvitationSheet` can import it
 * without a cycle.
 */
import { ALLERGY_OPTIONS, MUSIC_GENRES } from "@/lib/guests";
import type { PublicGuest } from "@/lib/invitation-public";
import type { RsvpStatus } from "@/lib/rsvp";

export interface GuestDraft {
  rsvpStatus: RsvpStatus;
  plusOneName: string;
  bringsPlusOne: boolean;
  selectedAllergies: string[];
  allergyOther: string;
  selectedGenres: string[];
  genreOther: string;
  favoriteSong: string;
  needsAccommodation: boolean | null;
}

export function initDraft(g: PublicGuest, genres: readonly string[] = MUSIC_GENRES): GuestDraft {
  return {
    rsvpStatus: g.rsvpStatus !== "pending" ? g.rsvpStatus : "pending",
    plusOneName: g.plusOneName ?? "",
    bringsPlusOne: !!g.plusOneName,
    selectedAllergies: (ALLERGY_OPTIONS as readonly string[]).filter((a) =>
      g.allergies.includes(a)
    ),
    allergyOther:
      g.allergies.find((a) => !(ALLERGY_OPTIONS as readonly string[]).includes(a)) ?? "",
    selectedGenres: genres.filter((m) => g.musicPrefs.includes(m)),
    genreOther:
      g.musicPrefs.find((m) => !genres.includes(m)) ?? "",
    favoriteSong: g.favoriteSong ?? "",
    needsAccommodation: g.needsAccommodation ?? null,
  };
}
