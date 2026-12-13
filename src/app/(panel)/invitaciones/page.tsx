import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession, tenantWhere } from "@/lib/auth-guard";
import InvitationsManager from "@/components/invitations/InvitationsManager";
import { normalizeTemplateContent } from "@/lib/invitation";
import { getLocale } from "@/lib/locale-server";
import { translate } from "@/lib/i18n";

export const dynamic = "force-dynamic";

const DEFAULT_BASE_URL = "http://localhost:3000";

export default async function InvitacionesPage() {
  const auth = await requireSession();
  if (auth.error) redirect("/login");

  const locale = await getLocale();

  const [invitations, guests, wedding, template] = await Promise.all([
    prisma.invitation.findMany({
      where: tenantWhere(auth.session),
      select: {
        id: true,
        title: true,
        content: true,
        sent: true,
        guests: { select: { id: true, fullName: true, phone: true, plusOneAllowed: true, plusOneName: true } },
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
      select: { venue: true, slug: true },
    }),
    prisma.invitationTemplate.findFirst({
      where: tenantWhere(auth.session),
      orderBy: { version: "desc" },
      select: { content: true },
    }),
  ]);

  // Section visibility is template-level; the per-invitation preview honours it.
  const templateContent = normalizeTemplateContent(template?.content);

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
        invitations={invitations.map((inv) => ({
          id: inv.id,
          title: inv.title,
          content: inv.content,
          sent: inv.sent,
          guests: inv.guests,
        }))}
        venue={wedding?.venue ?? ""}
        guests={guests}
        slug={wedding?.slug ?? ""}
        baseUrl={baseUrl}
        locale={locale}
        templateSections={templateContent.sections}
      />
    </main>
  );
}