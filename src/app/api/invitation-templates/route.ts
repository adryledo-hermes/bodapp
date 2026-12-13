import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireSession, tenantWhere } from "@/lib/auth-guard";
import { normalizeTemplateName } from "@/lib/template-names";
import { DEFAULT_TEMPLATE, DEFAULT_TEMPLATE_VERSION } from "@/lib/invitation";

const createSchema = z.object({ name: z.string().min(1).max(60) });
const patchSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(60).optional(),
});

// GET /api/invitation-templates — every named template of the wedding.
export async function GET() {
  const auth = await requireSession();
  if (auth.error) return auth.error;
  const templates = await prisma.invitationTemplate.findMany({
    where: tenantWhere(auth.session),
    orderBy: { name: "asc" },
    select: { id: true, name: true, version: true, publishedAt: true },
  });
  return NextResponse.json({ templates });
}

// POST /api/invitation-templates — create an empty named template. It starts
// from DEFAULT_TEMPLATE; invitations only use it once one is pointed at it.
export async function POST(req: Request) {
  const auth = await requireSession();
  if (auth.error) return auth.error;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }

  const name = normalizeTemplateName(parsed.data.name);
  if (!name) {
    return NextResponse.json({ error: "invalid name" }, { status: 400 });
  }

  const existing = await prisma.invitationTemplate.findFirst({
    where: { weddingId: auth.session.weddingId, name },
  });
  if (existing) {
    return NextResponse.json({ error: "name taken" }, { status: 409 });
  }

  const template = await prisma.invitationTemplate.create({
    data: {
      weddingId: auth.session.weddingId,
      name,
      version: DEFAULT_TEMPLATE_VERSION,
      content: DEFAULT_TEMPLATE as unknown as object,
    },
    select: { id: true, name: true, version: true },
  });
  return NextResponse.json({ template }, { status: 201 });
}

// PATCH /api/invitation-templates — rename a template (unique per wedding).
export async function PATCH(req: Request) {
  const auth = await requireSession();
  if (auth.error) return auth.error;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }

  const owned = await prisma.invitationTemplate.findFirst({
    where: { id: parsed.data.id, weddingId: auth.session.weddingId },
  });
  if (!owned) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  if (parsed.data.name) {
    const name = normalizeTemplateName(parsed.data.name);
    if (!name) {
      return NextResponse.json({ error: "invalid name" }, { status: 400 });
    }
    const clash = await prisma.invitationTemplate.findFirst({
      where: { weddingId: auth.session.weddingId, name, id: { not: owned.id } },
    });
    if (clash) {
      return NextResponse.json({ error: "name taken" }, { status: 409 });
    }
    await prisma.invitationTemplate.update({
      where: { id: owned.id },
      data: { name },
    });
  }

  return NextResponse.json({ ok: true });
}

// DELETE /api/invitation-templates?id= — delete a template, first moving its
// invitations to the first remaining template so nothing renders empty.
export async function DELETE(req: Request) {
  const auth = await requireSession();
  if (auth.error) return auth.error;
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "invalid input" }, { status: 400 });
  }

  const owned = await prisma.invitationTemplate.findFirst({
    where: { id, weddingId: auth.session.weddingId },
  });
  if (!owned) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const others = await prisma.invitationTemplate.findMany({
    where: { weddingId: auth.session.weddingId, id: { not: owned.id } },
    orderBy: { name: "asc" },
    select: { id: true },
  });
  if (others.length === 0) {
    return NextResponse.json({ error: "last template" }, { status: 409 });
  }

  await prisma.$transaction(async (tx) => {
    await tx.invitation.updateMany({
      where: { weddingId: auth.session.weddingId, templateId: owned.id },
      data: { templateId: others[0].id },
    });
    await tx.invitationTemplate.delete({ where: { id: owned.id } });
  });

  return NextResponse.json({ ok: true });
}
