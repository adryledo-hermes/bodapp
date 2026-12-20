import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/auth-guard";
import { MAX_SAVED_COLORS, normalizeSavedColors } from "@/lib/color";

const colorsSchema = z.object({
  savedColors: z.array(z.string()).max(MAX_SAVED_COLORS),
});

/**
 * GET /api/wedding/colors — the custom colours the couple saved from the
 * template colour picker, to reuse across templates. Empty when none saved.
 */
export async function GET() {
  const auth = await requireSession();
  if (auth.error) return auth.error;

  const wedding = await prisma.wedding.findUnique({
    where: { id: auth.session.weddingId },
    select: { savedColors: true },
  });
  if (!wedding) return NextResponse.json({ error: "not found" }, { status: 404 });

  return NextResponse.json({ savedColors: normalizeSavedColors(wedding.savedColors) });
}

/**
 * PATCH /api/wedding/colors — replace the couple's saved colour list.
 * Values are normalized to "#rrggbb" and de-duplicated; an empty array
 * clears the palette.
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

  const parsed = colorsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid input", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const savedColors = normalizeSavedColors(parsed.data.savedColors);
  // Scoped to the session's wedding: the id never comes from the body.
  const updated = await prisma.wedding.update({
    where: { id: auth.session.weddingId },
    data: { savedColors },
    select: { savedColors: true },
  });

  return NextResponse.json({ savedColors: normalizeSavedColors(updated.savedColors) });
}
