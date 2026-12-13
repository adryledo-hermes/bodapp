import { NextResponse } from "next/server";
import type * as runtime from "@prisma/client/runtime/client";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/auth-guard";
import {
  BACKUP_KIND,
  BACKUP_VERSION,
  MAX_BACKUP_BYTES,
  backupFilename,
  backupSchema,
  findBrokenReferences,
  summarizeBackup,
  type Backup,
} from "@/lib/backup";

export const dynamic = "force-dynamic";

/**
 * GET /api/backup — every row belonging to this wedding, as a downloadable
 * JSON file. Scoped by the session's weddingId (never by anything in the URL),
 * so a couple can only ever get their own data.
 */
export async function GET() {
  const auth = await requireSession();
  if (auth.error) return auth.error;
  const weddingId = auth.session.weddingId;

  const [wedding, guests, guestRelations, tables, decorations, tasks, invitations, invitationTemplates, photos] =
    await prisma.$transaction([
      prisma.wedding.findUniqueOrThrow({
        where: { id: weddingId },
        select: {
          slug: true,
          coupleNameA: true,
          coupleNameB: true,
          bankAccount: true,
          email: true,
          venue: true,
          date: true,
          locale: true,
        },
      }),
      prisma.guest.findMany({ where: { weddingId }, orderBy: { createdAt: "asc" } }),
      prisma.guestRelation.findMany({ where: { weddingId } }),
      prisma.table.findMany({ where: { weddingId } }),
      prisma.decoration.findMany({ where: { weddingId } }),
      prisma.task.findMany({ where: { weddingId } }),
      prisma.invitation.findMany({ where: { weddingId }, orderBy: { createdAt: "asc" } }),
      prisma.invitationTemplate.findMany({ where: { weddingId } }),
      prisma.photo.findMany({ where: { weddingId } }),
    ]);

  const backup = {
    kind: BACKUP_KIND,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    wedding,
    guests,
    guestRelations,
    tables,
    decorations,
    tasks,
    invitations,
    invitationTemplates,
    photos,
  };

  // Round-trip through JSON before validating: Prisma hands back `Date`
  // objects, and the file's contract is ISO strings. Serialising first means
  // the file we ship and the file we test are literally the same bytes.
  const serialized = JSON.stringify(backup, null, 2);

  // Reparsing our own output is the cheapest way to guarantee the file we hand
  // out is a file we can read back: if this throws, the export is broken and a
  // 500 is the honest answer (better than shipping an unrestorable backup).
  const parsed = backupSchema.safeParse(JSON.parse(serialized));
  if (!parsed.success) {
    console.error("[backup] export does not match the restore schema", parsed.error.flatten());
    return NextResponse.json({ error: "export_failed" }, { status: 500 });
  }

  return new NextResponse(serialized, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${backupFilename(wedding.slug, new Date())}"`,
      "Cache-Control": "no-store",
    },
  });
}

/**
 * POST /api/backup — restore a file produced by GET.
 *
 * Body: `{ "confirm": "REPLACE", "backup": <the file's JSON> }`. The explicit
 * confirmation string is what makes "restore" a deliberate act: the panel only
 * sends it after the couple types the word, and a stray upload cannot wipe data.
 *
 * Restore semantics are REPLACE, not merge: the wedding's own rows are deleted
 * and re-created from the file inside one transaction, so a failure halfway
 * leaves the previous state untouched. Accounts, photo binaries and passwords
 * are never touched (a backup only carries the wedding's data).
 */
export async function POST(req: Request) {
  const auth = await requireSession();
  if (auth.error) return auth.error;
  const weddingId = auth.session.weddingId;

  const raw = await req.text();
  if (raw.length > MAX_BACKUP_BYTES) {
    return NextResponse.json(
      { error: "file_too_large", maxBytes: MAX_BACKUP_BYTES },
      { status: 413 }
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const envelope = body as { confirm?: unknown; backup?: unknown };
  if (envelope.confirm !== "REPLACE") {
    return NextResponse.json({ error: "confirmation_required" }, { status: 400 });
  }

  const parsed = backupSchema.safeParse(envelope.backup);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid backup file", issues: parsed.error.issues.slice(0, 5) },
      { status: 400 }
    );
  }
  const backup: Backup = parsed.data;

  // A file whose ids point outside itself would attach rows to another
  // wedding's data (ids are preserved on restore), so refuse it up front.
  const broken = findBrokenReferences(backup);
  if (broken.length) {
    return NextResponse.json(
      { error: "invalid references", issues: broken.slice(0, 5) },
      { status: 400 }
    );
  }

  try {
    await prisma.$transaction(
      async (tx) => {
        // ---- clear (children first; OtpCode hangs off Invitation) ----
        await tx.otpCode.deleteMany({ where: { invitation: { weddingId } } });
        await tx.photo.deleteMany({ where: { weddingId } });
        await tx.task.deleteMany({ where: { weddingId } });
        await tx.decoration.deleteMany({ where: { weddingId } });
        await tx.guestRelation.deleteMany({ where: { weddingId } });
        // Guests reference Table and Invitation, so they go before both.
        await tx.guest.deleteMany({ where: { weddingId } });
        await tx.invitation.deleteMany({ where: { weddingId } });
        await tx.table.deleteMany({ where: { weddingId } });
        await tx.invitationTemplate.deleteMany({ where: { weddingId } });

        // ---- re-create (parents first) ----
        if (backup.invitationTemplates.length) {
          await tx.invitationTemplate.createMany({
            data: backup.invitationTemplates.map((t) => ({
              id: t.id,
              weddingId,
              name: t.name,
              version: t.version,
              content: t.content as unknown as runtime.InputJsonValue,
              publishedAt: t.publishedAt ? new Date(t.publishedAt) : null,
            })),
          });
        }

        if (backup.tables.length) {
          await tx.table.createMany({
            data: backup.tables.map((t) => ({
              id: t.id,
              weddingId,
              name: t.name,
              shape: t.shape,
              capacity: t.capacity,
              positionX: t.positionX,
              positionY: t.positionY,
            })),
          });
        }

        if (backup.invitations.length) {
          await tx.invitation.createMany({
            data: backup.invitations.map((i) => ({
              id: i.id,
              weddingId,
              title: i.title,
              acceptedPhones: i.acceptedPhones,
              content:
                i.content == null
                  ? null
                  : (i.content as unknown as runtime.InputJsonValue),
              sent: i.sent,
              templateId: i.templateId,
              ...(i.createdAt ? { createdAt: new Date(i.createdAt) } : {}),
            })),
          });
        }

        if (backup.guests.length) {
          await tx.guest.createMany({
            data: backup.guests.map((g) => ({
              id: g.id,
              weddingId,
              fullName: g.fullName,
              alias: g.alias,
              relationshipContext: g.relationshipContext,
              phone: g.phone,
              allergies: g.allergies,
              musicPrefs: g.musicPrefs,
              favoriteSong: g.favoriteSong,
              paperInvitation: g.paperInvitation,
              plusOneAllowed: g.plusOneAllowed,
              plusOneName: g.plusOneName,
              isChild: g.isChild,
              needsAccommodation: g.needsAccommodation,
              rsvpStatus: g.rsvpStatus,
              tableId: g.tableId,
              seatNumber: g.seatNumber,
              photoUrl: g.photoUrl,
              notes: g.notes,
              invitationToken: g.invitationToken,
              invitationId: g.invitationId,
              ...(g.createdAt ? { createdAt: new Date(g.createdAt) } : {}),
            })),
          });
        }

        if (backup.guestRelations.length) {
          await tx.guestRelation.createMany({
            data: backup.guestRelations.map((r) => ({
              id: r.id,
              weddingId,
              guestAId: r.guestAId,
              guestBId: r.guestBId,
              relationType: r.relationType,
            })),
          });
        }

        if (backup.decorations.length) {
          await tx.decoration.createMany({
            data: backup.decorations.map((d) => ({
              id: d.id,
              weddingId,
              kind: d.kind,
              label: d.label,
              positionX: d.positionX,
              positionY: d.positionY,
              tableId: d.tableId,
            })),
          });
        }

        if (backup.tasks.length) {
          await tx.task.createMany({
            data: backup.tasks.map((t) => ({
              id: t.id,
              weddingId,
              title: t.title,
              description: t.description,
              category: t.category,
              priority: t.priority,
              status: t.status,
              dueDate: t.dueDate ? new Date(t.dueDate) : null,
              assigneeId: t.assigneeId,
              notes: t.notes,
              ...(t.createdAt ? { createdAt: new Date(t.createdAt) } : {}),
            })),
          });
        }

        if (backup.photos.length) {
          await tx.photo.createMany({
            data: backup.photos.map((p) => ({
              id: p.id,
              weddingId,
              filename: p.filename,
              mimeType: p.mimeType,
              size: p.size,
              purpose: p.purpose,
              ...(p.createdAt ? { createdAt: new Date(p.createdAt) } : {}),
            })),
          });
        }

        // Profile fields travel in the file. The slug is deliberately NOT
        // restored: printed invitations and already-sent links point at the
        // current one, and it must stay unique across weddings.
        await tx.wedding.update({
          where: { id: weddingId },
          data: {
            coupleNameA: backup.wedding.coupleNameA,
            coupleNameB: backup.wedding.coupleNameB,
            bankAccount: backup.wedding.bankAccount,
            email: backup.wedding.email,
            venue: backup.wedding.venue,
            date: backup.wedding.date ? new Date(backup.wedding.date) : null,
            locale: backup.wedding.locale,
          },
        });
      },
      { timeout: 60_000, maxWait: 10_000 }
    );
  } catch (err) {
    console.error("[backup] restore failed", err);
    return NextResponse.json({ error: "restore_failed" }, { status: 500 });
  }

  return NextResponse.json({ restored: summarizeBackup(backup) });
}
