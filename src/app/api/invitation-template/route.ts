import { NextResponse } from "next/server";
import type * as runtime from "@prisma/client/runtime/client";
import { prisma } from "@/lib/db";
import { requireSession, tenantWhere } from "@/lib/auth-guard";
import { templateSaveSchema } from "@/lib/invitation-schema";
import {
  DEFAULT_TEMPLATE_VERSION,
  normalizeTemplateContent,
} from "@/lib/invitation";
import { normalizeTemplateName, nextVersion } from "@/lib/template-names";
import { pickTemplate } from "@/lib/invitation-template-pick";
import { resolveMapEmbedUrl } from "@/lib/maps-url";

// GET /api/invitation-template?id=<templateId> — one named template plus the
// list the editor uses for its switcher (with how many invitations use each).
// The default selection is the first template by name, which is also the
// fallback used when an invitation has no templateId.
export async function GET(req: Request) {
  const auth = await requireSession();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const requestedId = searchParams.get("id");

  const [templates, wedding] = await Promise.all([
    prisma.invitationTemplate.findMany({
      where: tenantWhere(auth.session),
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        version: true,
        content: true,
        publishedAt: true,
        _count: { select: { invitations: true } },
      },
    }),
    prisma.wedding.findUnique({
      where: { id: auth.session.weddingId },
      select: { bankAccount: true },
    }),
  ]);

  const selected =
    templates.find((t) => t.id === requestedId) ??
    pickTemplate(templates, null);

  return NextResponse.json({
    template: selected
      ? {
          id: selected.id,
          name: selected.name,
          content: normalizeTemplateContent(selected.content),
          version: selected.version,
          publishedAt: selected.publishedAt,
        }
      : {
          id: null,
          name: "Principal",
          content: normalizeTemplateContent(null),
          version: DEFAULT_TEMPLATE_VERSION,
          publishedAt: null,
        },
    templates: templates.map((t) => ({
      id: t.id,
      name: t.name,
      version: t.version,
      publishedAt: t.publishedAt,
      invitationCount: t._count.invitations,
    })),
    bankAccount: wedding?.bankAccount ?? null,
  });
}

// POST /api/invitation-template — publish a new version of ONE named template.
// Invitation rows are never touched here: an invitation without text overrides
// already renders this template live, and an invitation with overrides keeps
// its custom text (the panel then offers to adopt the template text).
export async function POST(req: Request) {
  const auth = await requireSession();
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const parsed = templateSaveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid input", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const content = normalizeTemplateContent(parsed.data.content ?? {});
  const name = normalizeTemplateName(parsed.data.name);

  if (parsed.data.name !== undefined && !name) {
    return NextResponse.json({ error: "invalid name" }, { status: 400 });
  }

  // Resolve mapUrl (e.g. a maps.app.goo.gl short link) into an embeddable
  // Google Maps URL before persisting. Fail-open: if it can't be resolved the
  // original value is kept and the public page simply leaves the iframe empty.
  if (content.mapUrl && content.mapUrl.trim()) {
    content.mapUrl = await resolveMapEmbedUrl(content.mapUrl.trim());
  }

  let template;
  try {
    template = await prisma.$transaction(async (tx) => {
    // Persist the bank account on the Wedding (tenant-scoped by session.weddingId).
    if (parsed.data.bankAccount !== undefined) {
      await tx.wedding.update({
        where: { id: auth.session.weddingId },
        data: { bankAccount: parsed.data.bankAccount ?? null },
      });
    }

    const existing = parsed.data.templateId
      ? await tx.invitationTemplate.findFirst({
          where: {
            id: parsed.data.templateId,
            weddingId: auth.session.weddingId,
          },
        })
      : name
        ? await tx.invitationTemplate.findFirst({
            where: { weddingId: auth.session.weddingId, name },
          })
        : await tx.invitationTemplate.findFirst({
            where: { weddingId: auth.session.weddingId },
            orderBy: { name: "asc" },
          });

    if (existing) {
      return tx.invitationTemplate.update({
        where: { id: existing.id },
        data: {
          content: content as unknown as runtime.InputJsonValue,
          version: nextVersion(existing.version),
          publishedAt: new Date(),
          ...(name ? { name } : {}),
        },
      });
    }

    return tx.invitationTemplate.create({
      data: {
        // weddingId always comes from the session, never from the request body.
        weddingId: auth.session.weddingId,
        name: name ?? "Principal",
        content: content as unknown as runtime.InputJsonValue,
        version: DEFAULT_TEMPLATE_VERSION,
        publishedAt: new Date(),
      },
    });
    });
  } catch (err) {
    // Renaming onto another template's name hits the (weddingId, name)
    // unique index — surface it as a name problem, not a 500.
    if ((err as { code?: string } | null)?.code === "P2002") {
      return NextResponse.json({ error: "template name taken" }, { status: 409 });
    }
    throw err;
  }

  return NextResponse.json({
    template: {
      id: template.id,
      name: template.name,
      content: normalizeTemplateContent(template.content),
      version: template.version,
      publishedAt: template.publishedAt,
    },
    bankAccount: parsed.data.bankAccount ?? null,
  });
}
