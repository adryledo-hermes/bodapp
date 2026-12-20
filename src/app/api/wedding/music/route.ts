import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireSession, tenantWhere } from "@/lib/auth-guard";
import {
  MAX_MUSIC_GENRES,
  countGenreUsage,
  musicGenresOf,
  normalizeMusicGenres,
  pruneMusicPrefs,
  removedGenreKeys,
} from "@/lib/music";

const musicSchema = z.object({
  musicGenres: z.array(z.string()).max(MAX_MUSIC_GENRES),
});

/**
 * GET /api/wedding/music — the couple's genre list.
 * `configured: false` means they never saved one and `musicGenres` is the
 * app's default list, so the editor can offer it as the starting point.
 */
export async function GET() {
  const auth = await requireSession();
  if (auth.error) return auth.error;

  const wedding = await prisma.wedding.findUnique({
    where: { id: auth.session.weddingId },
    select: { musicGenres: true },
  });
  if (!wedding) return NextResponse.json({ error: "not found" }, { status: 404 });

  const guests = await prisma.guest.findMany({
    where: tenantWhere(auth.session),
    select: { musicPrefs: true },
  });
  const genres = musicGenresOf(wedding);

  return NextResponse.json({
    musicGenres: genres,
    configured: normalizeMusicGenres(wedding.musicGenres).length > 0,
    // Picks per genre, so the editor warns before deleting an in-use genre.
    usage: countGenreUsage(guests, genres),
  });
}

/**
 * PATCH /api/wedding/music — replace the couple's genre list. An empty array
 * is a valid value: it means "back to the defaults".
 */
export async function PATCH(req: Request) {
  const auth = await requireSession();
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const parsed = musicSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid input", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const musicGenres = normalizeMusicGenres(parsed.data.musicGenres);
  const before = await prisma.wedding.findUnique({
    where: { id: auth.session.weddingId },
    select: { musicGenres: true },
  });
  if (!before) return NextResponse.json({ error: "not found" }, { status: 404 });
  const oldEffective = musicGenresOf(before);
  const newEffective = musicGenresOf({ musicGenres });
  const removed = removedGenreKeys(oldEffective, newEffective);

  // Scoped to the session's wedding: the id never comes from the body.
  // Genres deleted from the list are pruned from every guest's picks in the
  // same transaction, so the Guests panel, invitations and tallies only ever
  // show genres that still exist. Free-text "otra" picks that never matched
  // a listed genre are untouched.
  const { updated, guests } = await prisma.$transaction(async (tx) => {
    const updated = await tx.wedding.update({
      where: { id: auth.session.weddingId },
      data: { musicGenres },
      select: { musicGenres: true },
    });
    const guests =
      removed.size > 0
        ? await tx.guest.findMany({
            where: tenantWhere(auth.session),
            select: { id: true, musicPrefs: true },
          })
        : [];
    for (const guest of guests) {
      const kept = pruneMusicPrefs(guest.musicPrefs, removed);
      if (kept.length !== guest.musicPrefs.length) {
        await tx.guest.update({
          where: { id: guest.id },
          data: { musicPrefs: kept },
        });
        guest.musicPrefs = kept;
      }
    }
    return { updated, guests };
  });

  return NextResponse.json({
    musicGenres: musicGenresOf(updated),
    configured: musicGenres.length > 0,
    usage: countGenreUsage(guests, newEffective),
  });
}
