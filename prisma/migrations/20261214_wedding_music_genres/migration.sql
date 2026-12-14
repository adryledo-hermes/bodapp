-- The couple's own music genre list: rendered in the Guests panel and offered
-- to guests on the invitation RSVP form. Empty array = never configured, in
-- which case the app falls back to DEFAULT_MUSIC_GENRES.
ALTER TABLE "Wedding" ADD COLUMN "musicGenres" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
