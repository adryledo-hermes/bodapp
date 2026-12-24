-- Order in which a guest's name is printed among their invitation's guests
-- (set from the invitation editor's up/down controls; creation stamps the
-- order the guests were picked in). 0 = legacy rows never ordered by hand —
-- queries fall back to createdAt for those.
ALTER TABLE "Guest" ADD COLUMN "invitationOrder" INTEGER NOT NULL DEFAULT 0;
