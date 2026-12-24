import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, tenantWhere } from "@/lib/auth-guard";
import InvitationsManager from "@/components/invitations/InvitationsManager";
import { normalizeTemplateContent } from "@/lib/invitation";
import { publicPlateOf } from "@/lib/invitation-public";
import { pickTemplate } from "@/lib/invitation-template-pick";
import { invitationTextDiffers } from "@/lib/invitation-sync";
import { INVITATION_GUEST_ORDER } from "@/lib/invitations";
import { getLocale } from "@/lib/locale-server";
import { translate } from "@/lib/i18n";

export const dynamic = "force-dynamic";

const DEFAULT_BASE_URL = "http://localhost:3000";

export default async function InvitacionesPage() {
  const auth = await requireSession();
  if (auth.error) redirect("/login");

  const locale = await getLocale();

  const [invitations, guests, wedding, templates] = await Promise.all([
    prisma.invitation.findMany({
      where: tenantWhere(auth.session),
      select: {
        id: true,
        title: true,
        content: true,
        sent: true,
        templateId: true,
        guests: {
          select: {
            id: true,
            fullName: true,
            alias: true,
            phone: true,
            isChild: true,
            allergies: true,
            musicPrefs: true,
            plusOneAllowed: true,
            plusOneName: true,
            rsvpStatus: true,
            needsAccommodation: true,
          },
          orderBy: INVITATION_GUEST_ORDER,
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.guest.findMany({
      where: tenantWhere(auth.session),
      select: {
        id: true,
        fullName: true,
        alias: true,
        phone: true,
        invitationId: true,
      },
      orderBy: { fullName: "asc" },
    }),
    prisma.wedding.findUnique({
      where: { id: auth.session.weddingId },
      select: { venue: true, slug: true, bankAccount: true, musicGenres: true, coupleNameA: true, coupleNameB: true },
    }),
    prisma.invitationTemplate.findMany({
      where: tenantWhere(auth.session),
      orderBy: { name: "asc" },
      select: { id: true, name: true, version: true, content: true },
    }),
  ]);

  const templateById = new Map(templates.map((t) => [t.id, t]));

  // Each row carries its own template: linked one, else the wedding's first.
  const rows = invitations.map((inv) => {
    const linked =
      (inv.templateId ? templateById.get(inv.templateId) : undefined) ??
      pickTemplate(templates, null);
    const templateContent = normalizeTemplateContent(linked?.content);
    return {
      id: inv.id,
      title: inv.title,
      content: inv.content,
      sent: inv.sent,
      templateId: linked?.id ?? null,
      guests: inv.guests.map((g) => ({ ...publicPlateOf(g), phone: g.phone })),
      templateSections: templateContent.sections,
      templateMapUrl: templateContent.mapUrl,
      // The selected template's (normalized) content: the detail editor
      // fills blank invitation text from it, like the real page renders.
      templateContent,
      templateTextDiffers: invitationTextDiffers(inv.content, linked?.content),
    };
  });

  // Public base URL for building shareable invitation links (server env).
  const baseUrl = (
    process.env.PUBLIC_BASE_URL ?? DEFAULT_BASE_URL
  ).replace(/\/+$/, "");

  return (
    <main className="mx-auto max-w-6xl p-4 sm:p-6">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">
          {translate(locale, "p.invitaciones.title")}
        </h1>
        <p className="text-sm text-slate-500">
          {translate(locale, "p.invitaciones.subtitle")}
        </p>
      </header>
      <InvitationsManager
        invitations={rows}
        venue={wedding?.venue ?? ""}
        coupleNameA={wedding?.coupleNameA ?? ""}
        coupleNameB={wedding?.coupleNameB ?? ""}
        bankAccount={wedding?.bankAccount ?? ""}
        musicGenres={wedding?.musicGenres ?? []}
        guests={guests}
        slug={wedding?.slug ?? ""}
        baseUrl={baseUrl}
        locale={locale}
        templates={templates.map(({ id, name, version, content }) => ({
          id,
          name,
          version,
          // Normalized template text, so switching a card's template can
          // refill the detail editor from the newly selected template.
          content: normalizeTemplateContent(content),
        }))}
      />
    </main>
  );
}
