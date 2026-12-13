-- Tri-state accommodation answer per guest: true = needs a room,
-- false = does not, NULL = not answered yet.
ALTER TABLE "Guest" ADD COLUMN "needsAccommodation" BOOLEAN;
