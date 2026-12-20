-- Custom colours the couple saved from the template colour picker, so a
-- colour dialled in with the HSV sliders / hex field can be reused across
-- templates. Empty array = none saved yet. Values are normalized "#rrggbb",
-- de-duplicated (see normalizeSavedColors in src/lib/color.ts).
ALTER TABLE "Wedding" ADD COLUMN "savedColors" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
