-- Named, separately-versioned invitation templates, chosen per invitation.

ALTER TABLE "InvitationTemplate" ADD COLUMN "name" TEXT NOT NULL DEFAULT 'Principal';
ALTER TABLE "InvitationTemplate" ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Older duplicate rows (one per publish in legacy data) become archived names
-- so the new (weddingId, name) unique index can be created without data loss.
WITH ranked AS (
  SELECT id,
         row_number() OVER (PARTITION BY "weddingId" ORDER BY version DESC, "createdAt" DESC) AS rn
  FROM "InvitationTemplate"
)
UPDATE "InvitationTemplate" t
SET name = 'Archivo v' || t.version
WHERE t.id IN (SELECT id FROM ranked WHERE rn > 1);

CREATE UNIQUE INDEX "InvitationTemplate_weddingId_name_key"
  ON "InvitationTemplate"("weddingId", "name");

ALTER TABLE "Invitation" ADD COLUMN "templateId" TEXT;

-- Every existing invitation keeps rendering what it renders today: the newest
-- template of its wedding.
UPDATE "Invitation" i
SET "templateId" = (
  SELECT t.id FROM "InvitationTemplate" t
  WHERE t."weddingId" = i."weddingId"
  ORDER BY t.version DESC, t."createdAt" DESC
  LIMIT 1
);

ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_templateId_fkey"
  FOREIGN KEY ("templateId") REFERENCES "InvitationTemplate"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Invitation_templateId_idx" ON "Invitation"("templateId");

-- Drop legacy text copies so invitations follow their template live. Only rows
-- whose seven text fields still match their template exactly are cleared; a row
-- with any hand-edited field keeps all of its text as a custom override.
UPDATE "Invitation" i
SET content = (i.content - 'message' - 'date' - 'time' - 'dressCode' - 'schedule' - 'directions' - 'accommodation')
FROM "InvitationTemplate" t
WHERE i."templateId" = t.id
  AND i.content IS NOT NULL
  AND (i.content->>'message')       IS NOT DISTINCT FROM (t.content->>'message')
  AND (i.content->>'date')          IS NOT DISTINCT FROM (t.content->>'date')
  AND (i.content->>'time')          IS NOT DISTINCT FROM (t.content->>'time')
  AND (i.content->>'dressCode')     IS NOT DISTINCT FROM (t.content->>'dressCode')
  AND (i.content->>'schedule')      IS NOT DISTINCT FROM (t.content->>'schedule')
  AND (i.content->>'directions')    IS NOT DISTINCT FROM (t.content->>'directions')
  AND (i.content->>'accommodation') IS NOT DISTINCT FROM (t.content->>'accommodation');
