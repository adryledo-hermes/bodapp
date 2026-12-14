import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/auth-guard";
import { MAX_MUSIC_GENRES, musicGenresOf, normalizeMusicGenres } from "@/lib/music";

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

  return NextResponse.json({
    musicGenres: musicGenresOf(wedding),
    configured: normalizeMusicGenres(wedding.musicGenres).length > 0,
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
  // Scoped to the session's wedding: the id never comes from the body.
  const updated = await prisma.wedding.update({
    where: { id: auth.session.weddingId },
    data: { musicGenres },
    select: { musicGenres: true },
  });

  return NextResponse.json({
    musicGenres: musicGenresOf(updated),
    configured: musicGenres.length > 0,
  });
}
